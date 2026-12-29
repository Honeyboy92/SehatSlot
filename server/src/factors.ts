import { randomInt } from 'node:crypto';
import { generateAuthenticationOptions,verifyAuthenticationResponse,generateRegistrationOptions,verifyRegistrationResponse } from '@simplewebauthn/server';
import { q,q1 } from './db';
import { env } from './env';
import { requiresMfa,digest,record,take,privileged } from './security';
import { sendMail,mailEnabled } from './mailer';
import { HttpError } from './util';

const invalid=()=>new HttpError(400,'Invalid or expired verification. Please start again.');
const rp=()=>new URL(env.clientOrigin).hostname;
async function save(u:any,purpose:string,value:string,cooldown=false){
  const ok=await q1(`INSERT INTO security_challenges AS c(user_id,purpose,digest,version,expires_at)
    VALUES($1,$2,$3,$4,now()+interval '5 minutes')
    ON CONFLICT(user_id,purpose) DO UPDATE SET digest=excluded.digest,version=excluded.version,
      attempts=0,created_at=now(),expires_at=excluded.expires_at
    WHERE NOT $5 OR c.created_at<now()-interval '60 seconds' RETURNING user_id`,
    [u.id,purpose,digest(u.id+':'+purpose+':'+value),u.session_version,cooldown]);
  return Boolean(ok);
}
export async function emailCode(u:any,purpose:'reset'|'login'|'enroll'){
  if(!mailEnabled) throw new HttpError(503,'Email verification is unavailable.');
  await take('send:'+purpose+':'+u.id,5);
  const code=String(randomInt(10000000,100000000));
  if(!await save(u,purpose,code,true)) return;
  try{
    await sendMail({to:u.email,subject:'SehatSlot '+purpose+' verification',
      text:'Your '+purpose+' code is '+code+'. It expires in five minutes. Never share this code. If you did not request it, contact support.'});
  }catch{
    await record('mail_failure','medium',null,'auth','delivery_failed');
    throw new HttpError(503,'Email verification is unavailable.');
  }
}
export async function consume(u:any,purpose:string,value:string){
  const row=await q1(`UPDATE security_challenges SET attempts=attempts+1
    WHERE user_id=$1 AND purpose=$2 AND version=$3 AND expires_at>now() AND attempts<5 RETURNING digest`,
    [u.id,purpose,u.session_version]);
  if(!row || row.digest!==digest(u.id+':'+purpose+':'+value) ||
    !await q1('DELETE FROM security_challenges WHERE user_id=$1 AND purpose=$2 AND digest=$3 AND version=$4 AND expires_at>now() RETURNING user_id',[u.id,purpose,row.digest,u.session_version])){
    await record('verification_failed','medium',null,'auth','denied');
    throw invalid();
  }
}

export async function secondFactor(u:any,input:any){
  if(!privileged(u.role)) return false;
  const k=await q1('SELECT * FROM security_keys WHERE user_id=$1',[u.id]);
  if(k){
    if(!input.assertion){
      const options=await generateAuthenticationOptions({rpID:rp(),allowCredentials:[{id:k.credential}],userVerification:'required'});
      await save(u,'assert',options.challenge);
      return {options};
    }
    if(input.assertion.id!==k.credential) throw invalid();
    await consume(u,'assert',input.challenge);
    const result=await verifyAuthenticationResponse({response:input.assertion,expectedChallenge:input.challenge,
      expectedOrigin:env.clientOrigin,expectedRPID:rp(),requireUserVerification:true,
      credential:{id:k.credential,publicKey:new Uint8Array(k.public_key),counter:Number(k.counter)}}).catch(()=>null);
    if(!result?.verified || !await q1('UPDATE security_keys SET counter=$1 WHERE user_id=$2 AND counter=$3 RETURNING user_id',
      [result.authenticationInfo.newCounter,u.id,k.counter])) throw invalid();
    return true;
  }
  if(!requiresMfa()) return false;
  if(!input.code){
    await emailCode(u,'login');
    return {emailCode:true};
  }
  await consume(u,'login',input.code);
  return true;
}

export async function enroll(u:any,input:any){
  if(!privileged(u.role)||await q1('SELECT 1 FROM security_keys WHERE user_id=$1',[u.id])) throw new HttpError(403,'Enrollment not available');
  if(!input.registration){
    if(!input.code){await emailCode(u,'enroll');return {emailCode:true};}
    await consume(u,'enroll',input.code);
    const options=await generateRegistrationOptions({rpName:'SehatSlot',rpID:rp(),userName:u.email,
      authenticatorSelection:{userVerification:'required',residentKey:'preferred'},attestationType:'none'});
    await save(u,'register',options.challenge);
    return {options};
  }
  await consume(u,'register',input.challenge);
  const r=await verifyRegistrationResponse({response:input.registration,expectedChallenge:input.challenge,
    expectedRPID:rp(),expectedOrigin:env.clientOrigin,requireUserVerification:true}).catch(()=>null);
  if(!r?.verified||!r.registrationInfo) throw invalid();
  const key=r.registrationInfo.credential;
  const added=await q1(`WITH changed AS (UPDATE users SET session_version=session_version+1 WHERE id=$1
    AND session_version=$5 RETURNING id) INSERT INTO security_keys(user_id,credential,public_key,counter)
    SELECT id,$2,$3,$4 FROM changed RETURNING user_id`,[u.id,key.id,Buffer.from(key.publicKey),key.counter,u.session_version]);
  if(!added) throw invalid();
  await record('passkey_added','high',u.id,'auth','sessions_revoked');
  return {ok:true};
}
