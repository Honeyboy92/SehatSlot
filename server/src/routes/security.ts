import { Router } from 'express';
import { z } from 'zod';
import { q,q1,tx } from '../db';
import { geoReady,requiresMfa,alertReady,record,take } from '../security';
import { requireRole,validate } from '../middleware';
import { matches } from '../passwords';
import { HttpError } from '../util';

export const securityRouter=Router();
securityRouter.use(requireRole('founder'));
securityRouter.get('/',async (req,res)=>{
  await take('dashboard:'+req.user!.id,60,60);
  const filter=validate(z.object({search:z.string().trim().max(50).default(''),
    severity:z.enum(['info','medium','high','critical','']).default('')}),req.query);
  const totals=await q1(`SELECT count(*) AS total,count(*) FILTER(WHERE category='login_failed') AS failed,
    count(*) FILTER(WHERE action IN ('denied','restricted')) AS blocked,
    count(*) FILTER(WHERE severity IN ('high','critical') AND reviewed_at IS NULL) AS urgent
    FROM security_events WHERE created_at>now()-interval '24 hours'`);
  const events=await q(`SELECT id,category,created_at,action,area,severity,attempts,reviewed_at,actor,method FROM security_events WHERE ($1='' OR severity=$1)
    AND strpos(lower(category||' '||area||' SEC-'||id),lower($2))>0 ORDER BY id DESC LIMIT 100`,[filter.severity,filter.search]);
  const sessions=await q(`SELECT u.id,u.role,s.created_at,s.expires_at FROM security_sessions s JOIN users u ON u.id=s.user_id
    WHERE NOT revoked AND expires_at>now() AND u.is_active AND s.version=u.session_version AND u.role::text IN
    ('admin','hospital_admin','founder','accountant','receptionist','refund_team') ORDER BY s.created_at DESC LIMIT 100`);
  const audit=await q('SELECT user_id,action,created_at FROM audit_log ORDER BY id DESC LIMIT 30');
  const status=await q1(`SELECT CASE WHEN lockdown_until>now() THEN lockdown_until END AS lockdown_until, (SELECT count(*) FROM security_limits WHERE blocked_until>now()) AS restrictions,
    (SELECT count(*) FROM security_alerts WHERE sent_at IS NULL) AS pending,
    (SELECT count(*) FROM security_alerts WHERE sent_at IS NULL AND attempts>=4) AS failed_mail,
    (SELECT count(*) FROM users WHERE suspended_until>now()) AS suspended FROM security_control WHERE singleton`);
  const regions=geoReady()?await q(`SELECT region_lat AS lat,region_lon AS lon,count(*)::int AS count
    FROM security_events WHERE region_lat IS NOT NULL AND created_at>now()-interval '24 hours'
    GROUP BY region_lat,region_lon HAVING count(*)>=3 ORDER BY count(*) DESC LIMIT 100`):null;
  res.json({regions,events,totals,sessions,audit,status,alerts:alertReady(),mfa:requiresMfa()});
});

securityRouter.post('/action',async (req,res)=>{
  const actor=req.user!.id;
  await take('security-action:'+actor,10,300);
  const d=validate(z.object({action:z.enum(['review','revoke','suspend','lock','unlock']),
    target:z.number().int().positive().optional(),password:z.string().min(1).max(256),confirmed:z.literal(true)}).strict(),req.body);
  const me=await q1('SELECT password_hash FROM users WHERE id=$1 AND session_version=$2 AND is_active AND role=$3',[actor,req.user!.version,'founder']);
  if(!me || !await matches(d.password,me.password_hash)){
    await record('reauth_failed','high',actor,'security','denied');
    throw new HttpError(403,'Reauthentication failed');
  }
  await tx(async c=>{
    let result;
    if(d.action==='review') result=await c.query('UPDATE security_events SET reviewed_by=$1,reviewed_at=now() WHERE id=$2 AND reviewed_at IS NULL RETURNING id',[actor,d.target]);
    else if(d.action==='lock'||d.action==='unlock')
      result=await c.query("UPDATE security_control SET lockdown_until=CASE WHEN $1 THEN now()+interval '15 minutes' ELSE NULL END WHERE singleton RETURNING singleton",[d.action==='lock']);
    else result=await c.query(`UPDATE users SET session_version=session_version+1,
      suspended_until=CASE WHEN $2 THEN now()+interval '15 minutes' ELSE suspended_until END
      WHERE id=$1 AND role::text<>'founder' AND id<>$3 RETURNING id`,[d.target,d.action==='suspend',actor]);
    if(!result.rows.length) throw new HttpError(409,'Action unavailable for this target');
    await c.query('INSERT INTO audit_log(user_id,action,detail) VALUES($1,$2,$3)',[actor,'security_'+d.action,String(d.target??'system')]);
  });
  await record('security_'+d.action,d.action==='review'?'info':'high',actor,'security','applied');
  res.json({ok:true});
});
