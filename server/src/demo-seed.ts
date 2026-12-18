/**
 * OPTIONAL demo data for local development only:  npm run demo-seed
 * Never runs automatically. Creates a few Karachi hospitals, clearly-labelled DEMO doctors
 * (password: DemoDoctor123) and placeholder payment accounts so the site is not empty.
 * Replace the payment accounts with real ones in Founder > Payment methods before going live.
 */
import bcrypt from 'bcryptjs';
import { migrate } from './migrate';
import { pool, q, q1 } from './db';
import { env } from './env';

async function main() {
  if (env.isProd) throw new Error('demo-seed refuses to run in production');
  await migrate();
  const founder = await q1<any>(`SELECT id FROM users WHERE role='founder' LIMIT 1`);

  const hospitals: [string, 'government' | 'private', string, string][] = [
    ['Aga Khan University Hospital', 'private', 'Stadium Road', 'Private teaching hospital.'],
    ['Civil Hospital Karachi', 'government', 'Saddar', 'Government general hospital.'],
    ['Jinnah Postgraduate Medical Centre', 'government', 'Rafiqui Shaheed Road', 'Government tertiary-care hospital.'],
    ['South City Hospital', 'private', 'Clifton', 'Private multi-specialty hospital.'],
  ];
  const hid: number[] = [];
  for (const [name, type, location, details] of hospitals) {
    const ex = await q1<any>('SELECT id FROM hospitals WHERE name=$1', [name]);
    hid.push(ex?.id ?? (await q(`INSERT INTO hospitals (name,type,location,details,approved,created_by) VALUES ($1,$2,$3,$4,TRUE,$5) RETURNING id`, [name, type, location, details, founder?.id]))[0].id);
  }

  const pm = await q1('SELECT 1 FROM payment_methods LIMIT 1');
  if (!pm) {
    for (const [name, kind] of [['JazzCash', 'jazzcash'], ['EasyPaisa', 'easypaisa'], ['NayaPay', 'nayapay'], ['Bank transfer', 'bank']] as const) {
      await q(`INSERT INTO payment_methods (name,kind,account_title,account_number,instructions) VALUES ($1,$2,'DEMO - replace me','0000-0000000','Demo account. Replace in Founder > Payment methods.')`, [name, kind]);
    }
  }

  const docs = [
    ['Demo Cardiologist', 'Cardiologist', 'MBBS, FCPS (Cardiology)', 18, true, 3000, [0, 3]],
    ['Demo Physician', 'General Physician', 'MBBS, FCPS (Medicine)', 9, false, 1500, [1, 2]],
    ['Demo Orthopedic Surgeon', 'Orthopedic Surgeon', 'MBBS, FRCS', 22, true, 3500, [2, 3]],
    ['Demo Pediatrician', 'Pediatrician', 'MBBS, DCH', 12, false, 2000, [0, 1]],
  ] as const;
  const hash = await bcrypt.hash('DemoDoctor123', 10);
  let n = 0;
  for (const [name, spec, qual, exp, surgeon, fee, hosp] of docs) {
    n++;
    const email = `demo.doctor${n}@sehatslot.local`;
    if (await q1('SELECT 1 FROM users WHERE email=$1', [email])) continue;
    const u = (await q(`INSERT INTO users (role,full_name,email,password_hash) VALUES ('doctor',$1,$2,$3) RETURNING id`, [name, email, hash]))[0];
    await q(
      `INSERT INTO doctors (user_id,doctor_code,specialization,qualifications,experience_years,is_surgeon,consultation_fee,verified,featured,bio,affiliation_text)
       VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,$8,'Demo profile for local testing.',$9)`,
      [u.id, `SP-D-9000${n}0`, spec, qual, exp, surgeon, fee, n <= 2, hospitals[hosp[0]][0]]
    );
    for (const hi of hosp) {
      await q('INSERT INTO doctor_hospitals (doctor_id,hospital_id) VALUES ($1,$2)', [u.id, hid[hi]]);
      for (const day of [1, 2, 3, 4, 6]) {
        await q(`INSERT INTO schedules (doctor_id,hospital_id,day_of_week,start_time,end_time,slot_minutes,max_tokens) VALUES ($1,$2,$3,$4,$5,15,16)`, [u.id, hid[hi], day, hi % 2 ? '14:00' : '09:00', hi % 2 ? '18:00' : '13:00']);
      }
    }
  }
  console.log('Demo data ready. Demo doctors log in with demo.doctor1@sehatslot.local ... / DemoDoctor123');
}

main().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
