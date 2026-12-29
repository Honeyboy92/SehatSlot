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
  JWT_SECRET:crypto.randomUUID(),SEHATSLOT_ROLLOUT:'legacy24',PRIVILEGED_MFA:'required',CLIENT_ORIGIN:'https://test.invalid',
  SECURITY_ALERT_TO:'alerts@test.invalid',SMTP_USER:'mock',SMTP_PASS:'mock'})
const {pool}=require('../dist/db')
const mail=require('../dist/mailer')
const sent=[]
mail.sendMail=async m=>sent.push(m)
const {createApp}=require('../dist/index')
const {maintenance,record,flushAlerts,take}=require('../dist/security')
const jwt=require('jsonwebtoken')

test('Android 24 compatibility rollout',async t=>{
 const db=new PGlite({extensions:{btree_gist}})
 t.after(()=>db.close())
 await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;')
 await db.exec(fs.readFileSync('src/schema.sql','utf8').split('-- Apply once under')[0])
 await db.exec('GRANT SELECT ON users TO authenticated; ALTER TABLE users ENABLE ROW LEVEL SECURITY')
 pool.query=async(sql,p)=>{const r=await db.query(sql,p);return {...r,rowCount:r.affectedRows||r.rows.length}}
 pool.connect=async()=>({query:pool.query,release(){}})
 const pw=crypto.randomUUID()
 const hash=await require('bcryptjs').hash(pw,4)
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
 const migration=fs.readFileSync('migrations/014-compat.sql','utf8')
 await t.test('two migrations preserve old grants and records and isolate new tables',async()=>{
   for(let i=0;i<2;i++) await db.exec('BEGIN;'+migration+'\nCOMMIT;')
   assert.equal((await db.query("SELECT has_table_privilege('authenticated','users','SELECT') AS allowed")).rows[0].allowed,true)
   assert.equal((await db.query("SELECT id FROM users WHERE session_version=0 AND password_hash=$1",[hash])).rows.length,roles.length)
   const tables=await db.query("SELECT relrowsecurity AS rls,has_table_privilege('anon',oid,'SELECT') OR has_table_privilege('authenticated',oid,'SELECT') AS exposed FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND relname LIKE 'security_%'")
   assert.equal(tables.rows.length,7)
   assert.ok(tables.rows.every(r=>r.rls&&!r.exposed))
 })
 await t.test('missing medical profile fails explicitly',async()=>{
   for(const [id,role] of [[3,'patient'],[4,'doctor']]){
     const cookie='sehatslot_session='+jwt.sign({id,role},process.env.JWT_SECRET,{expiresIn:'7d'})
     await call('auth/me',409,null,cookie)
   }
 })
 await db.exec("INSERT INTO patients(user_id,patient_code) VALUES(3,'PT123'); INSERT INTO doctors(user_id,doctor_code,specialization,qualifications) VALUES(4,'D123','Test','Test')")
 process.env.TURNSTILE_SITE_KEY='synthetic'
 process.env.TURNSTILE_SECRET_KEY=crypto.randomUUID()
 await t.test('production health validates configuration and DB without background jobs',async()=>{
   process.env.VERCEL_ENV='production'
   try{
     await call('health',200)
     delete process.env.TURNSTILE_SECRET_KEY
     await call('health',503)
   }finally{
     delete process.env.VERCEL_ENV
     process.env.TURNSTILE_SECRET_KEY=crypto.randomUUID()
   }
 })
 await t.test('old cookies, bcrypt logins and restored sessions for every role',async()=>{
   for(const [idx,role] of roles.entries()){
     const old='sehatslot_session='+jwt.sign({id:idx+1,role},process.env.JWT_SECRET,{expiresIn:'7d'})
     const staff=!['patient','doctor'].includes(role)
     const before=(await call('auth/me',200,null,old)).data.user
     if(staff) assert.equal(before,null)
     else assert.equal(before.role,role)
     if(staff) {
       const response=await call('auth/login',403,login(role))
       assert.ok(!response.cookie)
       assert.match(response.data.error,/8-digit/)
     }
     const {cookie}=await call('auth/login',200,{...login(role),password:staff?pw+' #'+code('login'):pw})
     assert.equal((await call('auth/me',200,null,cookie)).data.user.role,role)
     if(idx===4) await db.exec("DELETE FROM security_limits WHERE bucket IS NOT NULL")
   }
 })
 await t.test('web requires Turnstile, legacy throttles, strict mode closes compatibility',async()=>{
   for(const h of [{origin:'https://test.invalid'},{'sec-fetch-site':'same-origin'},{'X-SehatSlot-Verify':'1'}])
     await call('auth/login',428,login('patient'),'',h)
   await call('auth/recover',428,{})
   for(let i=0;i<4;i++)await call('auth/login',200,login('patient'))
   await call('auth/login',429,login('patient'))
   process.env.TURNSTILE_REQUIRED='true'
   await call('auth/login',428,login('patient'))
 })
})
