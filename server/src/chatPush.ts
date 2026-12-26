import {Router} from 'express';
import {IdentityPoolClient} from 'google-auth-library';
import {getVercelOidcToken} from '@vercel/oidc';
import {z} from 'zod';
import {q,q1} from './db';
import {requireRole,validate} from './middleware';
import {HttpError,wrap} from './util';

export const chatPush=Router();
chatPush.use(requireRole('patient','doctor'));
chatPush.post('/device',wrap(async(req,res)=>{
  const {token}=validate(z.object({token:z.string().trim().min(30).max(1024)}),req.body);
  if(!req.chatSession) throw new HttpError(401,'Please sign in');
  await q(`INSERT INTO chat_devices(token,user_id,session_hash,expires_at) VALUES($1,$2,$3,to_timestamp($4))
    ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id, session_hash=excluded.session_hash,
      expires_at=excluded.expires_at,updated_at=now()`,[token,req.user!.id,req.chatSession.hash,req.chatSession.exp]);
  res.json({ok:true});
}));
chatPush.post('/received',wrap(async(req,res)=>{
  const {messageId}=validate(z.object({messageId:z.number().int().positive()}),req.body);
  const patient=req.user!.role==='patient';
  const row=await q1(`UPDATE chat_messages m SET delivered_at=now()
    WHERE id=$1 AND ${patient?'patient_id':'doctor_id'}=$2 AND sender_role<>$3 AND delivered_at IS NULL
    AND NOT ${patient?'read_by_patient':'read_by_doctor'}
    AND EXISTS(SELECT 1 FROM appointments a JOIN doctors d ON d.user_id=a.doctor_id
      JOIN users du ON du.id=a.doctor_id JOIN users pu ON pu.id=a.patient_id
      WHERE a.patient_id=m.patient_id AND a.doctor_id=m.doctor_id AND a.status='confirmed'
      AND d.verified AND du.is_active AND pu.is_active) RETURNING id`,[messageId,req.user!.id,req.user!.role]);
  res.set('Cache-Control','no-store').json({display:!!row});
}));

const project='sehatslot-android-92';
let auth:IdentityPoolClient|undefined;
export async function pushChat(messageId:number,recipient:number){
  if(process.env.VERCEL_ENV!=='production') return;
  const devices=await q(`SELECT token FROM chat_devices d WHERE user_id=$1 AND expires_at>now()
    AND NOT EXISTS(SELECT 1 FROM revoked_sessions WHERE token_hash=d.session_hash)
    ORDER BY updated_at DESC LIMIT 8`,[recipient]);
  if(!devices.length) return;
  const access=await senderToken();
  await sendToDevices(messageId,recipient,devices,access);
}

async function senderToken(){
  if(!auth) {
    auth=new IdentityPoolClient({
      type:'external_account',
      audience:'//iam.googleapis.com/projects/744101103968/locations/global/workloadIdentityPools/sehatslot-vercel/providers/production',
      subject_token_type:'urn:ietf:params:oauth:token-type:jwt',
      token_url:'https://sts.googleapis.com/v1/token',
      subject_token_supplier:{getSubjectToken:async()=>getVercelOidcToken()},
      service_account_impersonation_url:'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/chat-push@sehatslot-android-92.iam.gserviceaccount.com:generateAccessToken',
      scopes:['https://www.googleapis.com/auth/firebase.messaging']
    });
  }
  const {token:access}=await auth.getAccessToken();
  if(!access) throw Error('Missing sender authorization');
  return access;
}

export async function verifySender(){
  try{
    const access=await senderToken();
    const r=await fetch('https://fcm.googleapis.com/v1/projects/'+project+'/messages:send',{
      method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},
      signal:AbortSignal.timeout(5000),
      body:JSON.stringify({validate_only:true,message:{topic:'sehatslot-validation-only',data:{probe:'true'}}})
    });
    return r.status;
  }catch(e){
    const reason=e instanceof Error?e.message:'';
    const info=(e as any)?.response?.data;
    const msg=[reason,info?.error_description,info?.error?.message].join(' ').toLowerCase();
    const hints=['issuer','audience','attribute','permission','invalid_grant','invalid_target','oidc','unauthorized','invalid_request','credential','disabled','token','not found','cannot','policy','forbidden','environment','scope','signature','format','undefined','client'].filter(k=>msg.includes(k));
    const jwt=await getVercelOidcToken().catch(()=>'');
    const claims=jwt?JSON.parse(Buffer.from(jwt.split('.')[1],'base64url').toString()):{};
    return {hints,status:(e as any)?.response?.status,issuer:claims.iss==='https://oidc.vercel.com/honeyboy92s-projects',audience:claims.aud==='https://vercel.com/honeyboy92s-projects',project:claims.project_id==='prj_NflvwL1ETdfaljvkC8AzqyIQPKXr',team:claims.owner_id==='team_mEX3HrDquwEnmtMP0cfjqqC0',production:claims.environment==='production'};
  }
}
async function sendToDevices(messageId:number,recipient:number,devices:{token:string}[],access:string){
  await Promise.all(devices.map(async({token})=>{
    const r=await fetch('https://fcm.googleapis.com/v1/projects/'+project+'/messages:send',{
      method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},
      signal:AbortSignal.timeout(4500),
      body:JSON.stringify({message:{token,data:{messageId:String(messageId)},android:{priority:'high',ttl:'300s'}}})
    });
    if(!r.ok){
      const result=await r.json() as {error?:{details?:{errorCode?:string}[]}};
      if(result.error?.details?.some(d=>d.errorCode==='UNREGISTERED')) await q('DELETE FROM chat_devices WHERE token=$1 AND user_id=$2',[token,recipient]);
      else console.warn('Chat push refused',r.status);
    }
  }));
}
