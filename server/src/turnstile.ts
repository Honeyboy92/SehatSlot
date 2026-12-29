import type { RequestHandler } from 'express';
import { env } from './env';
import { record, take } from './security';
import { HttpError } from './util';

const actions:Record<string,string>={
  '/auth/login':'login','/auth/register/patient':'signup','/auth/register/doctor':'signup',
  '/auth/register/resend':'resend','/auth/recover':'recover','/auth/reset':'reset',
  '/public/contact':'contact'
};
export async function validateTurnstile(token:string,action:string,secret:string,send:typeof fetch=fetch){
  if(!token || token.length>2048) return false;
  const response=await send('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST',body:new URLSearchParams({secret,response:token}),redirect:'error',
    signal:AbortSignal.timeout(6000)
  });
  if(!response.ok) throw new Error('Verification service unavailable');
  const result=await response.json() as {success?:boolean,hostname?:string,action?:string};
  return result.success===true && result.hostname===new URL(env.clientOrigin).hostname && result.action===action;
}

// Return a challenge before invoking the route or parsing multipart file uploads.
// During rollout v24 shares the original API. Origin is a browser signal, not proof of identity.
export const turnstile:RequestHandler=async(req,res,next)=>{
  const action=actions[req.path.toLowerCase().replace(/\/+$/,'')];
  if(req.method!=='POST'||!action) return next();
  const site=process.env.TURNSTILE_SITE_KEY, secret=process.env.TURNSTILE_SECRET_KEY;
  if(!site && !secret && process.env.TURNSTILE_REQUIRED!=='true') return next();
  if(!site||!secret||!/^[-_a-zA-Z0-9]{3,100}$/.test(site))
    throw new HttpError(503,'Verification is temporarily unavailable.');
  const token=req.get('X-SehatSlot-Turnstile');
  // Non-browser clients can omit Origin. Keep these routes rate-limited even
  // during the rollout. Never skip validation of a supplied token or MFA.
  if(process.env.SEHATSLOT_ROLLOUT==='legacy24' && process.env.TURNSTILE_REQUIRED!=='true'
    && !req.get('Origin') && !req.get('Sec-Fetch-Site') && !req.get('X-SehatSlot-Verify')
    && token===undefined && ['login','signup','resend'].includes(action)){
    res.locals.legacy24=true;
    await take('compat:'+action+':'+req.ip,action==='login'?10:5,300);
    return next();
  }
  if(!token){
    res.set({'X-SehatSlot-Action':action,'X-SehatSlot-Site':site});
    res.status(428).json({error:'A security check is required. Update your app or use the web version.'});
    return;
  }
  const ok=await validateTurnstile(token,action,secret).catch(()=>{throw new HttpError(503,'Verification unavailable. Retry shortly.')});
  if(!ok){
    await record('challenge_denied','medium',null,action,'denied');
    throw new HttpError(403,'Verification expired or failed. Please try again.');
  }
  next();
};
