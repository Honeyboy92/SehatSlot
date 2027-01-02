// Only starts a disposable loopback PostgreSQL cluster. Never uses the configured application DB.
const {test}=require('node:test')
const {execFileSync}=require('node:child_process')
const {join}=require('node:path')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const express=require('express')
const bin=process.env.TEST_PG_BIN
test('concurrent booking, payment, review, check-in, refund and prescription', {skip:!bin}, async t=>{
 const dir=fs.mkdtempSync(join(require('node:os').tmpdir(),'ss-test-'))
 const pass=require('node:crypto').randomBytes(32).toString('hex')
 const port=45000+Math.floor(Math.random()*5000)
 function pg(cmd,args){execFileSync(join(bin,cmd),args,{windowsHide:true,stdio:'ignore',timeout:60000})}
 const secret=dir+'.pw'
 fs.writeFileSync(secret,pass+'\n',{mode:0o600,flag:'wx'})
 try {pg('initdb',['-D',dir,'-U','testonly','-A','scram-sha-256','--pwfile='+secret,'--no-locale','-E','UTF8'])} finally {fs.unlinkSync(secret)}
 pg('pg_ctl',['-D',dir,'-l',join(dir,'test.log'),'-o','-h 127.0.0.1 -p '+port,'-w','start'])
 let pool,server
 t.after(async()=>{
   if(server) server.close()
   if(pool) await pool.end()
   pg('pg_ctl',['-D',dir,'-m','fast','-w','stop'])
 })
 process.env.DATABASE_URL='postgres://testonly:'+pass+'@127.0.0.1:'+port+'/postgres'
 process.env.NODE_ENV='test'
 delete process.env.VERCEL_ENV
 pool=require('../dist/db').pool
 require('../dist/notify').flushEmails=async()=>{}
 const q=sql=>pool.query(sql)
 const peers=await Promise.all([q('select pg_backend_pid() pid,pg_sleep(0.1)'),q('select pg_backend_pid() pid,pg_sleep(0.1)')])
 assert.notEqual(peers[0].rows[0].pid,peers[1].rows[0].pid)
 await q(fs.readFileSync('src/schema.sql','utf8'))
 await q(`INSERT INTO users(role,full_name,email) VALUES ('patient','A','a@test.invalid'),('patient','B','b@test.invalid'),('doctor','C','c@test.invalid'),('accountant','D','d@test.invalid'),('receptionist','E','e@test.invalid'),('founder','F','f@test.invalid');
 INSERT INTO hospitals(name,type,location) VALUES ('One','private','A');
 INSERT INTO receptionist_hospitals VALUES(5,1);
 INSERT INTO doctors(user_id,doctor_code,specialization,qualifications,verified,consultation_fee) VALUES(3,'D123','Test','Test',true,250);
 INSERT INTO patients(user_id,patient_code) VALUES(1,'PT001'),(2,'PT002');
 INSERT INTO doctor_hospitals(doctor_id,hospital_id) VALUES(3,1);
 INSERT INTO schedules(doctor_id,hospital_id,day_of_week,start_time,end_time) SELECT 3,1,i,'09:00','12:00' FROM generate_series(0,6)i;
 INSERT INTO payment_methods(name,kind,account_title,account_number) VALUES('Test','bank','Test','123456')`)
 const app=express()
 app.use(express.json(),(req,res,next)=>{const id=Number(req.get('actor'));req.user={id,role:['','patient','patient','doctor','accountant','receptionist','founder','admin'][id]};next()})
 for(const name of ['patient','staff','doctor','reception','refunds','public','admin']) app.use('/'+name,require('../dist/routes/'+name)[name+'Router'])
 app.use((e,req,res,next)=>res.status(e.status||500).json({error:e.message}))
 server=app.listen(0,'127.0.0.1')
 await new Promise(r=>server.once('listening',r))
 async function post(actor,path,data){
   const form=data instanceof FormData
   const r=await fetch('http://127.0.0.1:'+server.address().port+path,{method:'POST',headers:{actor:String(actor),...form?{}:{'content-type':'application/json'}},body:form?data:JSON.stringify(data)})
   return {actor,status:r.status,data:await r.json()}
 }
 async function race(label,first,second,expected=201){
   const responses=await Promise.all([first,second])
   assert.deepEqual(responses.map(r=>r.status).sort(),[expected,409],label+' status mismatch')
   console.log(label,expected,409)
   return responses.find(r=>r.status===expected)
 }
 {
 const request='/doctor/featured', body={pmdc:'12345-P'}
 assert.equal((await post(1,request,body)).status,403)
 assert.equal((await post(3,request,{pmdc:''})).status,400)
 await race('PMDC submission',post(3,request,body),post(3,request,body))
 const review=async()=>'/admin/featured/'+(await q("select id from doctor_feature_requests where status='pending'")).rows[0].id
 const first=await review()
 const call=(actor,path,method='GET',body)=>fetch('http://127.0.0.1:'+server.address().port+path,{method,headers:{actor:String(actor),'content-type':'application/json'},body:JSON.stringify(body)})
 assert.equal((await call(7,'/admin/featured')).status,403)
 assert.equal((await call(6,'/admin/doctors/3','PUT',{featured:true})).status,403)
 assert.equal((await (await call(6,'/admin/featured')).json()).requests[0].pmdc,body.pmdc)
 assert.equal((await (await call(3,'/doctor/profile')).json()).profile.featureRequest.status,'pending')
 assert.equal((await (await call(1,'/public/doctors?featured=true')).json()).doctors.length,0)
 const approve={approve:true,checked:true}
 assert.equal((await post(7,first,approve)).status,403)
 assert.equal((await post(3,first,approve)).status,403)
 assert.equal((await post(6,first,{approve:true})).status,400)
 assert.equal((await post(6,first,{approve:false,reason:'Check number'})).status,200)
 assert.equal((await post(3,request,body)).status,201)
 assert.equal((await post(6,first,approve)).status,409)
 const next=await review()
 await race('PMDC decision',post(6,next,approve),post(6,next,approve),200)
 assert.equal((await q('select featured from doctors where user_id=3')).rows[0].featured,true)
 const listed=await (await call(1,'/public/doctors?featured=true')).json()
 assert.equal(listed.doctors.length,1)
 assert.equal(JSON.stringify(listed).includes(body.pmdc),false)
 assert.equal((await call(7,'/admin/doctors/3','PUT',{featured:false})).status,403)
 assert.equal((await call(6,'/admin/doctors/3','PUT',{featured:false})).status,200)
 assert.equal((await (await call(3,'/doctor/profile')).json()).profile.featureRequest.status,'revoked')
 }
 const date=(await q("SELECT ((now() AT TIME ZONE 'Asia/Karachi')::date+1)::text d")).rows[0].d
 const publicDoctor=async()=> (await (await fetch('http://127.0.0.1:'+server.address().port+'/public/doctors/3')).json()).doctor
 assert.equal((await publicDoctor()).minFee,325)
 await q('UPDATE doctor_hospitals SET fee=255 WHERE doctor_id=3')
 assert.equal((await publicDoctor()).hospitals[0].fee,332)
 await q('UPDATE doctor_hospitals SET fee=NULL WHERE doctor_id=3')
 const stale=await post(1,'/patient/appointments',{doctorId:3,hospitalId:1,date,time:'10:00',expectedTotal:250})
 assert.equal(stale.status,409)
 const book=actor=>post(actor,'/patient/appointments',{doctorId:3,hospitalId:1,date,time:'10:00'})
 const winner=await race('same slot',book(1),book(2))
 assert.equal(winner.data.amountDue,325)
 const id=winner.data.appointmentId
 const snapshot=(await pool.query("SELECT detail FROM appointment_events WHERE appointment_id=$1 AND event='slot_reserved'",[id])).rows[0].detail
 assert.equal(snapshot.tokenBase,250)
 assert.equal(snapshot.platformFee,75)
 function pay(){
   const f=new FormData()
   f.set('screenshot',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'test.png')
   f.set('methodId','1');f.set('reference','TESTREF')
   return post(winner.actor,'/patient/appointments/'+id+'/pay',f)
 }
 const profile=actor=>fetch('http://127.0.0.1:'+server.address().port+'/doctor/profile',{headers:{actor:String(actor)}})
 async function sales(){
   const r=await profile(3)
   assert.equal(r.status,200)
   return Number((await r.json()).profile.verifiedTokenSales)
 }
 assert.equal((await profile(1)).status,403)
 await race('payment',pay(),pay())
 assert.equal(await sales(),0)
 const approve=()=>post(4,'/staff/payments/1/decision',{decision:'approve',receivedAmount:325,verifiedInProvider:true})
 await race('approval',approve(),approve(),200)
 assert.equal(await sales(),250)
 const token=(await q('SELECT verification_code FROM tokens')).rows[0].verification_code
 await q("UPDATE appointments SET appt_date=(now() AT TIME ZONE 'Asia/Karachi')::date;UPDATE tokens SET expires_at=now()+interval '1 hour'")
 const scan=()=>post(5,'/reception/check-in',{code:token,method:'qr'})
 assert.equal((await post(5,'/reception/check-in',{code:'SYNTHETIC-INVALID',method:'qr'})).status,404)
 await q("UPDATE tokens SET expires_at=now()-interval '1 minute'")
 assert.equal((await scan()).status,409)
 await q("UPDATE tokens SET expires_at=now()+interval '1 hour'")
 await race('QR',scan(),scan(),200)
 const rx=()=>post(3,'/doctor/prescriptions',{patientCode:'PT00'+winner.actor,appointmentId:id,items:[{medicine:'Test',dosage:'Test',duration:'Test'}]})
 await race('prescription',rx(),rx())
 await q(`INSERT INTO refunds(appointment_id,patient_id,original_amount,refund_amount,due_by,status,payout_method,payout_account,payout_title)
 SELECT id,patient_id,325,325,now()+interval '1 day','approved','bank','123456789','Test' FROM appointments`)
 assert.equal(await sales(),0)
 const payout=()=>post(6,'/refunds/refunds/1/action',{action:'start_processing',payoutReference:'FAKEREF'})
 await race('refund',payout(),payout(),200)
})
