import {AsyncLocalStorage} from 'node:async_hooks';
import type {Request,Response,NextFunction} from 'express';
import { randomBytes,createHmac } from 'node:crypto';
import { env } from './env';
import { q, q1 } from './db';
import { mailEnabled, sendMail } from './mailer';
import { HttpError } from './util';

const context=new AsyncLocalStorage<{lat:number|null;lon:number|null;method:string}>();
export const geoReady=()=>process.env.VERCEL==='1' && process.env.SECURITY_GEO==='trusted-vercel';
export const requiresMfa=()=>env.isProd || process.env.PRIVILEGED_MFA==='required';
export const privileged = (role:string) => ['founder','admin','hospital_admin','accountant','refund_team','receptionist'].includes(role);
export const digest = (value:string) => createHmac('sha256',env.jwtSecret).update('security:v1:'+value).digest('hex');
export const alertReady = () => Boolean(mailEnabled && process.env.SECURITY_ALERT_TO && /^https:\/\//.test(env.clientOrigin));
type Severity='info'|'medium'|'high'|'critical';
export async function notifyDevice(req:Request,res:Response,u:any){
  if(!mailEnabled || process.env.LOGIN_NOTICES!=='enabled') return;
  const raw=req.cookies?.ss_device;
  const id=typeof raw==='string' && /^[a-f0-9]{64}$/.test(raw)?raw:randomBytes(32).toString('hex');
  const key=digest('device:'+u.id+':'+u.session_version+':'+id);
  const inserted=await q1(`INSERT INTO security_limits AS l(bucket,hits,until_at)
    VALUES($1,1,now()+interval '30 days') ON CONFLICT(bucket) DO UPDATE SET until_at=excluded.until_at
    WHERE l.until_at<=now() RETURNING hits`,[key]);
  if(!inserted) return;
  res.cookie('ss_device',id,{httpOnly:true,secure:env.isProd,sameSite:'lax',maxAge:30*86400000,path:'/'});
  await record('new_device','info',u.id,'auth','signed_in');
  try{
    await take('device-mail:'+u.id,3,3600);
    await sendMail({to:u.email,subject:'New sign-in to SehatSlot',
      text:'A new browser or device signed in at '+new Date().toISOString()+'. If this was not you, change your password and sign out all devices immediately.'});
  } catch {await record('device_notice_unavailable','medium',null,'auth','not_sent')}
}

export async function flushAlerts(){
  if (!alertReady()) return;
  // Lease one delivery across all instances. SMTP timeouts can have an ambiguous outcome.
  const row=await q1(`UPDATE security_alerts SET attempts=attempts+1,next_try=now()+interval '10 minutes'
    WHERE slot=(SELECT slot FROM security_alerts WHERE sent_at IS NULL AND attempts<4 AND next_try<=now()
      ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`);
  if(!row) return;
  try {
    await sendMail({to:process.env.SECURITY_ALERT_TO!,subject:row.subject,
      text:row.body+'\nOpen Security Center: '+new URL('/founder?security=1',env.clientOrigin).href});
    await q('UPDATE security_alerts SET sent_at=now() WHERE slot=$1',[row.slot]);
  } catch { console.warn('Security alert pending retry'); }
}

export async function record(category:string,severity:Severity,actor:number|null,area:string,action:string,attempts=1){
  const ctx=context.getStore();
  const event=await q1(`INSERT INTO security_events(category,severity,actor,area,action,attempts,region_lat,region_lon,method)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,created_at`,
    [category,severity,actor,area,action,attempts,ctx?.lat??null,ctx?.lon??null,ctx?.method??null]);
  if(!event || !['high','critical'].includes(severity) || !alertReady()) return;
  const at=new Date(event.created_at);
  const body=['SEC-'+event.id,category,area,action,'Attempts '+attempts,at.toISOString(),
    at.toLocaleString('en-GB',{timeZone:'Asia/Karachi'})+' PKT','Under review'].join('\n');
  // One email per category per quarter hour, regardless of the number of accounts involved.
  const added=await q1(`INSERT INTO security_alerts(slot,subject,body) VALUES($1,$2,$3)
    ON CONFLICT DO NOTHING RETURNING slot`,[category+':'+Math.floor(at.getTime()/900000),
    '['+severity.toUpperCase()+'] SehatSlot Security Alert',body]);
  if(added) await flushAlerts();
}

export async function maintenance(){
  if(alertReady()){
    await q(`INSERT INTO security_alerts(slot,subject,body)
      SELECT 'daily:'||(now() AT TIME ZONE 'UTC')::date,'SehatSlot daily security summary',
        'Last 24 hours: '||count(*)||' events, '||count(*) FILTER (WHERE severity IN ('high','critical'))||' high or critical.'
      FROM security_events WHERE created_at>now()-interval '24 hours' ON CONFLICT DO NOTHING`);
    await flushAlerts();
  }
  for(const sql of [
    "DELETE FROM security_limits WHERE until_at<=now() AND coalesce(blocked_until,now())<=now()",
    "DELETE FROM security_challenges WHERE expires_at<=now()",
    "DELETE FROM email_verifications WHERE expires_at<=now()",
    "DELETE FROM security_sessions WHERE expires_at<=now()",
    "DELETE FROM security_alerts WHERE created_at<now()-interval '30 days'",
    "DELETE FROM security_events WHERE created_at<now()-interval '90 days' AND (reviewed_at IS NOT NULL OR severity IN ('medium','info'))"
  ]) await q(sql);
}

// Atomic fixed windows. Denied retries never extend a lock.
export async function take(key:string,max:number,seconds=900){
  const row=await q1(`INSERT INTO security_limits AS l(bucket,hits,until_at)
    VALUES($1,1,now()+$2::int*interval '1 second')
    ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN l.until_at<=now() THEN 1 ELSE l.hits+1 END,
    until_at=CASE WHEN l.until_at<=now() THEN excluded.until_at ELSE l.until_at END
    RETURNING hits,ceil(extract(epoch FROM until_at-now()))::int AS wait`,[digest(key),seconds]);
  if(row!.hits>max){
    if(row!.hits===max+1) await record('request_limit','medium',null,'api','restricted',row!.hits);
    throw new HttpError(429,'Too many requests. Retry in '+row!.wait+' seconds.');
  }
}

export async function checkLogin(email:string){
  const key=digest('login:'+email);
  if(await q1('SELECT 1 FROM security_limits WHERE bucket=$1 AND blocked_until>now()',[key]))
    throw new HttpError(429,'Please wait before trying again.');
  return key;
}
export async function failed(key:string,role?:string){
  const row=await q1(`INSERT INTO security_limits AS l(bucket,hits,until_at)
    VALUES($1,1,now()+interval '15 minutes')
    ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN l.until_at<=now() THEN 1 ELSE l.hits+1 END,
    until_at=CASE WHEN l.until_at<=now() THEN excluded.until_at ELSE l.until_at END,
    blocked_until=CASE WHEN l.until_at<=now() OR l.hits<3 THEN NULL
      ELSE now()+interval '1 second'*power(2,least(l.hits-2,9)) END RETURNING hits`,[key]);
  const n=row!.hits;
  await record('login_failed',n>=4?(role && privileged(role)?'critical':'high'):'medium',null,'auth',n>=4?'restricted':'denied',n);
}

export async function perimeter(req:Request,res:Response,next:NextFunction){
  res.setHeader('Cache-Control','no-store');
  const origin=req.get('origin');
  const write=!['GET','HEAD','OPTIONS'].includes(req.method);
  if(write && ((origin && origin!==env.clientOrigin) ||
     (!origin && req.get('sec-fetch-site')==='cross-site'))){
    throw new HttpError(403,'Origin not permitted');
  }
  const lat=Number(req.get('x-vercel-ip-latitude')),lon=Number(req.get('x-vercel-ip-longitude'));
  const geo=geoReady() && Math.abs(lat)<=90 && Math.abs(lon)<=180;
  context.run({lat:geo?Math.round(lat/5)*5:null,lon:geo?Math.round(lon/5)*5:null,
    method:['POST','GET','PATCH','DELETE','PUT','HEAD'].includes(req.method)?req.method:'other'},next);
}

function areaKey(req:Request,actor:number|null,path:string){
  // Login and recovery always share the network limit, including for already authenticated users.
  return actor && !path.startsWith('/auth/')?'user:'+actor:'ip:'+req.ip;
}
export async function guard(req:Request,res:Response,next:NextFunction){
  const path=req.path.toLowerCase().replace(/\/+$/,'');
  const actor=req.user?.id??null;
  const key=areaKey(req,actor,path);
  const admin=/^\/(admin|founder|management)(\/|$)/.test(path);
  if(/^\/auth\/(register|recover|reset|google|login)/.test(path)){
    const group=path.split('/')[2];
    await take('sensitive:'+group+':'+req.ip,group==='login'?30:20,300);
  }
  const area=admin?'admin':/^\/auth\//.test(path)?'auth':/\/reports|\/export/.test(path)?'export':
    /\/lookup|\/check-in|\/verify/.test(path)?'token':/\/appointments|\/walk-ins/.test(path)&&req.method!=='GET'?'booking':'api';
  if(area!=='api' && !(area==='auth' && req.method==='GET')){
    await take(area+':'+key,{auth:50,token:100,booking:40,admin:300,export:20}[area],300);
  }
  if(path.startsWith('/security') && req.user?.role!=='founder'){
    await take('security-denied:'+key,10,300);
    await record('security_denied','high',actor,'security','denied');
    throw new HttpError(actor?403:401,'Access denied');
  }
  if(admin && !['admin','founder'].includes(req.user?.role||'')){
    await record('admin_denied','high',actor,'admin','denied');
    throw new HttpError(actor?403:401,'Access denied');
  }
  if(req.user && privileged(req.user.role) && req.method!=='GET' &&
    /^\/(admin\/(admins|payment-methods|accountants|refund-team)|hospital\/managers)(\/|$)/.test(path)
    && (!req.user.issued || Date.now()/1000-req.user.issued>900)){
    throw new HttpError(403,'Sign in again before making this change.');
  }
  if(req.user?.role!=='founder' && !['GET','HEAD','OPTIONS'].includes(req.method) &&
     !path.startsWith('/auth/') && await q1('SELECT 1 FROM security_control WHERE lockdown_until>now()')){
    throw new HttpError(503,'Maintenance in progress. Please try again later.');
  }
  if(area==='export' && req.user && ['founder','accountant'].includes(req.user.role))
    await record('report_requested','info',actor,'export','requested');
  next();
}
