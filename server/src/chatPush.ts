import {Router} from 'express';
import {GoogleAuth} from 'google-auth-library';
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

let auth:GoogleAuth|undefined;
export async function pushChat(messageId:number,recipient:number){
  const project=process.env.FCM_PROJECT_ID;
  const config=process.env.FCM_CREDENTIALS_JSON;
  if(!project || !config || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)) return;
  const devices=await q(`SELECT token FROM chat_devices d WHERE user_id=$1 AND expires_at>now()
    AND NOT EXISTS(SELECT 1 FROM revoked_sessions WHERE token_hash=d.session_hash)
    ORDER BY updated_at DESC LIMIT 8`,[recipient]);
  if(!devices.length) return;
  if(!auth) {
    const credentials=JSON.parse(config);
    if(credentials.type!=='service_account' || credentials.project_id!==project) throw Error('Invalid sender project');
    auth=new GoogleAuth({credentials,scopes:['https://www.googleapis.com/auth/firebase.messaging']});
  }
  const access=await auth.getAccessToken();
  if(!access) throw Error('Missing sender authorization');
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
