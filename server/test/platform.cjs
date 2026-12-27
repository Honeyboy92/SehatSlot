delete process.env.VERCEL_ENV
const {PGlite}=require('@electric-sql/pglite')
const {btree_gist}=require('@electric-sql/pglite/contrib/btree_gist')
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const express=require('express')
const {pool}=require('../dist/db')
test('hospital isolation, finance, confirmed chat, prescription history and sessions', async t=>{
 const db=new PGlite({extensions:{btree_gist}})
 t.after(()=>db.close())
 await db.exec(fs.readFileSync('src/schema.sql','utf8'))
 for(const file of fs.readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('migrations/'+file,'utf8'))
 await db.exec(`INSERT INTO users(role,full_name,email) VALUES ('hospital_admin','A','a@test.example'),('receptionist','B','b@test.example'),('doctor','C','c@test.example'),('founder','D','d@test.example');
 INSERT INTO hospitals(name,type,location) VALUES ('One','private','A'),('Two','private','B');
 INSERT INTO users(role,full_name,email) VALUES ('patient','E','e@test.example'),('accountant','F','f@test.example');
 INSERT INTO hospital_managers VALUES(1,1,true,true);
 INSERT INTO doctors(user_id,doctor_code,specialization,qualifications) VALUES(3,'D123','Test','Test');
 INSERT INTO schedules(doctor_id,hospital_id,day_of_week,start_time,end_time) VALUES(3,1,2,'09:00','10:00'),(3,2,2,'11:00','12:00');`)
 pool.query=async(sql,p)=>{const r=await db.query(sql,p);return {...r,rowCount:r.affectedRows||r.rows.length}}
 pool.connect=async()=>({query:pool.query,release(){}})
 require('../dist/notify').flushEmails=async()=>{}
 const app=express()
 app.use(express.json(),(req,res,next)=>{req.user={id:({patient:5,doctor:3,founder:4,accountant:6})[req.get('role')]||1,role:req.get('role')};next()})
 app.use('/chat-push',require('../dist/chatPush').chatPush)
 app.use('/patient',require('../dist/routes/patient').patientRouter)
 app.use('/doctor',require('../dist/routes/doctor').doctorRouter)
 app.use('/refund-team',require('../dist/routes/refunds').refundsRouter)
 app.use('/staff',require('../dist/routes/staff').staffRouter)
 app.use('/reception',require('../dist/routes/reception').receptionRouter)
 app.use('/admin',require('../dist/routes/admin').adminRouter)
 app.use(require('../dist/routes/hospital').hospitalRouter)
 app.use((e,req,res,next)=>res.status(e.status||500).json({error:e.message}))
 const server=app.listen(0,'127.0.0.1')
 t.after(()=>server.close())
 await new Promise(r=>server.once('listening',r))
 async function call(path,status,body,role='hospital_admin'){
   const r=await fetch('http://127.0.0.1:'+server.address().port+path,{headers:{role,'content-type':'application/json'},method:body?'POST':'GET',body:JSON.stringify(body)})
   const data=await r.json()
   assert.equal(r.status,status,JSON.stringify(data))
   return data
 }
 for(const role of ['patient','doctor','accountant','receptionist','admin','founder']) await call('/desk',403,undefined,role)
 await call('/managers',403)
 assert.deepEqual((await call('/desk',200)).schedules.map(s=>s.id),[1])
 await call('/desk',409,{kind:'schedule',id:2,active:false})
 await call('/desk',200,{kind:'schedule',id:1,active:false})
 const create={kind:'createReceptionist',fullName:'Desk One',email:'desk@test.example',password:'Test-pass-12345'}
 await call('/desk',404,{kind:'attach',email:'b@test.example'})
 await call('/desk',400,{...create,hospitalId:2})
 await call('/desk',200,create)
 await call('/desk',409,create)
 const deskId=(await call('/desk',200)).staff.find(s=>s.name==='Desk One').id
 await assert.rejects(db.exec('INSERT INTO receptionist_hospitals VALUES('+deskId+',2)'),/unique|duplicate/i)
 await db.exec('UPDATE hospital_managers SET manage_staff=false,manage_schedule=false')
 await call('/desk',403,{...create,email:'blocked@test.example'})
 await call('/desk',403,{kind:'removeReceptionist',id:2})
 await call('/desk',403,{kind:'schedule',id:1,active:true})
 await db.exec(`
 INSERT INTO patients(user_id,patient_code) VALUES (5,'PT123');
 UPDATE doctors SET verified=true;
 INSERT INTO appointments(patient_id,doctor_id,hospital_id,appt_date,slot_time,status,fee,amount_due)
 VALUES(5,3,1,current_date,'10:00','cancelled',100,100)`)
 await call('/admin/stats',403)
 await call('/refund-team/refunds',403,undefined,'accountant')
 await call('/refund-team/refunds/1/action',403,{action:'approve'},'accountant')
 await call('/patient/chats/3',403,undefined,'patient')
 for(const role of ['admin','founder','hospital_admin','receptionist','accountant','doctor'])
   await call('/patient/chats/3',403,undefined,role)
 await db.exec("UPDATE appointments SET status='confirmed'")
 const rx={patientCode:'PT123',appointmentId:1,items:[{medicine:'Sample',dosage:'Test',duration:'Test'}]}
 const original=await call('/doctor/prescriptions',201,rx,'doctor')
 await call('/doctor/prescriptions',409,rx,'doctor')
 const amended={...rx,amendsId:original.prescriptionId,amendmentReason:'Corrected test note',notes:'Updated'}
 await call('/doctor/prescriptions',201,amended,'doctor')
 await call('/doctor/prescriptions',409,amended,'doctor')
 assert.equal((await db.query('select count(*)::int n from prescriptions')).rows[0].n,2)
 await call('/reception/check-in',404,{code:'WRONGTOKEN',method:'qr'},'receptionist')
 await db.exec(`INSERT INTO subscription_plans(name,price,discount_percent,duration_days,benefits) VALUES ('Gold',990,10,30,'Test');
 INSERT INTO subscriptions(patient_id,plan_id,status,amount,reference) VALUES(5,1,'pending',990,'Test')`)
 const review='/staff/subscriptions/1/decision'
 await call(review,403,{decision:'approve',verifiedAmount:990},'patient')
 await call(review,400,{decision:'approve'},'accountant')
 await call(review,409,{decision:'approve',verifiedAmount:100},'accountant')
 await call(review,200,{decision:'approve',verifiedAmount:990},'accountant')
 await call(review,409,{decision:'approve',verifiedAmount:990},'accountant')
 const auth=require('../dist/middleware')
 const legacy=require('jsonwebtoken').sign({id:5,role:'patient'},require('../dist/env').env.jwtSecret,{expiresIn:'1h'})
 const fresh=auth.signSession({id:5,role:'patient'})
 const session=async token=>{const req={cookies:{[auth.COOKIE_NAME]:token}};await auth.loadUser(req,{},()=>{});return req}
 const login=await session(legacy)
 assert.equal(login.user.id,5)
 await db.query("INSERT INTO chat_devices(token,user_id,session_hash,expires_at) VALUES('testonly',5,$1,now()+interval '1 hour')",[login.chatSession.hash])
 await auth.revokeSession(await session(legacy))
 assert.equal((await session(legacy)).user,undefined)
 assert.equal((await db.query("SELECT 1 FROM chat_devices")).rows.length,0)
 assert.equal((await session(fresh)).user.id,5)
 const msg={body:'Hello',requestId:require('node:crypto').randomUUID()}
 const sent=await call('/patient/chats/3/messages',201,msg,'patient')
 assert.equal((await call('/patient/chats/3/messages',201,msg,'patient')).id,sent.id)
 assert.equal((await call('/doctor/chats',200,undefined,'doctor')).chats[0].unread,1)
 const receipt='/chat-push/received'
 const event={messageId:sent.id}
 await call(receipt,403,event,'founder')
 assert.equal((await call(receipt,200,event,'patient')).display,false)
 assert.equal((await call(receipt,200,event,'doctor')).display,true)
 assert.equal((await call(receipt,200,event,'doctor')).display,false)
 await call('/doctor/chats/5',200,undefined,'doctor')
 assert.equal((await call('/patient/chats/3',200,undefined,'patient')).messages[0].read,true)
 await db.exec(`UPDATE appointments SET appt_date=(now() AT TIME ZONE 'Asia/Karachi')::date;
 INSERT INTO tokens(appointment_id,token_number,verification_code,expires_at) VALUES (1,'T1','VALID123',now()+interval '1 hour');
 INSERT INTO receptionist_hospitals(user_id,hospital_id) VALUES(1,1)`)
 const scan={code:'VALID123',method:'qr'}
 await call('/reception/check-in',400,{...scan,appointmentId:1},'receptionist')
 await call('/reception/check-in',400,{method:'qr',appointmentId:1},'receptionist')
 await call('/reception/check-in',200,scan,'receptionist')
 await call('/reception/check-in',409,scan,'receptionist')
 await call('/reception/check-in',409,{code:'VALID123',method:'code'},'receptionist')
 await db.exec("UPDATE appointments SET status='cancelled'")
 await db.exec(`INSERT INTO appointments(patient_id,doctor_id,hospital_id,appt_date,slot_time,fee,amount_due,hold_until)
 VALUES(5,3,1,current_date,'14:00',500,500,now()-interval '1 minute')`)
 assert.equal(await require('../dist/booking').releaseExpiredHolds(pool,{patientId:5}),1)
 const slot="INSERT INTO appointments(patient_id,doctor_id,hospital_id,appt_date,slot_time,fee,amount_due) VALUES(5,3,1,current_date,'14:00',500,500)"
 const race=await Promise.allSettled([db.query(slot),db.query(slot)])
 assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
 assert.ok(['23505','23P01'].includes(race.find(r=>r.status==='rejected').reason.code))
 await db.exec(`INSERT INTO payments(appointment_id,patient_id,amount,status) VALUES(1,5,500,'approved');
 INSERT INTO refunds(appointment_id,patient_id,original_amount,refund_amount,due_by,status,payout_method,payout_account,payout_title)
 VALUES(1,5,500,500,now()+interval '1 day','approved','bank','123456789','Test')`)
 const refund='/refund-team/refunds/1/action'
 const payout={action:'start_processing',payoutReference:'TESTREF'}
 await call(refund,200,payout,'founder')
 await call(refund,409,payout,'founder')
 await call(refund,400,{action:'mark_processed'},'founder')
 await call(refund,200,{action:'mark_processed',payoutVerified:true},'founder')
 await call(refund,409,{action:'mark_processed',payoutVerified:true},'founder')
 await call('/staff/payments/1/decision',409,{decision:'approve',verifiedInProvider:true,receivedAmount:500},'accountant')
 assert.equal((await call('/patient/chats',200,undefined,'patient')).chats.length,0)
 await call('/patient/chats/3/messages',403,msg,'patient')
 assert.equal((await db.query('select is_active from schedules where id=2')).rows[0].is_active,true)
})
