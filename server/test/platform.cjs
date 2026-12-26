const {PGlite}=require('@electric-sql/pglite')
const {btree_gist}=require('@electric-sql/pglite/contrib/btree_gist')
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const express=require('express')
const {pool}=require('../dist/db')
test('scoped hospital operations', async t=>{
 const db=new PGlite({extensions:{btree_gist}})
 t.after(()=>db.close())
 await db.exec(fs.readFileSync('src/schema.sql','utf8'))
 await db.exec(fs.readFileSync('migrations/007.sql','utf8'))
 await db.exec(`INSERT INTO users(role,full_name,email) VALUES ('hospital_admin','A','a@test.example'),('receptionist','B','b@test.example'),('doctor','C','c@test.example'),('founder','D','d@test.example');
 INSERT INTO hospitals(name,type,location) VALUES ('One','private','A'),('Two','private','B');
 INSERT INTO hospital_managers VALUES(1,1,true,true);
 INSERT INTO doctors(user_id,doctor_code,specialization,qualifications) VALUES(3,'D123','Test','Test');
 INSERT INTO schedules(doctor_id,hospital_id,day_of_week,start_time,end_time) VALUES(3,1,2,'09:00','10:00'),(3,2,2,'11:00','12:00');`)
 pool.query=async(sql,p)=>{const r=await db.query(sql,p);return {...r,rowCount:r.affectedRows||r.rows.length}}
 pool.connect=async()=>({query:pool.query,release(){}})
 const app=express()
 app.use(express.json(),(req,res,next)=>{req.user={id:1,role:req.get('role')};next()})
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
 for(const role of ['patient','doctor','accountant','receptionist','admin','founder']) await call('/desk',403,null??undefined,role)
 await call('/managers',403)
 assert.deepEqual((await call('/desk',200)).schedules.map(s=>s.id),[1])
 await call('/desk',409,{kind:'schedule',id:2,active:false})
 await call('/desk',200,{kind:'schedule',id:1,active:false})
 await call('/desk',200,{kind:'attach',email:'b@test.example'})
 await call('/desk',409,{kind:'attach',email:'b@test.example'})
 await db.exec('UPDATE hospital_managers SET manage_staff=false,manage_schedule=false')
 await call('/desk',403,{kind:'removeReceptionist',id:2})
 await call('/desk',403,{kind:'schedule',id:1,active:true})
 assert.equal((await db.query('select is_active from schedules where id=2')).rows[0].is_active,true)
})
