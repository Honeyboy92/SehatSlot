import { Router } from 'express';
import { PoolClient } from 'pg';
import { z } from 'zod';
import { q, tx } from './db';
import { requireRole, validate } from './middleware';
import { HttpError, wrap } from './util';

export async function withdraw(c:PoolClient, id:number, actor:number, reason:string) {
  const result = await c.query(`UPDATE doctor_feature_requests SET status='revoked',reason=$2
    WHERE doctor_id=$1 AND status IN ('pending','approved') RETURNING id`,[id,reason]);
  if(result.rowCount) {
    await c.query('UPDATE doctors SET featured=false WHERE user_id=$1',[id]);
    await log(c,actor,'revoked',result.rows[0].id);
  }
}
async function log(c:PoolClient, actor:number, action:string, id:number) {
  await c.query('INSERT INTO audit_log(user_id,action,detail) VALUES ($1,$2,$3)',
    [actor,'feature_'+action,'Request '+id]);
}

export function doctorFeatures(doctor:Router) {
  doctor.post('/featured',requireRole('doctor'),wrap(async(req,res)=>{
    const {pmdc}=validate(z.object({pmdc:z.string().trim().toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9/-]{1,30}[A-Z0-9]$/).regex(/[0-9]/)}).strict(),req.body);
    const id=req.user!.id;
    await tx(async c=>{
      const {rows:[d]}=await c.query(`SELECT d.featured FROM doctors d JOIN users u ON u.id=d.user_id
        WHERE d.user_id=$1 AND d.verified AND NOT d.rejected AND u.is_active FOR UPDATE OF d`,[id]);
      if(!d) throw new HttpError(403,'Doctor verification is required first.');
      if(d.featured) throw new HttpError(409,'Already featured.');
      const {rows:[r]}=await c.query(`INSERT INTO doctor_feature_requests(doctor_id,pmdc)
        VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id`,[id,pmdc]);
      if(!r) throw new HttpError(409,'Your request is already under review.');
      await log(c,id,'submitted',r.id);
    });
    res.status(201).json({ok:true});
  }));

}

export function founderFeatures(admin:Router) {
  admin.get('/featured',requireRole('founder'),wrap(async(_req,res)=>{
    const requests=await q(`SELECT r.id,r.pmdc,r.submitted_at AS "submittedAt",u.full_name AS name,
      d.doctor_code AS code,d.specialization,d.qualifications FROM doctor_feature_requests r
      JOIN doctors d ON d.user_id=r.doctor_id JOIN users u ON u.id=d.user_id
      WHERE r.status='pending' AND u.is_active AND d.verified AND NOT d.rejected ORDER BY r.id LIMIT 100`);
    res.set('Cache-Control','private, no-store').json({requests});
  }));

  admin.post('/featured/:id',requireRole('founder'),wrap(async(req,res)=>{
    const requestId=validate(z.coerce.number().int().positive(),req.params.id);
    const decision=validate(z.discriminatedUnion('approve',[
      z.object({approve:z.literal(true),checked:z.literal(true)}).strict(),
      z.object({approve:z.literal(false),reason:z.string().trim().min(3).max(300)}).strict()
    ]),req.body);
    const actor=req.user!.id;
    try {
      await tx(async c=>{
        const {rows:[d]}=await c.query(`SELECT d.user_id FROM doctors d JOIN users u ON u.id=d.user_id
          JOIN doctor_feature_requests r ON r.doctor_id=d.user_id WHERE r.id=$1 AND r.status='pending'
          AND d.verified AND NOT d.rejected AND u.is_active AND NOT d.featured FOR UPDATE OF d`,[requestId]);
        if(!d) throw new HttpError(409,'Request no longer available.');
        const status=decision.approve?'approved':'rejected';
        const result=await c.query(`UPDATE doctor_feature_requests SET status=$2,reviewed_by=$3,reviewed_at=now(),reason=$4
          WHERE id=$1 AND status='pending'`,[requestId,status,actor,decision.approve?null:decision.reason]);
        if(!result.rowCount) throw new HttpError(409,'Already reviewed.');
        if(decision.approve) await c.query('UPDATE doctors SET featured=true WHERE user_id=$1',[d.user_id]);
        await log(c,actor,status,requestId);
      });
    } catch(e:any) {
      if(e.constraint==='feature_approved_number') throw new HttpError(409,'Registration already linked to a featured profile.');
      throw e;
    }
    res.json({ok:true});
  }));
}
