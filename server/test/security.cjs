const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const crypto=require('node:crypto')
const {PGlite}=require('@electric-sql/pglite')
const {btree_gist}=require('@electric-sql/pglite/contrib/btree_gist')
delete process.env.VERCEL
delete process.env.VERCEL_ENV
for(const k of ['TURNSTILE_SITE_KEY','TURNSTILE_SECRET_KEY','TURNSTILE_REQUIRED']) delete process.env[k]
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'postgresql://127.0.0.1:1/synthetic',
  JWT_SECRET:crypto.randomUUID(),PRIVILEGED_MFA:'required',CLIENT_ORIGIN:'https://test.invalid',
  SECURITY_ALERT_TO:'alerts@test.invalid',SMTP_USER:'mock',SMTP_PASS:'mock'})
const {pool}=require('../dist/db')
const {hashPassword,matches}=require('../dist/passwords')
const mail=require('../dist/mailer')
const sent=[]
mail.sendMail=async m=>sent.push(m)
const {createApp}=require('../dist/index')
const {maintenance,record,flushAlerts,take}=require('../dist/security')
const jwt=require('jsonwebtoken')

test('local security controls',async t=>{
 const db=new PGlite({extensions:{btree_gist}})
 t.after(()=>db.close())
 await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;')
 await db.exec(fs.readFileSync('src/schema.sql','utf8'))
 await db.exec(fs.readFileSync('migrations/014.sql','utf8'))
 pool.query=async(sql,p)=>{const r=await db.query(sql,p);return {...r,rowCount:r.affectedRows||r.rows.length}}
 pool.connect=async()=>({query:pool.query,release(){}})
 const pw=crypto.randomUUID()
 const hash=await hashPassword(pw)
 const roles=['founder','admin','patient','doctor','receptionist','accountant','hospital_admin','refund_team']
 for(const role of roles) await db.query("INSERT INTO users(role,email,full_name,password_hash) VALUES($1,$2,'Synthetic',$3)",[role,role+'@test.invalid',hash])
 const server=createApp().listen(0,'127.0.0.1')
 t.after(()=>server.close())
 await new Promise(resolve=>server.once('listening',resolve))
 async function call(path,status,body,cookie='',headers={}){
  const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{
   method:body?'POST':'GET',headers:{'content-type':'application/json',cookie,...headers},
   body:body?JSON.stringify(body):undefined})
  assert.equal(r.status,status,path+' returned '+r.status)
  assert.match(r.headers.get('cache-control')||'',/no-store/)
  return {data:await r.json(),cookie:(r.headers.getSetCookie().find(c=>c.startsWith('sehatslot_session='))||'').split(';')[0]}
 }
 const login=role=>({email:role+'@test.invalid',password:pw})
 const code=purpose=>sent.filter(m=>m.subject.includes(purpose+' verification')).at(-1).text.match(/\d{8}/)[0]
 let founder,patient
 await t.test('RLS and grants on every app table',async()=>{
  const r=await db.query("SELECT relname FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND (NOT relrowsecurity OR has_table_privilege('anon',oid,'SELECT,INSERT,DELETE,UPDATE') OR has_table_privilege('authenticated',oid,'SELECT,INSERT,DELETE,UPDATE'))")
  assert.deepEqual(r.rows,[])
  await db.exec('SET ROLE anon')
  await assert.rejects(db.query('SELECT id FROM users'),/permission denied/)
  await db.exec('RESET ROLE')
 })
 await t.test('Argon2id, bcrypt compatibility, origin enforcement and default deny',async()=>{
  assert.ok(hash.startsWith('$argon2id$'))
  assert.ok(await matches(pw,await require('bcryptjs').hash(pw,4)))
  await call('auth/login',403,login('patient'),'',{origin:'https://outside.invalid'})
  await call('security',401)
  await call('admin/stats',401)
  await call('auth/register/patient',400,{...login('patient'),age:30,fullName:'Test',password:'short'})
  patient=(await call('auth/login',200,login('patient'))).cookie
  await call('admin/stats',403,null,patient)
  for(const [idx,role] of roles.entries()){
   if(!idx) continue
   const cookie='sehatslot_session='+jwt.sign({id:idx+1,role},process.env.JWT_SECRET,{expiresIn:'10m'})
   await call('security',['patient','doctor'].includes(role)?403:401,null,cookie)
  }
 })
 await t.test('MFA challenge, replay rejection, valid admin excluded, passkey options',async()=>{
  for(const role of ['founder','admin']){
   const r=await call('auth/login',202,login(role))
   assert.ok(!r.cookie && r.data.emailCode)
   const input={...login(role),code:code('login')}
   const session=await call('auth/login',200,input)
   await call('auth/login',400,input)
   if(role==='admin')await call('security',403,null,session.cookie)
   else founder=session.cookie
  }
  const dashboard=await call('security',200,null,founder)
  assert.equal(dashboard.data.sessions.length,2)
  assert.equal(dashboard.data.regions,null)
  await call('admin/audit',200,null,founder)
  assert.ok(dashboard.data.events.some(e=>e.area==='database'))
  assert.ok(!JSON.stringify(dashboard.data).includes(hash))
  await call('admin/users/3/reset-password',403,{password:pw,currentPassword:'wrong'},founder)
  await call('auth/passkey',200,{password:pw},founder)
  const options=await call('auth/passkey',200,{password:pw,code:code('enroll')},founder)
  assert.equal(options.data.options.rp.id,'test.invalid')
  await call('auth/passkey',400,{password:pw,challenge:options.data.options.challenge,registration:{}},founder)
 })
 await t.test('reauthentication, self lockout prevention, suspension and maintenance',async()=>{
  const action=(a,n,password=pw)=>({action:a,target:n,password,confirmed:true})
  await call('security/action',403,action('lock',undefined,'wrong'),founder)
  await call('security/action',409,action('suspend',1),founder)
  await call('security/action',200,action('lock'),founder)
  await call('patient/appointments',503,{},patient)
  await call('security/action',200,action('unlock'),founder)
  await call('security/action',200,action('suspend',4),founder)
  await call('auth/login',401,login('doctor'))
  await call('security/action',200,action('revoke',3),founder)
  await call('security/action',200,action('review',1),founder)
  assert.equal((await call('auth/me',200,null,patient)).data.user,null)
 })
 await t.test('session expiry, all-device logout and atomic recovery',async()=>{
  const expired='sehatslot_session='+jwt.sign({id:3,role:'patient'},process.env.JWT_SECRET,{expiresIn:-1})
  assert.equal((await call('auth/me',200,null,expired)).data.user,null)
  process.env.LOGIN_NOTICES='enabled'
  const a=(await call('auth/login',200,login('patient'))).cookie
  const b=(await call('auth/login',200,login('patient'))).cookie
  assert.ok(sent.some(m=>m.subject==='New sign-in to SehatSlot'))
  await call('auth/logout-all',200,{},a)
  assert.equal((await call('auth/me',200,null,b)).data.user,null)
  const c=(await call('auth/login',200,login('patient'))).cookie
  await call('auth/recover',202,{email:'patient@test.invalid'})
  const input={email:'patient@test.invalid',password:crypto.randomUUID(),code:code('reset')}
  await call('auth/reset',200,input)
  await call('auth/reset',400,input)
  assert.equal((await call('auth/me',200,null,c)).data.user,null)
  await call('auth/login',200,input)
 })
 await t.test('progressive throttling, alert suppression, retries, retention and sensitive data exclusion',async()=>{
  for(let i=0;i<4;i++)await call('auth/login',401,{...login('admin'),password:'wrong'})
  await call('auth/login',429,login('admin'))
  await take('synthetic',1);await assert.rejects(take('synthetic',1),e=>e.status===429)
  const count=sent.length
  await record('synthetic','high',null,'auth','denied')
  await record('synthetic','high',null,'auth','denied')
  assert.equal(sent.length,count+1)
  mail.sendMail=async()=>{throw Error('mock failure')}
  await record('delivery_test','critical',null,'auth','denied')
  mail.sendMail=async m=>sent.push(m)
  await db.exec("UPDATE security_alerts SET next_try=now() WHERE sent_at IS NULL")
  await flushAlerts()
  await db.exec("UPDATE security_events SET created_at=now()-interval '91 days' WHERE severity='info'")
  await maintenance()
  assert.ok(sent.some(m=>m.subject.includes('daily')))
  assert.ok(sent.some(m=>m.text.includes('delivery_test')))
  const logs=JSON.stringify((await db.query('SELECT * FROM security_events')).rows)+JSON.stringify(sent.filter(m=>m.to===process.env.SECURITY_ALERT_TO))
  for(const secret of [pw,hash,founder,code('reset'),'patient@test.invalid'])assert.ok(!logs.includes(secret))
  assert.equal((await db.query("SELECT * FROM security_events WHERE severity='info' AND created_at<now()-interval '90 days'")).rows.length,0)
 })
 await t.test('passkey enrollment, session invalidation, verified sign-in and single-use challenge',async()=>{
  const key=require('./passkey-fixture.cjs')()
  const input=login('hospital_admin')
  await call('auth/login',202,input)
  const {cookie}=await call('auth/login',200,{...input,code:code('login')})
  await call('auth/passkey',200,{password:pw},cookie)
  const options=(await call('auth/passkey',200,{password:pw,code:code('enroll')},cookie)).data.options
  const registration=key.registration(options.challenge)
  await call('auth/passkey',200,{password:pw,registration,challenge:options.challenge},cookie)
  assert.equal((await call('auth/me',200,null,cookie)).data.user,null)
  async function challenge(){
    const r=await call('auth/login',202,input)
    assert.equal(r.cookie,'')
    assert.equal(r.data.options.allowCredentials[0].id,registration.id)
    return r.data.options.challenge
  }
  const first=await challenge()
  await call('auth/login',400,{...input,challenge:first,assertion:key.assertion(first,'https://other.invalid')})
  const second=await challenge()
  await call('auth/login',400,{...input,challenge:second,assertion:key.assertion(second,undefined,false)})
  const third=await challenge()
  const answer={...input,challenge:third,assertion:key.assertion(third)}
  const session=await call('auth/login',200,answer)
  assert.equal((await call('auth/me',200,null,session.cookie)).data.user.role,'hospital_admin')
  await call('auth/login',400,answer)
 })
 await t.test('Turnstile gated requests, hostname, action, rejection and provider failure',async()=>{
  const {validateTurnstile}=require('../dist/turnstile')
  const secret=crypto.randomUUID(),token=crypto.randomUUID()
  const fake=(data)=>async(url,options)=>{
   assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify')
   assert.ok(options.body.get('response')===token && options.body.get('secret')===secret)
   return Response.json(data)
  }
  const ok={hostname:'test.invalid',action:'contact',success:true}
  assert.equal(await validateTurnstile(token,'contact',secret,fake(ok)),true)
  for(const change of [{hostname:'other.invalid'},{action:'login'},{success:false}])
   assert.equal(await validateTurnstile(token,'contact',secret,fake({...ok,...change})),false)
  await assert.rejects(validateTurnstile(token,'contact',secret,async()=>new Response(null,{status:503})))
  process.env.TURNSTILE_REQUIRED='true'
  try{
   await call('public/contact',503,{})
   process.env.TURNSTILE_SITE_KEY='synthetic'
   process.env.TURNSTILE_SECRET_KEY=secret
   await call('public/contact',428,{})
   await call('auth/recover',428,{})
   await call('auth/register/patient',428,{})
   await call('auth/login',428,login('founder'),'',{'user-agent':'Android'})
   await call('auth/me',200,null,founder)
  } finally {for(const k of ['TURNSTILE_SITE_KEY','TURNSTILE_SECRET_KEY','TURNSTILE_REQUIRED']) delete process.env[k]}
 })
 await t.test('isolated database snapshot restores app records, controls and permissions',async()=>{
  const copy=await db.dumpDataDir()
  const restored=new PGlite({loadDataDir:copy,extensions:{btree_gist}})
  try {
   assert.equal((await restored.query('SELECT id FROM users')).rows.length,roles.length)
   assert.ok((await restored.query('SELECT id FROM security_events')).rows.length>0)
   assert.equal((await restored.query("SELECT has_table_privilege('anon','public.users','SELECT') AS allowed")).rows[0].allowed,false)
  } finally {await restored.close()}
 })
})
