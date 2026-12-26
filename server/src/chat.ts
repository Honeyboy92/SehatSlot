import {pushChat} from './chatPush';
import {Router} from 'express';
import {z} from 'zod';
import {tx} from './db';
import {validate,requireRole} from './middleware';
import {HttpError,wrap} from './util';
import type {PoolClient} from 'pg';

export async function requireLink(c:PoolClient, patient:number, doctor:number) {
  const r=await c.query(`SELECT a.id FROM appointments a JOIN users u ON u.id=a.doctor_id
    JOIN doctors d ON d.user_id=u.id JOIN users p ON p.id=a.patient_id
    WHERE a.patient_id=$1 AND a.doctor_id=$2 AND a.status='confirmed' AND u.is_active AND p.is_active AND d.verified
    ORDER BY a.id LIMIT 1 FOR SHARE`,[patient,doctor]);
  if(!r.rowCount) throw new HttpError(403,'A confirmed appointment is required');
}
export function chatRoutes(router:Router, role:'patient'|'doctor') {
  const patient=role==='patient';
  const path='/chats/:peer';
  const ids=(me:number,other:unknown)=>{
    const peer=validate(z.coerce.number().int().positive(),other);
    return patient?[me,peer] as const:[peer,me] as const;
  };
  router.get(path,requireRole(role),wrap(async(req,res)=>{
    const pair=ids(req.user!.id,req.params.peer);
    const result=await tx(async c=>{
      await requireLink(c,...pair);
      const peer=patient?await c.query('SELECT full_name AS "fullName",doctor_code AS "doctorCode" FROM users JOIN doctors ON id=user_id WHERE id=$1',[pair[1]]):
        await c.query('SELECT full_name AS "fullName",patient_code AS "patientCode" FROM users JOIN patients ON id=user_id WHERE id=$1',[pair[0]]);
      const r=await c.query(`SELECT id,sender_role AS "senderRole",body,created_at AS "createdAt",delivered_at AS "deliveredAt",
        CASE WHEN sender_role='doctor' THEN read_by_patient ELSE read_by_doctor END AS "read"
        FROM chat_messages WHERE patient_id=$1 AND doctor_id=$2 ORDER BY created_at,id`,[...pair]);
      if(r.rowCount) await c.query(`UPDATE chat_messages SET read_by_${role}=true,delivered_at=coalesce(delivered_at,now())
        WHERE patient_id=$1 AND doctor_id=$2 AND sender_role<>$3 AND NOT read_by_${role} AND id=ANY($4::int[])`,
        [...pair,role,r.rows.map(m=>m.id)]);
      return {messages:r.rows,[patient?'doctor':'patient']:peer.rows[0]};
    });
    res.set('Cache-Control','no-store').json(result);
  }));
  router.post(path+'/messages',requireRole(role),wrap(async(req,res)=>{
    const pair=ids(req.user!.id,req.params.peer);
    const d=validate(z.object({body:z.string().trim().min(1).max(3000),requestId:z.string().uuid().optional()}),req.body);
    const row=await tx(async c=>{
      await requireLink(c,...pair);
      const r=await c.query(`INSERT INTO chat_messages(patient_id,doctor_id,sender_role,body,request_id)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT (patient_id,doctor_id,sender_role,request_id) WHERE request_id IS NOT NULL
        DO NOTHING RETURNING id,created_at AS "createdAt"`,
        [...pair,role,d.body,d.requestId??null]);
      if(r.rowCount) return {created:true,message:r.rows[0]};
      const existing=await c.query(`SELECT id,created_at AS "createdAt" FROM chat_messages
        WHERE patient_id=$1 AND doctor_id=$2 AND sender_role=$3 AND body=$4 AND request_id=$5`,[...pair,role,d.body,d.requestId]);
      if(!existing.rowCount) throw new HttpError(409,'Message request already used');
      return {created:false,message:existing.rows[0]};
    });
    if(row.created) await pushChat(row.message.id,patient?pair[1]:pair[0]).catch(()=>console.warn('Chat push unavailable'));
    res.status(201).json(row.message);
  }));
}
