import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { tx, q } from '../db';
import { requireRole, validate } from '../middleware';
import { HttpError, wrap, isUniqueViolation } from '../util';

export const hospitalRouter = Router();
const id = z.number().int().positive();
const rights = z.object({ manageStaff: z.boolean(), manageSchedule: z.boolean() });

hospitalRouter.get('/managers', requireRole('founder'), wrap(async (_req,res) => {
  res.json({managers: await q(`SELECT u.id,u.full_name AS name,h.name AS hospital,m.manage_staff AS "manageStaff",
    m.manage_schedule AS "manageSchedule" FROM hospital_managers m JOIN users u ON m.user_id=u.id
    JOIN hospitals h ON h.id=m.hospital_id ORDER BY u.id`)});
}));
hospitalRouter.post('/managers', requireRole('founder'), wrap(async (req,res) => {
  const d=validate(rights.extend({hospitalId:id, fullName:z.string().trim().min(2).max(100),
    email:z.string().trim().toLowerCase().email(),password:z.string().min(12).max(72).refine(p=>Buffer.byteLength(p)<=72)}),req.body);
  const hash=await bcrypt.hash(d.password,12);
  try {
    const userId=await tx(async c=>{
      const h=await c.query('SELECT id FROM hospitals WHERE id=$1 AND approved AND is_active FOR SHARE',[d.hospitalId]);
      if(!h.rowCount) throw new HttpError(404,'Active hospital required');
      const u=await c.query("INSERT INTO users(role,full_name,email,password_hash) VALUES ('hospital_admin',$1,$2,$3) RETURNING id",[d.fullName,d.email,hash]);
      const uid=u.rows[0].id;
      await c.query('INSERT INTO hospital_managers(user_id,hospital_id,manage_staff,manage_schedule) VALUES ($1,$2,$3,$4)',[uid,d.hospitalId,d.manageStaff,d.manageSchedule]);
      await c.query("INSERT INTO audit_log(user_id,action,detail) VALUES ($1,'manager_created',$2)",[req.user!.id,JSON.stringify({uid,hospital:d.hospitalId})]);
      return uid;
    });
    res.status(201).json({id:userId});
  } catch(e) {
    if(isUniqueViolation(e,'email')) throw new HttpError(409,'Email already registered');
    throw e;
  }
}));
hospitalRouter.put('/managers/:id',requireRole('founder'),wrap(async(req,res)=>{
  const d=validate(rights,req.body);
  const uid=validate(id,Number(req.params.id));
  await tx(async c=>{
    const changed=await c.query('UPDATE hospital_managers SET manage_staff=$2,manage_schedule=$3 WHERE user_id=$1',[uid,d.manageStaff,d.manageSchedule]);
    if(!changed.rowCount) throw new HttpError(404,'Manager not found');
    await c.query("INSERT INTO audit_log(user_id,action,detail) VALUES ($1,'manager_rights',$2)",[req.user!.id,JSON.stringify({uid,...d})]);
  });
  res.json({ok:true});
}));

hospitalRouter.use(requireRole('hospital_admin'));
hospitalRouter.get('/desk',wrap(async(req,res)=>{
  const rows=await q(`SELECT h.id,h.name,h.phone,h.address,m.manage_staff AS "manageStaff",m.manage_schedule AS "manageSchedule",
    (SELECT json_agg(s ORDER BY s.name) FROM (
      SELECT u.full_name AS name,u.id,u.role FROM doctor_hospitals d JOIN users u ON u.id=d.doctor_id WHERE d.hospital_id=h.id
      UNION ALL SELECT u.full_name,u.id,u.role FROM receptionist_hospitals r JOIN users u ON u.id=r.user_id WHERE r.hospital_id=h.id
    ) s) AS staff,
    (SELECT json_agg(s ORDER BY s.id) FROM (SELECT a.id,u.full_name AS doctor,a.day_of_week AS weekday,a.start_time AS start,a.end_time AS finish,a.is_active AS active
      FROM schedules a JOIN users u ON u.id=a.doctor_id WHERE a.hospital_id=h.id) s) AS schedules,
    (SELECT json_agg(t) FROM (SELECT status,count(*)::int AS visits FROM appointments WHERE hospital_id=h.id AND appt_date BETWEEN
      (now() AT TIME ZONE 'Asia/Karachi')::date-29 AND (now() AT TIME ZONE 'Asia/Karachi')::date GROUP BY status) t) AS report
    FROM hospital_managers m JOIN hospitals h ON m.hospital_id=h.id WHERE m.user_id=$1 AND h.approved AND h.is_active`,[req.user!.id]);
  if(!rows.length) throw new HttpError(403,'No active hospital assignment');
  res.json(rows[0]);
}));
const change=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('contact'),phone:z.string().trim().min(5).max(30),address:z.string().trim().min(3).max(250)}),
  z.object({kind:z.literal('schedule'),id,active:z.boolean()}),
  z.object({kind:z.literal('createReceptionist'),fullName:z.string().trim().min(2).max(100),
    email:z.string().trim().toLowerCase().email(),password:z.string().min(12).max(72).refine(p=>Buffer.byteLength(p)<=72)}).strict(),
  z.object({kind:z.literal('attach'),email:z.string().trim().toLowerCase().email()}),
  z.object({kind:z.literal('removeReceptionist'),id})
]);
hospitalRouter.post('/desk',wrap(async(req,res)=>{
  const d=validate(change,req.body);
  await tx(async c=>{
    const {rows:[m]}=await c.query(`SELECT m.* FROM hospital_managers m JOIN hospitals h ON m.hospital_id=h.id
      WHERE m.user_id=$1 AND h.approved AND h.is_active FOR UPDATE OF m FOR SHARE OF h`,[req.user!.id]);
    if(!m || !(d.kind==='schedule'?m.manage_schedule:m.manage_staff)) throw new HttpError(403,'Permission required');
    const h=m.hospital_id;
    let target:number=h;
    if(d.kind==='contact') await c.query('UPDATE hospitals SET phone=$1,address=$2 WHERE id=$3',[d.phone,d.address,h]);
    if(d.kind==='schedule'){
      target=d.id;
      const r=await c.query('UPDATE schedules SET is_active=$1 WHERE id=$2 AND hospital_id=$3 AND is_active<>$1',[d.active,d.id,h]);
      if(!r.rowCount) throw new HttpError(409,'Schedule unavailable or unchanged');
    }
    if(d.kind==='createReceptionist'){
      const hash=await bcrypt.hash(d.password,12);
      const created=await c.query(`INSERT INTO users(role,full_name,email,password_hash)
        VALUES ('receptionist',$1,$2,$3) ON CONFLICT DO NOTHING RETURNING id`,[d.fullName,d.email,hash]);
      if(!created.rowCount) throw new HttpError(409,'Email already registered');
      target=created.rows[0].id;
      await c.query('INSERT INTO receptionist_hospitals(user_id,hospital_id) VALUES($1,$2)',[target,h]);
    }
    if(d.kind==='attach'){
      const {rows:[u]}=await c.query(`SELECT id,role FROM users WHERE email=$1 AND is_active AND
        role='doctor' AND EXISTS(SELECT 1 FROM doctors WHERE user_id=users.id AND verified) FOR SHARE`,[d.email]);
      if(!u) throw new HttpError(404,'Eligible staff member required');
      target=u.id;
      const r=await c.query('INSERT INTO doctor_hospitals(doctor_id,hospital_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[u.id,h]);
      if(!r.rowCount) throw new HttpError(409,'Already assigned');
    }
    if(d.kind==='removeReceptionist'){
      target=d.id;
      const r=await c.query('DELETE FROM receptionist_hospitals WHERE user_id=$1 AND hospital_id=$2',[d.id,h]);
      if(!r.rowCount) throw new HttpError(404,'Assignment not found');
    }
    await c.query("INSERT INTO audit_log(user_id,action,detail) VALUES ($1,$2,$3)",[req.user!.id,'hospital_'+d.kind,JSON.stringify({h,target})]);
  });
  res.json({ok:true});
}));
