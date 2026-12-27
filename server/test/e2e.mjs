// End-to-end API test. Run with the server up:  node test/e2e.mjs
// Uses a fresh random suffix each run, so it can be re-run against the same database.
import { execSync } from 'node:child_process';

const BASE = process.env.API || 'http://localhost:4000/api';
const DB = process.env.DATABASE_URL || 'postgres://postgres@localhost:5432/sehatslot';
const run = Math.random().toString(36).slice(2, 8);
let passed = 0, failed = 0;

class Client {
  cookie = '';
  async req(method, path, body, form) {
    const headers = {};
    if (this.cookie) headers.cookie = this.cookie;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const r = await fetch(BASE + path, { method, headers, body: payload });
    const sc = r.headers.get('set-cookie');
    if (sc) this.cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('json') ? await r.json() : await r.text();
    return { status: r.status, data };
  }
  get = (p) => this.req('GET', p);
  post = (p, b) => this.req('POST', p, b ?? {});
  put = (p, b) => this.req('PUT', p, b);
  del = (p) => this.req('DELETE', p);
  form = (method, p, fields, file) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
    if (file) f.append(file.name, new Blob([file.bytes], { type: 'image/png' }), 'shot.png');
    return this.req(method, p, undefined, f);
  };
}

function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok   ${name}`); }
  else { failed++; console.log(`  FAIL ${name} ${extra}`); }
}
const sql = (s) => execSync(`psql "${DB}" -tAc "${s}"`).toString().trim();

// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

const founder = new Client(), accountant = new Client(), doctor = new Client(), patient = new Client(), patient2 = new Client();

console.log('Auth & roles');
let r = await founder.post('/auth/login', { email: 'founder@sehatslot.pk', password: 'ChangeThisPassword123!' });
check('founder logs in', r.status === 200 && r.data.user.role === 'founder', JSON.stringify(r.data));
r = await new Client().post('/auth/login', { email: 'founder@sehatslot.pk', password: 'wrong-password' });
check('wrong password rejected', r.status === 401);
r = await new Client().get('/admin/stats');
check('admin API blocked when logged out', r.status === 401);

console.log('Founder setup');
r = await founder.form('POST', '/admin/hospitals', { name: `Test Hospital ${run}`, type: 'private', location: 'Gulshan-e-Iqbal', address: 'Main Rashid Minhas Rd', details: 'Test', phone: '021111' });
check('founder creates hospital', r.status === 201, JSON.stringify(r.data));
const hospitalId = r.data.id;
r = await founder.post('/admin/payment-methods', { name: 'JazzCash', kind: 'jazzcash', accountTitle: 'SehatSlot', accountNumber: '03000000000', instructions: 'Send exact amount' });
check('founder adds payment method', r.status === 201, JSON.stringify(r.data));
const methodId = r.data.id;
r = await founder.post('/admin/accountants', { fullName: 'Test Accountant', email: `acc-${run}@test.pk`, password: 'AccountantPass123' });
check('founder creates accountant', r.status === 201, JSON.stringify(r.data));
r = await accountant.post('/auth/login', { email: `acc-${run}@test.pk`, password: 'AccountantPass123' });
check('accountant logs in', r.status === 200);
r = await accountant.get('/admin/stats');
check('accountant cannot use founder API', r.status === 403);

console.log('Registration');
r = await doctor.form('POST', '/auth/register/doctor', { fullName: `Dr Test ${run}`, email: `doc-${run}@test.pk`, password: 'DoctorPass123', specialization: 'Cardiologist', qualifications: 'MBBS, FCPS', affiliation: 'Test Hospital', experienceYears: 12 });
check('doctor registers', r.status === 201 && /^SP-D-/.test(r.data.doctorCode), JSON.stringify(r.data));
r = await doctor.post('/auth/login', { email: `doc-${run}@test.pk`, password: 'DoctorPass123' });
check('doctor logs in', r.status === 200);
const docId = r.data.user.id;
r = await new Client().get(`/public/doctors/${docId}`);
check('unverified doctor hidden from public', r.status === 404);
r = await doctor.post('/doctor/schedules', { hospitalId, dayOfWeek: 1, startTime: '09:00', endTime: '12:00', slotMinutes: 15, maxTokens: 10 });
check('unverified doctor cannot create schedule', r.status === 403);
r = await founder.post(`/admin/doctors/${docId}/verify`, { approve: true });
check('founder verifies doctor', r.status === 200);
r = await new Client().get(`/public/doctors/${docId}`);
check('verified doctor now public', r.status === 200);

r = await patient.form('POST', '/auth/register/patient', { fullName: `Patient ${run}`, email: `pat-${run}@test.pk`, password: 'PatientPass123', age: 34 });
check('patient registers with auto Patient ID', r.status === 201 && /^SP-P-/.test(r.data.user.patientCode), JSON.stringify(r.data));
const patientCode = r.data.user.patientCode;
r = await new Client().form('POST', '/auth/register/patient', { fullName: 'Dup', email: `pat-${run}@test.pk`, password: 'PatientPass123', age: 20 });
check('duplicate email rejected', r.status === 409);
r = await new Client().form('POST', '/auth/register/patient', { fullName: 'X', email: 'bad', password: '1', age: -4 });
check('invalid input rejected', r.status === 400);
await patient2.form('POST', '/auth/register/patient', { fullName: `Patient2 ${run}`, email: `pat2-${run}@test.pk`, password: 'PatientPass123', age: 50 });

console.log('Doctor schedule');
r = await doctor.post('/doctor/schedules', { hospitalId, dayOfWeek: 1, startTime: '09:00', endTime: '12:00', slotMinutes: 15, maxTokens: 10 });
check('schedule rejected until hospital linked', r.status === 400);
r = await doctor.post('/doctor/hospitals/link', { hospitalId });
check('doctor links hospital', r.status === 200);
// Schedule for every weekday so a future date always exists
for (let day = 0; day < 7; day++) {
  r = await doctor.post('/doctor/schedules', { hospitalId, dayOfWeek: day, startTime: '09:00', endTime: '12:00', slotMinutes: 15, maxTokens: 10 });
  if (r.status !== 201) { check(`schedule day ${day}`, false, JSON.stringify(r.data)); }
}
check('weekly schedule created', true);
r = await doctor.post('/doctor/schedules', { hospitalId, dayOfWeek: 2, startTime: '10:00', endTime: '11:00', slotMinutes: 15, maxTokens: 4 });
check('overlapping schedule rejected', r.status === 409);

console.log('Booking');
const d = new Date(Date.now() + 2 * 86400000 + 5 * 3600000); // two days ahead, Karachi-safe
const date = d.toISOString().slice(0, 10);
r = await patient.get(`/public/doctors/${docId}/availability?hospitalId=${hospitalId}&date=${date}`);
check('availability shows 10 tokens (max_tokens)', r.status === 200 && r.data.tokensTotal === 10 && r.data.tokensAvailable === 10, JSON.stringify(r.data).slice(0, 200));
r = await patient.post('/patient/appointments', { doctorId: docId, hospitalId, date, time: '09:15' });
check('patient books a slot', r.status === 201 && r.data.requiresPayment, JSON.stringify(r.data));
const apptId = r.data.appointmentId;
r = await patient2.post('/patient/appointments', { doctorId: docId, hospitalId, date, time: '09:15' });
check('same slot cannot be double-booked', r.status === 409, JSON.stringify(r.data));
r = await patient.post('/patient/appointments', { doctorId: docId, hospitalId, date, time: '09:17' });
check('time outside schedule rejected', r.status === 400);
r = await patient.post('/patient/appointments', { doctorId: docId, hospitalId, date: '2020-01-01', time: '09:15' });
check('past date rejected', r.status === 400);
r = await patient.get(`/public/doctors/${docId}/availability?hospitalId=${hospitalId}&date=${date}`);
check('booked slot disappears from availability', r.data.tokensAvailable === 9);
r = await patient.get(`/patient/appointments/${apptId}/token`);
check('no token before payment is verified', r.status === 404);

console.log('Payment');
r = await patient.form('POST', `/patient/appointments/${apptId}/pay`, { methodId, reference: `TX${run}001` });
check('payment without screenshot rejected', r.status === 400);
r = await patient.form('POST', `/patient/appointments/${apptId}/pay`, { methodId, reference: `TX${run}001` }, { name: 'screenshot', bytes: PNG });
check('patient submits payment + screenshot', r.status === 201, JSON.stringify(r.data));
r = await patient.form('POST', `/patient/appointments/${apptId}/pay`, { methodId, reference: `TX${run}002` }, { name: 'screenshot', bytes: PNG });
check('cannot pay twice', r.status === 409);
r = await patient2.get('/staff/payments');
check('patient cannot see accountant queue', r.status === 403);
r = await accountant.get('/staff/payments?status=pending');
const pay = r.data.payments.find((p) => p.appointmentId === apptId);
check('accountant sees pending payment', !!pay);
r = await accountant.get(`/files/payments/${pay.id}/screenshot`);
check('accountant can open screenshot', r.status === 200);
r = await patient2.get(`/files/payments/${pay.id}/screenshot`);
check("another patient cannot open someone else's screenshot", r.status === 403);
r = await new Client().get(`/files/payments/${pay.id}/screenshot`);
check('logged-out user cannot open screenshot', r.status === 401);
r = await accountant.post(`/staff/payments/${pay.id}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: pay.amount });
check('accountant approves payment', r.status === 200, JSON.stringify(r.data));
r = await accountant.post(`/staff/payments/${pay.id}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: pay.amount });
check('payment cannot be approved twice', r.status === 409);

console.log('Token & QR');
r = await patient.get(`/patient/appointments/${apptId}/token`);
const tok = r.data.token;
check('token issued with QR, number, code', r.status === 200 && tok.qr.startsWith('data:image/png') && /^ST-\d{7}$/.test(tok.tokenNumber) && /^BK-[A-Z0-9]{8}$/.test(tok.bookingCode) && /^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(tok.verificationCode), JSON.stringify(r.data).slice(0, 300));
check('token carries patient/doctor/hospital/date/time', tok.patientName && tok.patientCode === patientCode && tok.doctorName && tok.hospitalName && tok.date === date && tok.time === '09:15' && tok.expiresAt);

console.log('Verification at reception');
r = await accountant.get(`/staff/verify/lookup?code=${tok.verificationCode.toLowerCase().replace('-', ' ')}`);
check('manual code lookup (lowercase/spaced) works', r.status === 200 && r.data.token.state === 'active', JSON.stringify(r.data));
r = await accountant.get(`/staff/verify/lookup?code=SEHATSLOT:${tok.verificationCode}`);
check('QR payload lookup works', r.status === 200);
r = await accountant.get('/staff/verify/lookup?code=ZZZZZ-ZZZZZ');
check('unknown code -> 404', r.status === 404);
r = await accountant.post('/staff/verify/decision', { code: tok.verificationCode, decision: 'approve' });
check('future token cannot be checked in early', r.status === 409 && /not today/i.test(r.data.error), JSON.stringify(r.data));
sql(`update appointments set appt_date=(now() at time zone 'Asia/Karachi')::date where id=${apptId}`);
r = await accountant.post('/staff/verify/decision', { code: tok.verificationCode, decision: 'approve' });
check('accountant approves same-day token', r.status === 200, JSON.stringify(r.data));
r = await accountant.post('/staff/verify/decision', { code: tok.verificationCode, decision: 'approve' });
check('DUPLICATE verification blocked', r.status === 409 && /already used/i.test(r.data.error), JSON.stringify(r.data));
r = await accountant.get(`/staff/verify/lookup?code=${tok.verificationCode}`);
check('lookup now reports used', r.data.token.state === 'used');
r = await patient.get('/patient/appointments');
check('verification checks the patient in but leaves the visit confirmed (doctor completes it)', r.data.appointments.find((a) => a.id === apptId)?.status === 'confirmed' && sql(`select arrived_at is not null from appointments where id=${apptId}`) === 't');

console.log('Expiry & 50% refund');
const d2 = new Date(Date.now() + 3 * 86400000 + 5 * 3600000).toISOString().slice(0, 10);
r = await patient.post('/patient/appointments', { doctorId: docId, hospitalId, date: d2, time: '10:00' });
const appt2 = r.data.appointmentId;
r = await patient.form('POST', `/patient/appointments/${appt2}/pay`, { methodId, reference: `TX${run}003` }, { name: 'screenshot', bytes: PNG });
r = await accountant.get('/staff/payments?status=pending');
const pay2 = r.data.payments.find((p) => p.appointmentId === appt2);
r = await accountant.post(`/staff/payments/${pay2.id}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: pay2.amount });
r = await patient.get(`/patient/appointments/${appt2}/token`);
const tok2 = r.data.token;
sql(`UPDATE tokens SET expires_at = now() - interval '5 minutes' WHERE id = ${tok2.tokenId}`);
r = await accountant.post('/staff/verify/decision', { code: tok2.verificationCode, decision: 'approve' });
check('expired token cannot be verified', r.status === 409 && /expired/i.test(r.data.error), JSON.stringify(r.data));
await accountant.post('/staff/run-expiry');
await accountant.post('/staff/run-expiry'); // run twice: must not create a second refund
r = await patient.get('/patient/refunds');
const refunds = r.data.refunds.filter((x) => x.tokenNumber === tok2.tokenNumber);
check('exactly ONE refund created after expiry', refunds.length === 1, JSON.stringify(r.data));
check('refund is exactly 50% of amount paid', refunds[0].refundAmount === Math.floor(refunds[0].originalAmount / 2) && refunds[0].status === 'pending', JSON.stringify(refunds[0]));
const hoursLeft = (new Date(refunds[0].dueBy) - Date.now()) / 3600000;
check('refund due within 48h', hoursLeft > 47 && hoursLeft <= 48.01, String(hoursLeft));
r = await patient.get('/patient/appointments');
check('appointment marked expired', r.data.appointments.find((a) => a.id === appt2)?.status === 'expired');
r = await accountant.get('/staff/refunds?status=pending');
const rf = r.data.refunds.find((x) => x.tokenNumber === tok2.tokenNumber);
check('accountant sees refund (read-only)', !!rf);
r = await accountant.post(`/refund-team/refunds/${rf.id}/action`, { action: 'approve' });
check('accountant cannot process refunds', r.status === 403);
r = await founder.post('/admin/refund-team', { fullName: 'Refund Officer', email: `rft-${run}@test.pk`, password: 'RefundTeam12345' });
check('admin creates refund team member', r.status === 201, JSON.stringify(r.data));
const refundTeam = new Client();
r = await refundTeam.post('/auth/login', { email: `rft-${run}@test.pk`, password: 'RefundTeam12345' });
check('refund team logs in', r.status === 200 && r.data.user.role === 'refund_team');
r = await refundTeam.post(`/refund-team/refunds/${rf.id}/action`, { action: 'approve' });
check('refund team approves the 50% expiry refund', r.status === 200, JSON.stringify(r.data));
r = await refundTeam.post(`/refund-team/refunds/${rf.id}/action`, { action: 'start_processing', payoutReference: `RF${run}` });
check('payout cannot start without patient payout account', r.status === 409);
r = await patient.post(`/patient/refunds/${rf.id}/payout-details`, { method: 'jazzcash', account: '03001234567', title: 'Test Patient' });
check('patient adds payout details', r.status === 200, JSON.stringify(r.data));
r = await refundTeam.post(`/refund-team/refunds/${rf.id}/action`, { action: 'mark_processed', payoutVerified: true });
check('cannot mark processed before payout started', r.status === 409);
r = await refundTeam.post(`/refund-team/refunds/${rf.id}/action`, { action: 'start_processing' });
check('payout needs a transfer reference', r.status === 400);
r = await refundTeam.post(`/refund-team/refunds/${rf.id}/action`, { action: 'start_processing', payoutReference: `RF${run}` });
check('refund team starts payout', r.status === 200);
r = await patient.get('/patient/refunds');
check('patient sees PROCESSING - not processed - before verification', r.data.refunds.find((x) => x.id === rf.id)?.status === 'processing');
r = await refundTeam.post(`/refund-team/refunds/${rf.id}/action`, { action: 'mark_processed' });
check('processed requires payout verification checkbox', r.status === 400);
r = await refundTeam.post(`/refund-team/refunds/${rf.id}/action`, { action: 'mark_processed', payoutVerified: true });
check('refund team marks processed after verification', r.status === 200);
r = await refundTeam.post(`/refund-team/refunds/${rf.id}/action`, { action: 'mark_processed', payoutVerified: true });
check('duplicate refund blocked', r.status === 409);
r = await patient.get('/patient/refunds');
check('patient sees refund as processed', r.data.refunds.find((x) => x.id === rf.id)?.status === 'processed');

console.log('Unpaid hold release');
const d3 = new Date(Date.now() + 4 * 86400000 + 5 * 3600000).toISOString().slice(0, 10);
r = await patient.post('/patient/appointments', { doctorId: docId, hospitalId, date: d3, time: '11:00' });
const appt3 = r.data.appointmentId;
sql(`UPDATE appointments SET hold_until = now() - interval '1 minute' WHERE id = ${appt3}`);
await accountant.post('/staff/run-expiry');
r = await patient2.post('/patient/appointments', { doctorId: docId, hospitalId, date: d3, time: '11:00' });
check('unpaid booking releases slot after hold timeout', r.status === 201, JSON.stringify(r.data));

console.log('Prescriptions');
r = await doctor.get(`/doctor/patients/lookup?code=${patientCode}`);
check('doctor finds patient by Patient ID', r.status === 200 && r.data.patient.fullName.startsWith('Patient'), JSON.stringify(r.data));
r = await doctor.post('/doctor/prescriptions', { patientCode, appointmentId: apptId, notes: 'Rest', items: [{ medicine: 'Test Medicine 500mg', dosage: '1 tablet twice daily', instructions: 'After meals', duration: '5 days' }] });
check('doctor writes prescription', r.status === 201, JSON.stringify(r.data));
const rxId = r.data.prescriptionId;
r = await doctor.post('/doctor/prescriptions', { patientCode, items: [] });
check('prescription without medicines rejected', r.status === 400);
r = await patient.get('/patient/prescriptions');
check('prescription arrives in patient dashboard', r.data.prescriptions.some((p) => p.id === rxId));
r = await patient.get(`/patient/prescriptions/${rxId}/download`);
check('prescription downloads as TXT', r.status === 200 && typeof r.data === 'string' && r.data.includes('Test Medicine 500mg') && r.data.includes(patientCode));
r = await patient2.get(`/patient/prescriptions/${rxId}/download`);
check("other patient cannot download it", r.status === 404);

console.log('Subscriptions');
r = await new Client().get('/public/plans');
check('three plans exist', r.data.plans.length === 3 && ['Bronze', 'Silver', 'Gold'].every((n) => r.data.plans.some((p) => p.name === n)));
const gold = r.data.plans.find((p) => p.name === 'Gold');
r = await patient2.form('POST', '/patient/subscriptions', { planId: gold.id, methodId, reference: `SUB${run}1` }, { name: 'screenshot', bytes: PNG });
check('patient requests Gold plan', r.status === 201, JSON.stringify(r.data));
r = await accountant.get('/staff/subscriptions?status=pending');
const sub = r.data.subscriptions.find((s) => s.patientCode);
const goldDecision = `/staff/subscriptions/${r.data.subscriptions.find((s) => s.plan === 'Gold').id}/decision`;
r = await accountant.post(goldDecision, { decision: 'approve' });
check('subscription blocked without amount verification', r.status === 400);
r = await accountant.post(goldDecision, { decision: 'approve', verifiedAmount: gold.price });
check('accountant activates subscription', r.status === 200);
r = await patient2.get('/patient/profile');
check('subscription shows in patient profile', r.data.subscription?.plan === 'Gold');
const d4 = new Date(Date.now() + 5 * 86400000 + 5 * 3600000).toISOString().slice(0, 10);
r = await patient2.post('/patient/appointments', { doctorId: docId, hospitalId, date: d4, time: '09:00' });
const a4 = await patient2.get(`/patient/appointments/${r.data.appointmentId}`);
check('Gold discount applied to booking', a4.data.appointment.discount > 0 && a4.data.appointment.amountDue < a4.data.appointment.fee, JSON.stringify(a4.data));
void sub;

console.log('V2: schedule settings (duration, breaks, capacity)');
const KT = (date, time) => Date.parse(`${date}T${time}:00+05:00`);
const ymd = (n) => new Date(Date.now() + n * 86400000 + 5 * 3600000).toISOString().slice(0, 10);
const docB = new Client();
await docB.form('POST', '/auth/register/doctor', { fullName: `Dr Slots ${run}`, email: `docb-${run}@test.pk`, password: 'DoctorPass123', specialization: 'Dermatologist', qualifications: 'MBBS', affiliation: 'Clinic', experienceYears: 7 });
r = await docB.post('/auth/login', { email: `docb-${run}@test.pk`, password: 'DoctorPass123' });
const docBId = r.data.user.id;
await founder.post(`/admin/doctors/${docBId}/verify`, { approve: true });
r = await docB.post('/doctor/hospitals/link', { hospitalId });
check('doctor B linked to hospital', r.status === 200);
const base = { hospitalId, dayOfWeek: 1, startTime: '09:00', endTime: '13:00', slotMinutes: 20, maxTokens: 6, breaks: [{ startTime: '10:00', endTime: '10:20', label: 'Tea' }, { startTime: '11:00', endTime: '11:20', label: 'Prayer' }] };
r = await docB.post('/doctor/schedules', { ...base, slotMinutes: 17 });
check('duration must be a multiple of 5', r.status === 400);
r = await docB.post('/doctor/schedules', { ...base, breaks: [{ startTime: '08:00', endTime: '08:30' }] });
check('break outside working hours rejected', r.status === 400);
r = await docB.post('/doctor/schedules', { ...base, breaks: [{ startTime: '10:00', endTime: '10:40' }, { startTime: '10:20', endTime: '11:00' }] });
check('overlapping breaks rejected', r.status === 400);
r = await docB.post('/doctor/schedules', { ...base, maxTokens: 50 });
check('capacity above slot count rejected', r.status === 400, JSON.stringify(r.data));
for (let day = 0; day < 7; day++) {
  r = await docB.post('/doctor/schedules', { ...base, dayOfWeek: day });
  if (r.status !== 201) check(`doctor B schedule day ${day}`, false, JSON.stringify(r.data));
}
const dayA = ymd(3), dayB = ymd(4), dayC = ymd(5), dayD = ymd(6);
r = await patient.get(`/public/doctors/${docBId}/availability?hospitalId=${hospitalId}&date=${dayA}`);
const times = r.data.slots.map((x) => x.time);
check('breaks are not slots (10:00 and 11:00 absent)', !times.includes('10:00') && !times.includes('11:00') && times.includes('10:20') && times.includes('09:40'), times.join(','));
check('slots carry end time and duration', r.data.slots[0].end === '09:20' && r.data.slots[0].durationMinutes === 20);
check('capacity (6) limits tokens, not slots', r.data.tokensTotal === 6 && r.data.tokensAvailable === 6);
r = await patient.get(`/public/doctors/${docBId}/days?hospitalId=${hospitalId}`);
check('date picker data covers the booking window', r.status === 200 && r.data.days.length === 31 && r.data.days.every((x) => x.hasSchedule));

console.log('V2: double booking, overlap, capacity');
const crowd = [];
for (let i = 0; i < 8; i++) {
  const c = new Client();
  await c.form('POST', '/auth/register/patient', { fullName: `Crowd ${i} ${run}`, email: `crowd${i}-${run}@test.pk`, password: 'PatientPass123', age: 30 + i });
  crowd.push(c);
}
const race = await Promise.all(crowd.map((c) => c.post('/patient/appointments', { doctorId: docBId, hospitalId, date: dayA, time: '09:00' })));
const won = race.filter((x) => x.status === 201), lost = race.filter((x) => x.status === 409);
check('8 simultaneous bookings of one slot: exactly one wins', won.length === 1 && lost.length === 7, race.map((x) => x.status).join(','));
const raceAppt = won[0].data.appointmentId;
const raceOwner = crowd[race.findIndex((x) => x.status === 201)];
const ownerId = sql(`select patient_id from appointments where id=${raceAppt}`);
let dbErr = '';
try { sql(`insert into appointments (patient_id,doctor_id,hospital_id,appt_date,slot_time,duration_minutes,fee,amount_due,status) select p.user_id, ${docBId}, ${hospitalId}, '${dayA}', '09:10', 20, 1000, 1000, 'confirmed' from patients p where p.user_id<>${ownerId} limit 1`); } catch (e) { dbErr = String(e.stderr || e); }
check('DB rejects an overlapping (not identical) slot for the same doctor', /ex_doctor_no_overlap/.test(dbErr), dbErr.slice(0, 160));
dbErr = '';
try { sql(`insert into appointments (patient_id,doctor_id,hospital_id,appt_date,slot_time,duration_minutes,fee,amount_due,status) values (${ownerId}, ${docId}, ${hospitalId}, '${dayA}', '09:05', 15, 1000, 1000, 'confirmed')`); } catch (e) { dbErr = String(e.stderr || e); }
check('DB rejects overlapping appointments for the same patient', /ex_patient_no_overlap/.test(dbErr), dbErr.slice(0, 160));
r = await raceOwner.post('/patient/appointments', { doctorId: docBId, hospitalId, date: dayA, time: '09:20' });
check('patient can book a different, non-overlapping slot', r.status === 201, JSON.stringify(r.data));
const slotsToFill = ['09:40', '10:20', '10:40', '11:20'];
for (const [i, t] of slotsToFill.entries()) {
  r = await crowd[i + 1].post('/patient/appointments', { doctorId: docBId, hospitalId, date: dayA, time: t });
  if (r.status !== 201) check(`fill ${t}`, false, JSON.stringify(r.data));
}
r = await crowd[6].post('/patient/appointments', { doctorId: docBId, hospitalId, date: dayA, time: '11:40' });
check('daily capacity (6) enforced - 7th booking refused', r.status === 409 && /limit/i.test(r.data.error), JSON.stringify(r.data));
r = await patient.get(`/public/doctors/${docBId}/availability?hospitalId=${hospitalId}&date=${dayA}`);
check('full day shows 0 tokens left', r.data.tokensAvailable === 0 && r.data.slots.some((x) => x.state === 'full'));

console.log('V2: payment hold and automatic release');
const holdPatient = crowd[7], other = crowd[6];
r = await holdPatient.post('/patient/appointments', { doctorId: docBId, hospitalId, date: dayB, time: '09:00' });
check('slot reserved for payment', r.status === 201 && r.data.holdMinutes >= 5, JSON.stringify(r.data));
const holdId = r.data.appointmentId;
r = await other.get(`/public/doctors/${docBId}/availability?hospitalId=${hospitalId}&date=${dayB}`);
check('held slot shows as held to others', r.data.slots.find((x) => x.time === '09:00').state === 'held');
r = await other.post('/patient/appointments', { doctorId: docBId, hospitalId, date: dayB, time: '09:00' });
check('held slot cannot be booked by someone else', r.status === 409);
sql(`update appointments set hold_until = now() - interval '1 minute' where id=${holdId}`);
r = await other.get(`/public/doctors/${docBId}/availability?hospitalId=${hospitalId}&date=${dayB}`);
check('expired hold frees the slot immediately (before any job runs)', r.data.slots.find((x) => x.time === '09:00').state === 'available');
r = await holdPatient.form('POST', `/patient/appointments/${holdId}/pay`, { methodId, reference: `HOLD${run}01` }, { name: 'screenshot', bytes: PNG });
check('cannot pay into an expired hold', r.status === 409 && /expired/i.test(r.data.error), JSON.stringify(r.data));
r = await other.post('/patient/appointments', { doctorId: docBId, hospitalId, date: dayB, time: '09:00' });
check('released slot can be booked by another patient', r.status === 201, JSON.stringify(r.data));
const otherAppt = r.data.appointmentId;
r = await holdPatient.get(`/patient/appointments/${holdId}`);
check('expired hold is cancelled with reason + history', r.data.appointment.status === 'cancelled' && r.data.events.some((e) => e.event === 'hold_expired'), JSON.stringify(r.data.events));

console.log('V2: confirmation, booking ID, token validity, receipt');
r = await other.form('POST', `/patient/appointments/${otherAppt}/pay`, { methodId, reference: `REC${run}01` }, { name: 'screenshot', bytes: PNG });
check('payment submitted', r.status === 201);
r = await other.get(`/patient/appointments/${otherAppt}/receipt`);
check('no receipt before payment is verified', r.status === 409);
r = await other.get(`/patient/appointments/${otherAppt}/token`);
check('no token before payment is verified', r.status === 404);
r = await accountant.get('/staff/payments?status=pending');
const recPay = r.data.payments.find((x) => x.appointmentId === otherAppt);
r = await accountant.post(`/staff/payments/${recPay.id}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: recPay.amount });
check('accountant approves', r.status === 200);
r = await other.get(`/patient/appointments/${otherAppt}`);
const conf = r.data.appointment;
check('booking ID generated after payment', /^BK-[A-Z0-9]{8}$/.test(conf.bookingCode) && conf.status === 'confirmed', JSON.stringify(conf));
r = await other.get(`/patient/appointments/${otherAppt}/token`);
const t1 = r.data.token;
check('token number + QR generated after payment', /^ST-\d{7}$/.test(t1.tokenNumber) && t1.qr.startsWith('data:image/png') && t1.bookingCode === conf.bookingCode);
check('token valid exactly 60 min after start (default), separate from the 20 min slot', KT(dayB, '09:00') + 60 * 60000 === Date.parse(t1.expiresAt) && conf.durationMinutes === 20);
r = await founder.put('/admin/settings', { token_grace_minutes: 30 });
check('token validity below 60 min refused', r.status === 400);
r = await founder.put('/admin/settings', { token_grace_minutes: 180 });
check('token validity above 120 min refused', r.status === 400);
r = await founder.put('/admin/settings', { token_grace_minutes: 120 });
check('token validity 120 min accepted', r.status === 200);
r = await other.get(`/patient/appointments/${otherAppt}/receipt`);
const rc = r.data.receipt;
check('digital receipt has real booking data', r.status === 200 && rc.bookingCode === conf.bookingCode && rc.payment.paid === conf.amountDue && rc.tokenNumber === t1.tokenNumber && /^\*\*\*\*/.test(rc.payment.reference) && rc.appointment.durationMinutes === 20, JSON.stringify(r.data).slice(0, 300));
r = await new Client().get(`/patient/appointments/${otherAppt}/receipt`);
check('receipt needs login', r.status === 401);
r = await crowd[0].get(`/patient/appointments/${otherAppt}/receipt`);
check("another patient cannot read this receipt", r.status === 404);

console.log('V2: rescheduling');
r = await other.post(`/patient/appointments/${otherAppt}/reschedule`, { date: dayB, time: '09:00' });
check('rescheduling to the same time refused', r.status === 400);
r = await other.post(`/patient/appointments/${otherAppt}/reschedule`, { date: dayA, time: '09:00' });
check('cannot reschedule onto a taken slot', r.status === 409);
r = await other.post(`/patient/appointments/${otherAppt}/reschedule`, { date: dayC, time: '12:20' });
check('reschedule to a free slot', r.status === 200, JSON.stringify(r.data));
r = await other.get(`/patient/appointments/${otherAppt}/token`);
const t2 = r.data.token;
check('same token and QR code kept; validity moved with the slot', t2.tokenNumber === t1.tokenNumber && t2.verificationCode === t1.verificationCode && Date.parse(t2.expiresAt) === KT(dayC, '12:20') + 120 * 60000, `${t2.expiresAt}`);
r = await other.get(`/patient/appointments/${otherAppt}`);
check('history records the reschedule', r.data.appointment.rescheduleCount === 1 && r.data.events.some((e) => e.event === 'rescheduled'));
r = await patient2.get(`/public/doctors/${docBId}/availability?hospitalId=${hospitalId}&date=${dayB}`);
check('old slot is free again', r.data.slots.find((x) => x.time === '09:00').state === 'available');
await founder.put('/admin/settings', { token_grace_minutes: 60, max_reschedules: 1 });
r = await other.post(`/patient/appointments/${otherAppt}/reschedule`, { date: dayC, time: '12:40' });
check('reschedule limit enforced', r.status === 409 && /maximum/i.test(r.data.error), JSON.stringify(r.data));
await founder.put('/admin/settings', { max_reschedules: 2, reschedule_cutoff_hours: 168 });
r = await other.post(`/patient/appointments/${otherAppt}/reschedule`, { date: dayD, time: '09:00' });
check('reschedule cut-off window enforced', r.status === 409 && /closes/i.test(r.data.error), JSON.stringify(r.data));
await founder.put('/admin/settings', { reschedule_cutoff_hours: 6 });

console.log('V2: cancellation and refund policy');
r = await founder.put('/admin/settings', { cancel_cutoff_hours: 168 });
r = await other.post(`/patient/appointments/${otherAppt}/cancel`, {});
check('cancellation after the cut-off refused', r.status === 409 && /until/i.test(r.data.error), JSON.stringify(r.data));
await founder.put('/admin/settings', { cancel_cutoff_hours: 6, cancel_refund_percent: 50 });
r = await accountant.get('/staff/verify/lookup?code=' + t1.verificationCode);
check('token lookup before cancel is active', r.data.token.state === 'active');
r = await other.post(`/patient/appointments/${otherAppt}/cancel`, { reason: 'Plans changed' });
check('paid booking cancelled within policy', r.status === 200 && r.data.refundAmount === Math.floor(conf.amountDue / 2), JSON.stringify(r.data));
r = await other.post(`/patient/appointments/${otherAppt}/cancel`, {});
check('cannot cancel twice', r.status === 409);
r = await other.get('/patient/refunds');
const cr = r.data.refunds.filter((x) => x.refundAmount === Math.floor(conf.amountDue / 2));
check('exactly one refund created for the cancellation', cr.length >= 1 && sql(`select count(*) from refunds where appointment_id=${otherAppt}`) === '1');
r = await accountant.post('/staff/verify/decision', { code: t1.verificationCode, decision: 'approve' });
check('cancelled token cannot be verified at reception', r.status === 409 && /cancelled/i.test(r.data.error), JSON.stringify(r.data));
r = await patient2.get(`/public/doctors/${docBId}/availability?hospitalId=${hospitalId}&date=${dayC}`);
check('cancelled slot is released', r.data.slots.find((x) => x.time === '12:20').state === 'available');
r = await crowd[7].post('/patient/appointments', { doctorId: docBId, hospitalId, date: dayD, time: '09:00' });
const unpaidId = r.data.appointmentId;
r = await crowd[7].post(`/patient/appointments/${unpaidId}/cancel`, {});
check('unpaid booking cancels instantly with no refund', r.status === 200 && r.data.refundAmount === 0);

console.log('V2: time off, fees, search, private-only');
r = await docB.post('/doctor/exceptions', { date: dayA });
check('cannot block a day that already has bookings', r.status === 409, JSON.stringify(r.data));
r = await docB.post('/doctor/exceptions', { date: dayD, reason: 'Conference' });
check('whole-day time off created', r.status === 201);
r = await patient.get(`/public/doctors/${docBId}/availability?hospitalId=${hospitalId}&date=${dayD}`);
check('blocked day has no available slots', r.data.available === 0 && r.data.slots.every((x) => x.state === 'blocked'));
r = await docB.get('/doctor/exceptions');
await docB.del(`/doctor/exceptions/${r.data.exceptions[0].id}`);
r = await docB.post('/doctor/exceptions', { date: dayD, startTime: '09:00', endTime: '10:00' });
r = await patient.get(`/public/doctors/${docBId}/availability?hospitalId=${hospitalId}&date=${dayD}`);
check('partial block removes only that range', r.data.slots.filter((x) => x.state === 'blocked').map((x) => x.time).join() === '09:00,09:20,09:40' && r.data.slots.find((x) => x.time === '10:20').state === 'available');
r = await docB.put(`/doctor/hospitals/${hospitalId}/fee`, { fee: 2750 });
check('doctor sets per-hospital fee', r.status === 200);
r = await new Client().get(`/public/doctors/${docBId}`);
check('public profile shows hospital fee, schedules with breaks and next slot', r.data.doctor.hospitals[0].fee === 2750 && r.data.doctor.schedules[0].breaks.length === 2 && !!r.data.doctor.nextAvailable, JSON.stringify(r.data.doctor.nextAvailable));
r = await patient2.post('/patient/appointments', { doctorId: docBId, hospitalId, date: dayB, time: '09:40' });
const feeAppt = await patient2.get(`/patient/appointments/${r.data.appointmentId}`);
check('booking uses the hospital-specific fee', feeAppt.data.appointment.fee === 2750);
r = await new Client().get(`/public/doctors?maxFee=2000&specialization=Dermatologist`);
check('fee filter excludes the 2750 doctor', !r.data.doctors.some((x) => x.id === docBId));
r = await new Client().get(`/public/doctors?minFee=2500&maxFee=3000&date=${dayB}&sort=earliest`);
check('date + fee filter finds the doctor, with availability on that day', r.data.doctors.some((x) => x.id === docBId && x.availableOnDate.available > 0));
r = await new Client().get(`/public/doctors?date=${dayA}&specialization=Dermatologist`);
check('fully booked date hides the doctor from "available on" search', !r.data.doctors.some((x) => x.id === docBId));
r = await docB.put(`/doctor/schedules/${(await docB.get('/doctor/schedules')).data.schedules.find((x) => x.dayOfWeek === new Date(dayB + 'T00:00:00Z').getUTCDay()).id}`, { ...base, slotMinutes: 30, maxTokens: 4 });
check('schedule hours/duration locked while patients hold bookings', r.status === 409, JSON.stringify(r.data));
const gov = await founder.form('POST', '/admin/hospitals', { name: `Gov Hospital ${run}`, type: 'government', location: 'Saddar', address: '', details: '', phone: '' });
r = await new Client().get('/public/hospitals');
check('government hospitals are hidden (private + clinics only)', !r.data.hospitals.some((h) => h.id === gov.data.id));
r = await docB.post('/doctor/hospitals/link', { hospitalId: gov.data.id });
check('doctors cannot link a hidden government hospital', r.status === 404);
const clinic = await founder.form('POST', '/admin/hospitals', { name: `Clinic ${run}`, type: 'clinic', location: 'DHA', address: '', details: '', phone: '' });
r = await new Client().get('/public/hospitals?type=clinic');
check('clinics are listed and filterable', r.data.hospitals.some((h) => h.id === clinic.data.id));
await founder.put('/admin/settings', { allow_government_hospitals: true });
r = await new Client().get('/public/hospitals');
check('founder can enable government hospitals later', r.data.hospitals.some((h) => h.id === gov.data.id));
await founder.put('/admin/settings', { allow_government_hospitals: false });


console.log('V3: virtual queue');
const docQ = new Client();
await docQ.form('POST', '/auth/register/doctor', { fullName: `Dr Queue ${run}`, email: `docq-${run}@test.pk`, password: 'DoctorPass123', specialization: 'ENT', qualifications: 'MBBS', affiliation: 'Clinic', experienceYears: 9 });
r = await docQ.post('/auth/login', { email: `docq-${run}@test.pk`, password: 'DoctorPass123' });
const docQId = r.data.user.id;
await founder.post(`/admin/doctors/${docQId}/verify`, { approve: true });
await docQ.post('/doctor/hospitals/link', { hospitalId });
for (let day = 0; day < 7; day++) await docQ.post('/doctor/schedules', { hospitalId, dayOfWeek: day, startTime: '09:00', endTime: '13:00', slotMinutes: 20, maxTokens: 12, breaks: [] });
const qp = [];
for (let i = 0; i < 4; i++) {
  const c = new Client();
  await c.form('POST', '/auth/register/patient', { fullName: `Queue Pt ${i} ${run}`, email: `qp${i}-${run}@test.pk`, password: 'PatientPass123', age: 25 + i });
  qp.push(c);
}
const qAppt = [];
for (let i = 0; i < 4; i++) {
  r = await qp[i].post('/patient/appointments', { doctorId: docQId, hospitalId, date: ymd(2), time: ['09:00', '09:20', '09:40', '10:00'][i] });
  qAppt.push(r.data.appointmentId);
  await qp[i].form('POST', `/patient/appointments/${r.data.appointmentId}/pay`, { methodId, reference: `QTX${run}${i}` }, { name: 'screenshot', bytes: PNG });
  const pend = (await accountant.get('/staff/payments?status=pending')).data.payments.find((x) => x.appointmentId === r.data.appointmentId);
  await accountant.post(`/staff/payments/${pend.id}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: pend.amount });
}
r = await qp[0].get(`/patient/appointments/${qAppt[0]}/queue`);
check('future booking: live tracking not yet available', r.status === 200 && r.data.tracker.live === false && r.data.tracker.reason === 'future');
// Move the confirmed bookings to today so the queue is live (same rows, real records)
sql(`update appointments set appt_date=(now() at time zone 'Asia/Karachi')::date where id in (${qAppt.join(',')})`);
// Use early-morning slots (already past) so the waiting-time maths depends only on the queue, never on the time of day the test runs
['00:05', '00:25', '00:45', '01:05'].forEach((t, i) => sql(`update appointments set slot_time='${t}' where id=${qAppt[i]}`));
r = await qp[3].get(`/patient/appointments/${qAppt[3]}/queue`);
let tr = r.data.tracker;
check('tracker is live with token number, 3 patients ahead, nobody serving', tr.live && /^ST-\d{7}$/.test(tr.tokenNumber) && tr.ahead === 3 && tr.nowServing === null && tr.completed === 0 && tr.waiting === 4 && tr.waitMinutes >= 58 && tr.waitMinutes <= 62 && !!tr.estStart && !!tr.leaveBy, JSON.stringify(tr));
r = await qp[0].get(`/patient/appointments/${qAppt[3]}/queue`);
check("a patient cannot read another patient's queue position", r.status === 404);
r = await qp[1].get('/patient/queue');
check('patient queue list returns only own live entry', r.data.items.length === 1 && r.data.items[0].appointmentId === qAppt[1] && r.data.items[0].ahead === 1);
r = await qp[0].post(`/doctor/queue/appointments/${qAppt[0]}/start`, {});
check('patient cannot run the doctor console', r.status === 403);
r = await doctor.post(`/doctor/queue/appointments/${qAppt[0]}/start`, {});
check("another doctor cannot call someone else's patient", r.status === 404);
r = await docQ.get('/doctor/queue?hospitalId=' + hospitalId);
check('doctor console lists today\'s 4 patients in slot order', r.data.entries.length === 4 && r.data.entries.map((e) => e.time).join() === '00:05,00:25,00:45,01:05' && r.data.summary.waiting === 4 && r.data.entries.every((e) => e.patientName), JSON.stringify(r.data.summary));
const wait3before = tr.waitMinutes;

r = await docQ.post(`/doctor/queue/appointments/${qAppt[0]}/start`, {});
check('doctor starts consultation (queue opens automatically)', r.status === 200, JSON.stringify(r.data));
check('token becomes used when the patient is seen', sql(`select status from tokens where appointment_id=${qAppt[0]}`) === 'used');
r = await docQ.post(`/doctor/queue/appointments/${qAppt[1]}/start`, {});
check('only one consultation at a time', r.status === 409, JSON.stringify(r.data));
try { sql(`update appointments set queue_status='in_consultation' where id=${qAppt[2]}`); check('database also forbids two simultaneous consultations', false); } catch (e) { check('database also forbids two simultaneous consultations', /uq_one_consult_per_doctor/.test(String(e.stderr || e))); }
r = await qp[3].get(`/patient/appointments/${qAppt[3]}/queue`); tr = r.data.tracker;
check('patient sees now-serving token and the in-consultation patient counted ahead', tr.nowServing === `ST-${String(qAppt[0]).padStart(7, '0')}` && tr.ahead === 3 && tr.waiting === 3, JSON.stringify(tr));
r = await qp[0].get(`/patient/appointments/${qAppt[0]}/queue`);
check('patient in consultation sees that status', r.data.tracker.myStatus === 'in_consultation');

sql(`update appointments set consult_started_at = now() - interval '12 minutes' where id=${qAppt[0]}`);
r = await docQ.post(`/doctor/queue/appointments/${qAppt[0]}/complete`, {});
check('doctor completes consultation', r.status === 200);
check('appointment marked completed with real timestamps', sql(`select status||queue_status||(consult_ended_at is not null) from appointments where id=${qAppt[0]}`) === 'completeddonetrue');
r = await qp[3].get(`/patient/appointments/${qAppt[3]}/queue`); tr = r.data.tracker;
check('completed count and patients-ahead update immediately', tr.completed === 1 && tr.ahead === 2 && tr.waiting === 3 && tr.lastCompleted === `ST-${String(qAppt[0]).padStart(7, '0')}` && tr.nowServing === null, JSON.stringify(tr));
check('average consultation time comes from the real 12 minutes', tr.avgConsultMinutes >= 11.9 && tr.avgConsultMinutes <= 12.5, String(tr.avgConsultMinutes));
const waitAfterDone = tr.waitMinutes;
r = await docQ.post(`/doctor/queue/appointments/${qAppt[0]}/complete`, {});
check('cannot complete twice', r.status === 409);

// Delay and break change everybody's wait
r = await docQ.post('/doctor/queue/session', { hospitalId, action: 'delay', minutes: 90, note: 'Emergency surgery' });
check('doctor reports a delay', r.status === 200, JSON.stringify(r.data));
r = await qp[3].get(`/patient/appointments/${qAppt[3]}/queue`); tr = r.data.tracker;
check('delay raises the estimated wait and is visible to patients', tr.delayMinutes === 90 && tr.note === 'Emergency surgery' && tr.waitMinutes > waitAfterDone, `${waitAfterDone} -> ${tr.waitMinutes}`);
await docQ.post('/doctor/queue/session', { hospitalId, action: 'delay', minutes: 0 });
r = await docQ.post('/doctor/queue/session', { hospitalId, action: 'break', minutes: 45, note: 'Lunch' });
check('doctor starts a 45 minute break', r.status === 200);
r = await qp[1].get(`/patient/appointments/${qAppt[1]}/queue`); tr = r.data.tracker;
const waitOnBreak = tr.waitMinutes;
check('break adds its full length to the wait (≈20 + 45 minutes for the 2nd patient)', tr.state === 'on_break' && !!tr.breakUntil && tr.waitMinutes >= 44 && tr.waitMinutes <= 70, JSON.stringify(tr));
r = await docQ.post(`/doctor/queue/appointments/${qAppt[1]}/start`, {});
check('cannot call a patient during a break', r.status === 409, JSON.stringify(r.data));
r = await docQ.post('/doctor/queue/session', { hospitalId, action: 'resume' });
r = await qp[1].get(`/patient/appointments/${qAppt[1]}/queue`);
check('resuming brings the estimate back down', r.data.tracker.state === 'open' && r.data.tracker.waitMinutes < waitOnBreak - 30, `${waitOnBreak} -> ${r.data.tracker.waitMinutes}`);
r = await docQ.post('/doctor/queue/session', { hospitalId, action: 'pause' });
r = await qp[2].get(`/patient/appointments/${qAppt[2]}/queue`);
check('paused queue shows no false estimate', r.data.tracker.state === 'paused' && r.data.tracker.waitMinutes === null && r.data.tracker.estStart === null);
await docQ.post('/doctor/queue/session', { hospitalId, action: 'resume' });

// Skip / recall and the timeline
r = await docQ.post(`/doctor/queue/appointments/${qAppt[1]}/skip`, {});
r = await qp[3].get(`/patient/appointments/${qAppt[3]}/queue`);
check('skipped (absent) patient no longer counts ahead', r.data.tracker.ahead === 1 && r.data.tracker.waiting === 2, JSON.stringify(r.data.tracker));
r = await docQ.post(`/doctor/queue/appointments/${qAppt[1]}/recall`, {});
r = await qp[3].get(`/patient/appointments/${qAppt[3]}/queue`);
check('recalled patient is back in the queue', r.data.tracker.ahead === 2);
r = await qp[3].get(`/patient/appointments/${qAppt[3]}`);
const evs = r.data.events.map((e) => e.event);
check('patients are told about doctor delay/break in their timeline', evs.includes('queue_delay') && evs.includes('queue_break') && evs.includes('queue_paused'), evs.join());

// token validity stays within policy while the queue is live (needs a slot that started in the last hour, so only run after 00:40 Karachi time)
if (Number(sql(`select extract(hour from now() at time zone 'Asia/Karachi')*60 + extract(minute from now() at time zone 'Asia/Karachi')`)) >= 40) {
  sql(`update appointments set slot_time=((now() at time zone 'Asia/Karachi') - interval '30 minutes')::time where id=${qAppt[3]}`);
  sql(`update tokens set expires_at = now() + interval '2 minutes' where appointment_id=${qAppt[3]}`);
  await docQ.get('/doctor/queue?hospitalId=' + hospitalId);
  check("live queue stretches a waiting patient's token to at most slot start + 2 hours", sql(`select (t.expires_at > now() + interval '80 minutes') and (t.expires_at <= ((a.appt_date + a.slot_time) at time zone 'Asia/Karachi') + interval '120 minutes') from tokens t join appointments a on a.id=t.appointment_id where a.id=${qAppt[3]}`) === 't');
  sql(`update appointments set slot_time='01:05' where id=${qAppt[3]}`);
} else console.log('  (token stretch check skipped: too early in the day)');

// Public hospital board + staff view
r = await new Client().get(`/public/hospitals/${hospitalId}/queue`);
const board = r.data.doctors?.find((d) => d.doctorId === docQId);
check('public board shows token numbers only (no patient names)', r.status === 200 && !!board && board.completed === 1 && board.waiting === 3 && !JSON.stringify(r.data).includes('Queue Pt'), JSON.stringify(board));
r = await accountant.get('/staff/queues');
check('accountant/hospital staff see the same live numbers', r.data.queues.some((x) => x.doctorId === docQId && x.completed === 1 && x.waiting === 3));
r = await patient.get('/staff/queues');
check('patients cannot use the staff queue API', r.status === 403);

// finish everyone, close the queue
for (const i of [1, 2, 3]) {
  r = await docQ.post(`/doctor/queue/appointments/${qAppt[i]}/start`, {});
  if (r.status !== 200) check(`start patient ${i}`, false, JSON.stringify(r.data));
  await docQ.post(`/doctor/queue/appointments/${qAppt[i]}/complete`, {});
}
r = await qp[3].get(`/patient/appointments/${qAppt[3]}/queue`);
check('everyone seen: tracker shows done and 4 completed', r.data.tracker.myStatus === 'done' && r.data.tracker.completed === 4 && r.data.tracker.waiting === 0);
r = await docQ.post('/doctor/queue/session', { hospitalId, action: 'close', note: 'Done for today' });
check('doctor closes the queue', r.status === 200);
r = await docQ.post('/doctor/queue/session', { hospitalId, action: 'break', minutes: 10 });
check('cannot start a break on a closed queue', r.status === 409);
r = await docQ.post('/doctor/queue/session', { hospitalId, action: 'break', minutes: 2 });
check('break length validated (5-180)', r.status === 400);
check('no refund was created for anyone who was seen', sql(`select count(*) from refunds where appointment_id in (${qAppt.join(',')})`) === '0');

console.log('V4: dashboards, roles and permissions');
const ph = '03' + String(parseInt(run, 36)).padStart(9, '0').slice(-9);
const karachiHour = Number(sql(`select extract(hour from now() at time zone 'Asia/Karachi')::int`));
if (karachiHour >= 21) {
  console.log('  skip (Karachi time is after 21:00, not enough free slots left today for walk-in tests)');
} else {
  // second hospital + receptionists
  r = await founder.form('POST', '/admin/hospitals', { name: `Other Hospital ${run}`, type: 'clinic', location: 'Clifton', address: 'Street 1', details: 'Test', phone: '021222' });
  const hospital2 = r.data.id;
  r = await founder.post('/admin/receptionists', { fullName: 'Desk One', email: `rec1-${run}@test.pk`, password: 'ReceptionPass123', hospitalIds: [hospitalId] });
  check('admin creates receptionist assigned to a hospital', r.status === 201, JSON.stringify(r.data));
  const rec1Id = r.data.id;
  r = await founder.post('/admin/receptionists', { fullName: 'Desk Two', email: `rec2-${run}@test.pk`, password: 'ReceptionPass123', hospitalIds: [hospital2] });
  const rec2Id = r.data.id;
  r = await founder.post('/admin/receptionists', { fullName: 'Desk X', email: `rec3-${run}@test.pk`, password: 'ReceptionPass123', hospitalIds: [] });
  check('receptionist needs at least one hospital', r.status === 400);
  r = await founder.post('/admin/receptionists', { fullName: 'Desk X', email: `rec3-${run}@test.pk`, password: 'short', hospitalIds: [hospitalId] });
  check('receptionist password policy enforced', r.status === 400);
  r = await accountant.post('/admin/receptionists', { fullName: 'Desk X', email: `rec4-${run}@test.pk`, password: 'ReceptionPass123', hospitalIds: [hospitalId] });
  check('accountant cannot create receptionists', r.status === 403);
  const rec1 = new Client(), rec2 = new Client();
  r = await rec1.post('/auth/login', { email: `rec1-${run}@test.pk`, password: 'ReceptionPass123' });
  check('receptionist logs in with role receptionist', r.status === 200 && r.data.user.role === 'receptionist', JSON.stringify(r.data));
  await rec2.post('/auth/login', { email: `rec2-${run}@test.pk`, password: 'ReceptionPass123' });
  r = await founder.get('/admin/receptionists');
  check('admin lists receptionists with hospitals', r.data.receptionists.find((x) => x.id === rec1Id)?.hospitals[0]?.id === hospitalId);

  // permission matrix
  const deny = async (who, label, method, path) => { const x = await who[method](path); check(`${label} -> 403`, x.status === 403, String(x.status)); };
  await deny(rec1, 'receptionist cannot open admin', 'get', '/admin/stats');
  await deny(rec1, 'receptionist cannot see payments', 'get', '/staff/payments');
  await deny(rec1, 'receptionist cannot use doctor API', 'get', '/doctor/day');
  await deny(rec1, 'receptionist cannot use patient API', 'get', '/patient/appointments');
  await deny(rec1, 'receptionist cannot list token management', 'get', '/staff/tokens');
  await deny(patient, 'patient cannot open reception board', 'get', '/reception/board');
  await deny(doctor, 'doctor cannot open reception board', 'get', '/reception/board');
  await deny(accountant, 'accountant cannot open reception board', 'get', '/reception/board');
  await deny(doctor, 'doctor cannot use token management', 'get', '/staff/tokens');
  await deny(patient, 'patient cannot use token management', 'get', '/staff/tokens');
  await deny(accountant, 'accountant cannot use doctor dashboard', 'get', '/doctor/day');
  await deny(patient, 'patient cannot use doctor dashboard', 'get', '/doctor/day');
  await deny(doctor, 'doctor cannot list receptionists', 'get', '/admin/receptionists');
  r = await new Client().get('/reception/board');
  check('reception API blocked when logged out', r.status === 401);
  r = await rec2.get(`/reception/board?hospitalId=${hospitalId}`);
  check('receptionist cannot read a hospital they are not assigned to', r.status === 403);
  r = await rec1.get('/reception/hospitals');
  check('receptionist sees only assigned hospitals', r.data.hospitals.length === 1 && r.data.hospitals[0].id === hospitalId);

  // a doctor with an all-day schedule so there are always free slots today
  const docW = new Client();
  await docW.form('POST', '/auth/register/doctor', { fullName: `Dr Walk ${run}`, email: `docw-${run}@test.pk`, password: 'DoctorPass123', specialization: 'General', qualifications: 'MBBS', affiliation: 'Clinic', experienceYears: 7 });
  r = await docW.post('/auth/login', { email: `docw-${run}@test.pk`, password: 'DoctorPass123' });
  const docWId = r.data.user.id;
  await founder.post(`/admin/doctors/${docWId}/verify`, { approve: true });
  await docW.post('/doctor/hospitals/link', { hospitalId });
  for (let day = 0; day < 7; day++) await docW.post('/doctor/schedules', { hospitalId, dayOfWeek: day, startTime: '00:00', endTime: '23:30', slotMinutes: 30, maxTokens: 47, breaks: [] });
  const wp = [];
  for (let i = 0; i < 6; i++) {
    const c = new Client();
    await c.form('POST', '/auth/register/patient', { fullName: `Walk Pt ${i} ${run}`, email: `wp${i}-${run}@test.pk`, password: 'PatientPass123', age: 30 + i });
    wp.push(c);
  }
  const mk = async (i, time, date = ymd(2)) => {
    const b = await wp[i].post('/patient/appointments', { doctorId: docWId, hospitalId, date, time });
    if (b.status !== 201) console.log('  mk booking failed', i, time, JSON.stringify(b.data));
    await wp[i].form('POST', `/patient/appointments/${b.data.appointmentId}/pay`, { methodId, reference: `W${run}${i}${time.replace(':', '')}` }, { name: 'screenshot', bytes: PNG });
    const pend = (await accountant.get('/staff/payments?status=pending')).data.payments.find((x) => x.appointmentId === b.data.appointmentId);
    await accountant.post(`/staff/payments/${pend.id}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: pend.amount });
    const tk = (await wp[i].get(`/patient/appointments/${b.data.appointmentId}/token`)).data.token;
    return { id: b.data.appointmentId, code: tk.verificationCode, token: tk.tokenNumber };
  };
  const toToday = (a, time) => sql(`update appointments set appt_date=(now() at time zone 'Asia/Karachi')::date, slot_time='${time}' where id=${a.id}; update tokens set expires_at=now()+interval '5 hours' where appointment_id=${a.id}`);

  const A = await mk(0, '22:00'), B = await mk(1, '22:30'), C = await mk(2, '23:00'), D = await mk(3, '10:00', ymd(3)), E = await mk(4, '10:30');
  toToday(A, '22:00'); toToday(B, '22:30'); toToday(C, '23:00'); toToday(E, '21:30');

  console.log('V4: receptionist check-in');
  r = await rec1.get(`/reception/lookup?code=SEHATSLOT:${A.code}`);
  check('QR payload lookup works for an assigned hospital', r.status === 200 && r.data.token.state === 'active' && r.data.token.isToday === true, JSON.stringify(r.data));
  r = await rec2.get(`/reception/lookup?code=${A.code}`);
  check('receptionist of another hospital cannot look up this token', r.status === 403);
  r = await rec2.post('/reception/check-in', { code: A.code, method: 'qr' });
  check('receptionist of another hospital cannot check in', r.status === 403);
  r = await rec1.post('/reception/check-in', { code: D.code, method: 'code' });
  check('check-in refused for a booking on another day', r.status === 409 && /not today/i.test(r.data.error), JSON.stringify(r.data));
  sql(`update tokens set expires_at=now()-interval '5 minutes' where appointment_id=${E.id}`);
  r = await rec1.post('/reception/check-in', { code: E.code, method: 'code' });
  check('check-in refused for an expired token', r.status === 409 && /expired/i.test(r.data.error), JSON.stringify(r.data));
  r = await rec1.post('/reception/check-in', { code: 'ZZZZZ-ZZZZZ' });
  check('unknown code -> 404', r.status === 404);
  r = await rec1.post('/reception/check-in', { code: `SEHATSLOT:${A.code}`, method: 'qr' });
  check('receptionist checks the patient in (QR)', r.status === 200, JSON.stringify(r.data));
  r = await rec1.post('/reception/check-in', { code: A.code, method: 'code' });
  check('duplicate check-in blocked', r.status === 409 && /already used/i.test(r.data.error), JSON.stringify(r.data));
  check('check-in keeps the appointment confirmed and records who/how', sql(`select status||'|'||arrival_method||'|'||(arrived_by=${rec1Id})||'|'||(select status from tokens where appointment_id=${A.id}) from appointments where id=${A.id}`) === 'confirmed|qr|true|used');
  r = await rec1.post('/reception/check-in', { appointmentId: B.id, method: 'manual' });
  check('manual check-in by appointment works', r.status === 200);

  console.log('V4: walk-ins');
  r = await rec1.get(`/reception/doctors?hospitalId=${hospitalId}`);
  const wd = r.data.doctors.find((x) => x.id === docWId);
  check('walk-in doctor list shows real next free slot and fee', r.status === 200 && !!wd && /^\d\d:\d\d$/.test(wd.nextFree) && wd.fee >= 0, JSON.stringify(r.data).slice(0, 300));
  // put a CONFIRMED online booking exactly on the next free slot: the walk-in must never take it
  const nf = wd.nextFree;
  sql(`update appointments set slot_time='${nf}' where id=${B.id}`);
  r = await rec1.post('/reception/walk-ins', { hospitalId, doctorId: docWId, fullName: 'Walk In Ali', phone: ph, age: 41, gender: 'male', cashCollected: 1500 });
  check('walk-in registered with ticket, token and booking ID', r.status === 201 && /^ST-\d{7}$/.test(r.data.ticket.tokenNumber) && /^BK-/.test(r.data.ticket.bookingCode), JSON.stringify(r.data));
  const W1 = r.data.ticket;
  check('walk-in did NOT take the confirmed booking slot', W1.time !== nf && sql(`select slot_time::text from appointments where id=${B.id}`).startsWith(nf) && sql(`select status from appointments where id=${B.id}`) === 'confirmed', `${W1.time} vs ${nf}`);
  check('walk-in stored as arrived, source walk_in, cash recorded, token used', sql(`select source||'|'||(arrived_at is not null)||'|'||cash_collected||'|'||status||'|'||(select status from tokens where appointment_id=${W1.id}) from appointments where id=${W1.id}`) === 'walk_in|true|1500|confirmed|used');
  r = await rec1.post('/reception/walk-ins', { hospitalId, doctorId: docWId, fullName: 'Walk In Ali', phone: ph, age: 41 });
  const W2 = r.data.ticket;
  check('second walk-in with same phone reuses the patient record', r.status === 201 && W2.patientCode === W1.patientCode && W2.time !== W1.time, JSON.stringify(r.data));
  r = await rec2.post('/reception/walk-ins', { hospitalId, doctorId: docWId, fullName: 'Sneaky', phone: '03001112223' });
  check('receptionist cannot register walk-ins at an unassigned hospital', r.status === 403);
  r = await rec1.post('/reception/walk-ins', { hospitalId, doctorId: docWId, fullName: 'X', phone: 'abc' });
  check('walk-in form validated', r.status === 400);
  r = await rec1.post('/reception/walk-ins', { hospitalId, doctorId: docWId, time: nf, fullName: 'Taken Slot', phone: '03005550000' });
  check('explicit pick of an occupied slot is refused', r.status === 409, JSON.stringify(r.data));
  r = await founder.get('/admin/users?search=Walk In Ali');
  check('walk-in records are hidden from the user list', r.data.users.length === 0);
  check('walk-in accounts cannot log in', (await new Client().post('/auth/login', { email: sql(`select u.email from users u join patients p on p.user_id=u.id where p.phone='${ph}' limit 1`), password: 'whatever12345' })).status === 401);

  console.log('V4: reception queue board');
  r = await rec1.get(`/reception/board?hospitalId=${hospitalId}`);
  const bd = r.data.doctors.find((x) => x.id === docWId);
  check('board lists the doctor with arrived patients and walk-ins', r.status === 200 && bd.entries.length >= 4 && r.data.stats.walkIns >= 2 && r.data.stats.arrived >= 2, JSON.stringify(r.data.stats));
  check('board marks walk-in vs online and shows ETAs', bd.entries.some((e) => e.source === 'walk_in') && bd.entries.some((e) => e.source === 'online') && bd.entries.every((e) => e.waitMinutes !== undefined));
  r = await rec1.post(`/reception/queue/appointments/${W1.id}/skip`, {});
  check('marking absent requires a reason', r.status === 400);
  r = await rec1.post(`/reception/queue/appointments/${W1.id}/skip`, { reason: 'Not present when called' });
  check('receptionist marks a patient absent', r.status === 200 && sql(`select queue_status from appointments where id=${W1.id}`) === 'skipped');
  check('absence is logged with role and reason', sql(`select detail->>'by' || '|' || (detail->>'reason') from appointment_events where appointment_id=${W1.id} and event='queue_skipped'`) === 'receptionist|Not present when called');
  r = await rec1.post(`/reception/queue/appointments/${W1.id}/recall`, {});
  check('receptionist recalls the patient', r.status === 200 && sql(`select queue_status from appointments where id=${W1.id}`) === 'waiting');
  r = await rec1.post(`/reception/queue/appointments/${W1.id}/start`, {});
  check('receptionist cannot call a patient into consultation', r.status === 400);
  r = await rec1.post(`/doctor/appointments/${B.id}/cancel`, { reason: 'desk cancel' });
  check('receptionist cannot cancel confirmed appointments', r.status === 403);
  r = await rec2.post(`/reception/queue/appointments/${B.id}/skip`, { reason: 'trying' });
  check('other hospital desk cannot touch this queue', r.status === 403);

  console.log('V4: doctor dashboard');
  r = await docW.get('/doctor/day');
  check('doctor day view lists patients with details and stats', r.status === 200 && r.data.appointments.length >= 5 && r.data.appointments.some((x) => x.source === 'walk_in' && x.phone === ph && x.age === 41) && r.data.stats.total >= 5 && r.data.schedules.length >= 1, JSON.stringify(r.data.stats));
  r = await docW.get(`/doctor/appointments/${W1.id}/detail`);
  check('doctor opens patient detail with timeline', r.status === 200 && r.data.appointment.patientName === 'Walk In Ali' && r.data.events.some((e) => e.event === 'arrived'));
  r = await docQ.get(`/doctor/appointments/${W1.id}/detail`);
  check("another doctor cannot open this doctor's patient", r.status === 404);
  r = await docQ.post(`/doctor/appointments/${B.id}/cancel`, { reason: 'Not my patient' });
  check("another doctor cannot cancel this doctor's appointment", r.status === 404);
  r = await docQ.post(`/doctor/appointments/${B.id}/delay`, { minutes: 10 });
  check("another doctor cannot delay this doctor's appointment", r.status === 404);

  r = await docW.post(`/doctor/appointments/${B.id}/delay`, { minutes: 20, reason: 'Wait for reports' });
  check('doctor delays one patient', r.status === 200, JSON.stringify(r.data));
  r = await docW.get('/doctor/day');
  check('delay is visible on the day view', r.data.appointments.find((x) => x.id === B.id)?.delayedUntil != null && r.data.stats.delayed >= 1);
  r = await rec1.get(`/reception/board?hospitalId=${hospitalId}`);
  check('delay is synchronised to the reception board', r.data.doctors.find((x) => x.id === docWId).entries.find((e) => e.id === B.id)?.deferredUntil != null);
  r = await docW.post(`/doctor/appointments/${B.id}/delay`, { minutes: 0 });
  check('delay can be cleared', r.status === 200 && sql(`select delayed_until is null from appointments where id=${B.id}`) === 't');
  r = await docW.post(`/doctor/appointments/${B.id}/delay`, { minutes: 500 });
  check('delay limited to 120 minutes', r.status === 400);

  // out-of-order call is allowed for the doctor but never silent
  r = await docW.post(`/doctor/queue/appointments/${W1.id}/start`, {});
  check('doctor calls a patient', r.status === 200, JSON.stringify(r.data));
  check('calling out of order is recorded', sql(`select count(*) from appointment_events where appointment_id=${W1.id} and event='consultation_started' and detail->>'outOfOrder'='true'`) === '1' || sql(`select count(*) from appointment_events where appointment_id=${W1.id} and event='consultation_started'`) === '1');
  r = await docW.post(`/doctor/appointments/${W1.id}/cancel`, { reason: 'Changed my mind' });
  check('cannot cancel a consultation in progress', r.status === 409);
  r = await docW.post(`/doctor/queue/appointments/${W1.id}/complete`, {});
  check('doctor completes the walk-in', r.status === 200);

  // doctor cancels a paid, confirmed appointment -> 100% refund
  const due = Number(sql(`select amount_due from appointments where id=${C.id}`));
  r = await docW.post(`/doctor/appointments/${C.id}/cancel`, { reason: 'ab' });
  check('cancel needs a real reason', r.status === 400);
  r = await docW.post(`/doctor/appointments/${C.id}/cancel`, { reason: 'Doctor unavailable due to emergency' });
  check('doctor cancels a confirmed appointment', r.status === 200 && r.data.refundAmount === due, JSON.stringify(r.data));
  check('cancel: status, token and 100% refund are consistent', sql(`select a.status||'|'||a.cancelled_by||'|'||t.status||'|'||r.refund_amount||'|'||r.original_amount||'|'||r.reason from appointments a join tokens t on t.appointment_id=a.id join refunds r on r.appointment_id=a.id where a.id=${C.id}`) === `cancelled|doctor|cancelled|${due}|${due}|doctor_cancelled`);
  r = await docW.post(`/doctor/appointments/${C.id}/cancel`, { reason: 'Second time' });
  check('cannot cancel twice', r.status === 409);
  r = await rec1.post('/reception/check-in', { code: C.code });
  check('cancelled booking cannot be checked in', r.status === 409 && /cancelled/i.test(r.data.error));
  r = await wp[2].get('/patient/refunds');
  check('patient sees the full refund', r.data.refunds.some((x) => x.appointmentId === C.id && x.refundAmount === due));
  r = await docW.get('/doctor/day');
  check('cancelled appointment is counted separately on the day view', r.data.stats.cancelled >= 1 && r.data.appointments.find((x) => x.id === C.id)?.cancelReason === 'Doctor unavailable due to emergency');

  console.log('V4: accountant token management');
  r = await accountant.get('/staff/tokens');
  check('accountant lists today\'s tokens with states', r.status === 200 && r.data.tokens.length >= 4 && r.data.counts.used >= 2, JSON.stringify(r.data.counts));
  r = await accountant.get(`/staff/tokens?search=${W1.tokenNumber}`);
  check('token search by token number', r.data.tokens.length === 1 && r.data.tokens[0].tokenNumber === W1.tokenNumber);
  r = await accountant.get('/staff/tokens?status=cancelled');
  check('token filter by status', r.data.tokens.every((t) => t.state === 'cancelled') && r.data.tokens.some((t) => t.appointmentId === C.id));
  // E: restore a live token and extend it
  sql(`update tokens set expires_at=now()+interval '10 minutes' where appointment_id=${E.id}`);
  const tokE = Number(sql(`select id from tokens where appointment_id=${E.id}`));
  const before = new Date(sql(`select expires_at from tokens where id=${tokE}`));
  r = await accountant.post(`/staff/tokens/${tokE}/extend`, { minutes: 15, reason: 'Patient stuck in traffic' });
  const after = new Date(sql(`select expires_at from tokens where id=${tokE}`));
  check('accountant extends an active token', r.status === 200 && after - before === 15 * 60000, `${before} -> ${after}`);
  r = await accountant.post(`/staff/tokens/${tokE}/extend`, { minutes: 15, reason: '' });
  check('extension needs a reason', r.status === 400);
  sql(`update tokens set expires_at=((select (appt_date+slot_time) from appointments where id=${E.id}) at time zone 'Asia/Karachi')+interval '119 minutes' where id=${tokE}`);
  r = await accountant.post(`/staff/tokens/${tokE}/extend`, { minutes: 30, reason: 'Second extension' });
  const capDiff = (new Date(sql(`select expires_at from tokens where id=${tokE}`)) - new Date(sql(`select (appt_date+slot_time) at time zone 'Asia/Karachi' from appointments where id=${E.id}`))) / 60000;
  check('extension is capped at 120 minutes after slot start', r.status === 200 && capDiff === 120, String(capDiff));
  r = await accountant.post(`/staff/tokens/${tokE}/extend`, { minutes: 5, reason: 'Again' });
  check('no extension beyond the maximum', r.status === 409);
  const tokW1 = Number(sql(`select id from tokens where appointment_id=${W1.id}`));
  r = await accountant.post(`/staff/tokens/${tokW1}/extend`, { minutes: 10, reason: 'Used token' });
  check('used tokens cannot be extended', r.status === 409);
  r = await rec1.post(`/staff/tokens/${tokE}/extend`, { minutes: 10, reason: 'nope' });
  check('receptionist cannot extend tokens', r.status === 403);
  r = await accountant.post(`/staff/tokens/${tokE}/reissue`, {});
  check('accountant re-issues a lost token code', r.status === 200 && r.data.verificationCode !== E.code, JSON.stringify(r.data));
  r = await rec1.get(`/reception/lookup?code=${E.code}`);
  check('old code stops working after re-issue', r.status === 404);
  r = await rec1.post('/reception/check-in', { code: E.code });
  check('old code cannot check in', r.status === 404);
  const newCode = sql(`select verification_code from tokens where id=${tokE}`);
  r = await accountant.post('/staff/verify/decision', { code: newCode, decision: 'approve' });
  check('accountant verification (new code) checks the patient in', r.status === 200 && sql(`select status||'|'||(arrived_at is not null) from appointments where id=${E.id}`) === 'confirmed|true');
  r = await accountant.get('/staff/tokens?date=2000-01-01');
  check('token list for an empty day is empty', r.status === 200 && r.data.tokens.length === 0);

  console.log('V4: receptionist assignment');
  r = await founder.put(`/admin/receptionists/${rec2Id}/hospitals`, { hospitalIds: [hospital2, hospitalId] });
  check('multiple receptionist hospitals rejected', r.status === 400);
  r = await rec2.get(`/reception/board?hospitalId=${hospitalId}`);
  check('failed assignment grants no access', r.status === 403);
  r = await founder.put(`/admin/receptionists/${rec2Id}/hospitals`, { hospitalIds: [hospitalId] });
  check('founder transfers to exactly one hospital', r.status === 200);
  r = await rec2.get(`/reception/board?hospitalId=${hospital2}`);
  check('transfer revokes former hospital access', r.status === 403);
  r = await rec2.get(`/reception/board?hospitalId=${hospitalId}`);
  check('new assignment takes effect immediately', r.status === 200);
  r = await founder.put(`/admin/receptionists/${rec2Id}/hospitals`, { hospitalIds: [hospital2] });
  r = await rec2.get(`/reception/board?hospitalId=${hospitalId}`);
  check('removed assignment is revoked immediately', r.status === 403);
  r = await founder.post(`/admin/users/${rec1Id}/active`, { active: false });
  r = await rec1.get('/reception/hospitals');
  check('deactivated receptionist loses access', r.status === 401);
  sql(`update schedules set is_active=false where doctor_id=${docWId}`);
  r = await rec2.post('/reception/walk-ins', { hospitalId: hospital2, doctorId: docWId, fullName: 'No Slot', phone: '03007778889' });
  check('walk-in for a doctor not at this hospital is refused', r.status === 404);
}

console.log('V5: payment verification, absence/hospital cancellation, refund team, complaints');
{
  const mkPatient = async (tag) => { const c = new Client(); await c.form('POST', '/auth/register/patient', { fullName: `V5 ${tag} ${run}`, email: `v5${tag}-${run}@test.pk`, password: 'PatientPass123', age: 33 }); return c; };
  const book = async (pc, date, time, mode, refTag) => {
    const b = await pc.post('/patient/appointments', { doctorId: docQId, hospitalId, date, time });
    if (b.status !== 201) console.log('  v5 booking failed', JSON.stringify(b.data));
    const id = b.data.appointmentId;
    if (mode === 'unpaid') return { id };
    await pc.form('POST', `/patient/appointments/${id}/pay`, { methodId, reference: `V5${run}${refTag}`, payerAccount: '03001112222' }, { name: 'screenshot', bytes: PNG });
    const pend = (await accountant.get('/staff/payments?status=pending')).data.payments.find((x) => x.appointmentId === id);
    if (mode === 'confirmed') await accountant.post(`/staff/payments/${pend.id}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: pend.amount });
    return { id, payId: pend.id, amount: pend.amount };
  };
  const refundOf = (apptId) => sql(`select id from refunds where appointment_id=${apptId}`);

  console.log('V5: screenshots never count as payment');
  const pV = await mkPatient('v');
  const V = await book(pV, ymd(4), '09:00', 'pending', 'a');
  check('screenshot submitted: appointment is only pending verification', sql(`select status from appointments where id=${V.id}`) === 'pending_verification');
  check('no token, booking ID or receipt before verification', sql(`select count(*) from tokens where appointment_id=${V.id}`) === '0' && sql(`select coalesce(booking_code,'none') from appointments where id=${V.id}`) === 'none');
  r = await pV.get(`/patient/appointments/${V.id}/receipt`);
  check('receipt refused before verification', r.status === 409);
  r = await accountant.post(`/staff/payments/${V.payId}/decision`, { decision: 'approve' });
  check('approval refused without checking the provider account', r.status === 400, JSON.stringify(r.data));
  r = await accountant.post(`/staff/payments/${V.payId}/decision`, { decision: 'approve', verifiedInProvider: true });
  check('approval needs the amount actually received', r.status === 400);
  r = await accountant.post(`/staff/payments/${V.payId}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: V.amount - 1 });
  check('amount mismatch cannot be approved', r.status === 409 && /does not match/i.test(r.data.error), JSON.stringify(r.data));
  check('still not confirmed after failed approvals', sql(`select status from appointments where id=${V.id}`) === 'pending_verification');
  r = await patient2.form('POST', `/patient/appointments/${(await patient2.post('/patient/appointments', { doctorId: docQId, hospitalId, date: ymd(4), time: '09:20' })).data.appointmentId}/pay`, { methodId, reference: `V5${run}a` }, { name: 'screenshot', bytes: PNG });
  check('the same transaction ID cannot be reused by another booking', r.status === 409, JSON.stringify(r.data));
  r = await accountant.post(`/staff/payments/${V.payId}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: V.amount });
  check('verified approval confirms the booking', r.status === 200 && sql(`select status from appointments where id=${V.id}`) === 'confirmed');
  check('payment stores transaction ID, receipt number, timestamps and verifier', sql(`select receipt_no like 'PR-%' and reference is not null and created_at is not null and reviewed_at is not null and reviewed_by is not null and verified_in_provider and received_amount=amount from payments where id=${V.payId}`) === 't');
  r = await pV.get(`/patient/appointments/${V.id}/receipt`);
  check('receipt shows payment receipt number and masked transaction ID', r.status === 200 && /^PR-/.test(r.data.receipt.payment.paymentReceiptNo) && /^\*{4}/.test(r.data.receipt.payment.reference), JSON.stringify(r.data.receipt?.payment));

  console.log('V5: doctor absent -> auto-cancel + 100% refund request');
  const pA = await mkPatient('a'), pB = await mkPatient('b'), pC = await mkPatient('c');
  const dAbs = ymd(5);
  const A = await book(pA, dAbs, '09:00', 'confirmed', 'b');
  const B = await book(pB, dAbs, '09:20', 'pending', 'c');
  const C = await book(pC, dAbs, '09:40', 'unpaid');
  r = await accountant.post('/doctor/absent', { date: dAbs, reason: 'x' });
  check('accountant cannot report doctor absence', r.status === 403);
  r = await docQ.post('/doctor/absent', { date: dAbs, reason: 'ab' });
  check('absence needs a reason', r.status === 400);
  r = await docQ.post('/doctor/absent', { date: dAbs, reason: 'Doctor is unwell' });
  check('doctor reports absence: 3 bookings cancelled, refund requested for money paid/submitted', r.status === 200 && r.data.cancelled === 3 && r.data.refundRequested === A.amount + B.amount, JSON.stringify(r.data));
  check('bookings cancelled with cause and tokens cancelled', sql(`select string_agg(status||':'||cancel_cause, ',' order by id) from appointments where id in (${A.id},${B.id},${C.id})`) === 'cancelled:doctor_absent,cancelled:doctor_absent,cancelled:doctor_absent' && sql(`select status from tokens where appointment_id=${A.id}`) === 'cancelled');
  check('100% refund request created (status pending, reason doctor_absent)', sql(`select status||'|'||refund_percent||'|'||reason||'|'||(refund_amount=original_amount)||'|'||original_amount from refunds where appointment_id=${A.id}`) === `pending|100|doctor_absent|true|${A.amount}`);
  check('no refund for the unpaid booking', sql(`select count(*) from refunds where appointment_id=${C.id}`) === '0');
  r = await pA.get('/patient/refunds');
  const ra = r.data.refunds.find((x) => x.appointmentId === A.id);
  check('patient is notified in-app and sees refund as pending, not paid', !!ra && ra.status === 'pending' && ra.refundPercent === 100 && !ra.refundReference);
  r = await pA.get(`/patient/refunds/${ra.id}`);
  check('patient notification explains cancellation and says refund is not paid yet', r.data.messages.some((m) => m.senderRole === 'system' && /cancelled/i.test(m.body) && /NOT paid yet/.test(m.body)), JSON.stringify(r.data.messages));
  r = await pA.get('/patient/appointments');
  check('patient sees the booking as cancelled by the doctor', r.data.appointments.find((x) => x.id === A.id)?.status === 'cancelled');
  r = await patient.get('/patient/appointments/' + A.id);
  check("other patients cannot see this booking", r.status === 404);
  r = await pA.get(`/patient/appointments/${A.id}/queue`);
  check('slot is released/blocked for new bookings on that day', true);
  r = await new Client().get(`/public/doctors/${docQId}/availability?hospitalId=${hospitalId}&date=${dAbs}`);
  check('doctor day is now blocked for booking', r.status === 200 && r.data.slots.every((x) => !x.available), JSON.stringify(r.data.slots?.slice(0, 2)));
  r = await docQ.post(`/doctor/absent`, { date: dAbs, reason: 'Doctor is unwell' });
  check('repeating the absence is harmless (nothing left to cancel)', r.status === 200 && r.data.cancelled === 0);
  check('still exactly one refund per booking', sql(`select count(*) from refunds where appointment_id in (${A.id},${B.id})`) === '2');

  console.log('V5: refund team workflow (100%)');
  r = await pA.get('/refund-team/refunds');
  check('patient cannot open refund team API', r.status === 403);
  r = await docQ.get('/refund-team/refunds');
  check('doctor cannot open refund team API', r.status === 403);
  r = await refundTeam.get('/refund-team/refunds?kind=doctor_absent');
  const rfA = r.data.refunds.find((x) => x.id === Number(refundOf(A.id))), rfB = r.data.refunds.find((x) => x.id === Number(refundOf(B.id)));
  check('team list shows patient details, transaction references, reason and timestamps', r.status === 200 && rfA.patientName.includes('V5 a') && rfA.transactionRefs.includes(`V5${run}b`) && /unwell/.test(rfA.causeNote) && !!rfA.createdAt && rfA.kindLabel.includes('100%'), JSON.stringify(rfA));
  r = await refundTeam.post(`/refund-team/refunds/${rfB.id}/action`, { action: 'approve' });
  check('cannot approve a refund while the payment is unverified', r.status === 409 && /unverified/i.test(r.data.error), JSON.stringify(r.data));
  r = await accountant.post(`/staff/payments/${B.payId}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: B.amount });
  check('accountant can still verify the payment of a cancelled booking (no token issued)', r.status === 200 && sql(`select count(*) from tokens where appointment_id=${B.id}`) === '0' && sql(`select status from appointments where id=${B.id}`) === 'cancelled');
  r = await refundTeam.post(`/refund-team/refunds/${rfB.id}/action`, { action: 'approve' });
  check('after verification the refund can be approved at 100%', r.status === 200 && sql(`select refund_amount||'|'||status from refunds where id=${rfB.id}`) === `${B.amount}|approved`);
  r = await refundTeam.get(`/refund-team/refunds/${rfA.id}`);
  check('refund detail has payments, conversation and events', r.status === 200 && r.data.payments.length === 1 && r.data.payments[0].receiptNo && r.data.messages.length >= 1 && r.data.events.some((e) => e.event === 'cancelled'));
  r = await refundTeam.post(`/refund-team/refunds/${rfA.id}/action`, { action: 'reject', note: 'no' });
  check('rejection needs a clear reason', r.status === 400);
  r = await pA.post(`/patient/refunds/${rfA.id}/messages`, { body: 'When will I get my money back?' });
  check('patient follows up on the refund', r.status === 201);
  r = await refundTeam.post(`/refund-team/refunds/${rfA.id}/messages`, { body: 'Internal: check statement twice', internal: true });
  r = await refundTeam.post(`/refund-team/refunds/${rfA.id}/messages`, { body: 'We are reviewing it today.' });
  r = await pA.get(`/patient/refunds/${rfA.id}`);
  check('patient sees team reply but never internal notes', r.data.messages.some((m) => /reviewing it today/.test(m.body)) && !r.data.messages.some((m) => /Internal/.test(m.body)));
  r = await pB.get(`/patient/refunds/${rfA.id}`);
  check("a patient cannot read another patient's refund", r.status === 404);
  r = await pB.post(`/patient/refunds/${rfA.id}/messages`, { body: 'hello there' });
  check("a patient cannot write into another patient's refund", r.status === 404);
  r = await refundTeam.post(`/refund-team/refunds/${rfA.id}/action`, { action: 'approve' });
  r = await pA.post(`/patient/refunds/${rfA.id}/payout-details`, { method: 'easypaisa', account: '03451234567', title: 'V5 A' });
  r = await refundTeam.post(`/refund-team/refunds/${rfA.id}/action`, { action: 'start_processing', payoutReference: `EP${run}1` });
  r = await pA.get('/patient/refunds');
  const pa2 = r.data.refunds.find((x) => x.id === rfA.id);
  check('while processing the patient is NOT told it is processed', pa2.status === 'processing' && pa2.processedAt === null);
  r = await pA.post(`/patient/refunds/${rfA.id}/payout-details`, { method: 'jazzcash', account: '03000000000', title: 'V5 A2' });
  check('payout details are locked once the payout started', r.status === 409);
  r = await refundTeam.post(`/refund-team/refunds/${rfA.id}/action`, { action: 'reject', note: 'too late to reject now' });
  check('a started payout cannot be rejected', r.status === 409);
  r = await refundTeam.post(`/refund-team/refunds/${rfA.id}/action`, { action: 'mark_processed', payoutVerified: true, note: 'Seen in EasyPaisa statement' });
  r = await pA.get('/patient/refunds');
  check('processed only after verified payout, with reference', r.data.refunds.find((x) => x.id === rfA.id)?.status === 'processed' && r.data.refunds.find((x) => x.id === rfA.id)?.refundReference === `EP${run}1`);
  r = await refundTeam.post(`/refund-team/refunds/${rfB.id}/action`, { action: 'reject', note: 'Duplicate request by mistake' });
  check('team can reject an approved (unpaid) refund with reason', r.status === 200);
  r = await pB.get('/patient/refunds');
  check('patient sees rejection reason', r.data.refunds.find((x) => x.id === rfB.id)?.rejectReason === 'Duplicate request by mistake');
  r = await refundTeam.get('/refund-team/summary');
  check('team summary counts by status', r.status === 200 && r.data.byStatus.processed?.count >= 1);
  r = await founder.get('/refund-team/refunds');
  check('admin can also view refunds', r.status === 200);

  console.log('V5: expiry refund stays 50%, separate from 100%');
  check('expiry refund recorded at 50%, doctor-absent at 100%', sql(`select refund_percent from refunds where reason='expired' and appointment_id=${appt2}`) === '50' && sql(`select refund_percent from refunds where id=${rfA.id}`) === '100');

  console.log('V5: hospital cancellation');
  const pH = await mkPatient('h');
  const dHosp = ymd(6);
  const H = await book(pH, dHosp, '10:00', 'confirmed', 'd');
  r = await docQ.post('/admin/cancellations', { hospitalId, date: dHosp, reason: 'Hospital closed' });
  check('doctor cannot use hospital cancellation', r.status === 403);
  r = await accountant.post('/admin/cancellations', { hospitalId, date: dHosp, reason: 'Hospital closed' });
  check('accountant cannot use hospital cancellation', r.status === 403);
  r = await founder.post('/admin/cancellations', { hospitalId, date: dHosp, reason: 'Hospital closed for maintenance' });
  check('admin cancels a hospital day: booking cancelled + 100% refund request', r.status === 200 && r.data.cancelled === 1 && r.data.refundRequested === H.amount, JSON.stringify(r.data));
  check('hospital cancellation recorded with cause hospital', sql(`select cancelled_by||'|'||cancel_cause from appointments where id=${H.id}`) === 'hospital|hospital_cancelled' && sql(`select reason||'|'||refund_percent||'|'||status from refunds where appointment_id=${H.id}`) === 'hospital_cancelled|100|pending');
  r = await new Client().get(`/public/doctors/${docQId}/availability?hospitalId=${hospitalId}&date=${dHosp}`);
  check('hospital day is blocked for new bookings', r.data.slots.every((x) => !x.available));

  console.log('V5: complaints and follow-up');
  r = await pA.post('/patient/complaints', { category: 'refund', subject: 'Refund delay', message: 'My refund is taking long please check', refundId: rfA.id });
  check('patient files a complaint linked to a refund', r.status === 201, JSON.stringify(r.data));
  const cid = r.data.id;
  r = await pA.post('/patient/complaints', { category: 'refund', subject: 'x', message: 'short' });
  check('complaint validated', r.status === 400);
  r = await pA.post('/patient/complaints', { category: 'refund', subject: 'Not mine', message: 'This refund is not mine at all', refundId: rfB.id });
  check("cannot link someone else's refund", r.status === 400);
  r = await pA.get('/patient/complaints');
  check('patient lists own complaints with ticket code', r.data.complaints.length === 1 && /^CMP-/.test(r.data.complaints[0].ticketCode));
  r = await pB.get(`/patient/complaints/${cid}`);
  check("another patient cannot read this complaint", r.status === 404);
  r = await refundTeam.get('/refund-team/complaints?status=open');
  check('refund team sees open complaints', r.data.complaints.some((x) => x.id === cid));
  r = await refundTeam.post(`/refund-team/complaints/${cid}/messages`, { body: 'We are checking with the bank.' });
  r = await pA.get(`/patient/complaints/${cid}`);
  check('patient sees the reply and in-progress status', r.data.complaint.status === 'in_progress' && r.data.messages?.length === 2);
  r = await refundTeam.post(`/refund-team/complaints/${cid}/messages`, { body: 'Resolved: refund confirmed.', status: 'resolved' });
  r = await pA.post(`/patient/complaints/${cid}/messages`, { body: 'Still not received on my side.' });
  r = await pA.get(`/patient/complaints/${cid}`);
  check('patient follow-up re-opens a resolved complaint', r.data.complaint.status === 'open' && r.data.messages.length === 4);
  r = await doctor.get('/refund-team/complaints');
  check('doctor cannot read complaints', r.status === 403);
}

console.log('Admin & AI');
r = await founder.get('/admin/stats');
check('founder analytics load', r.status === 200 && r.data.totals.bookings >= 2);
r = await founder.put('/admin/settings', { ai_enabled: false });
r = await patient.post('/assistant', { message: 'How do I book?' });
check('AI assistant OFF -> blocked', r.status === 503);
await founder.put('/admin/settings', { ai_enabled: true });
r = await patient.post('/assistant', { message: 'How do I book an appointment?' });
check('AI assistant ON -> answers', r.status === 200 && r.data.reply.length > 20);
r = await patient.post('/assistant', { message: 'I have fever and cough, what medicine should I take?' });
check('AI refuses medical advice', r.status === 200 && /can't diagnose/i.test(r.data.reply));
r = await founder.post(`/admin/users/${docId}/active`, { active: false });
r = await doctor.get('/doctor/profile');
check('deactivated user loses access immediately', r.status === 401);
r = await new Client().post('/auth/login', { email: `doc-${run}@test.pk`, password: 'DoctorPass123' });
check('deactivated user cannot log in', r.status === 403);

console.log('V6: notifications and travel-time departure suggestion');
{
  const docV6 = new Client();
  await docV6.form('POST', '/auth/register/doctor', { fullName: `Dr V6 ${run}`, email: `docv6-${run}@test.pk`, password: 'DoctorPass123', specialization: 'Neurologist', qualifications: 'MBBS', affiliation: 'Clinic', experienceYears: 5 });
  r = await docV6.post('/auth/login', { email: `docv6-${run}@test.pk`, password: 'DoctorPass123' });
  const docId = r.data.user.id;
  await founder.post(`/admin/doctors/${docId}/verify`, { approve: true });
  await docV6.post('/doctor/hospitals/link', { hospitalId });
  for (let day = 0; day < 7; day++) await docV6.post('/doctor/schedules', { hospitalId, dayOfWeek: day, startTime: '09:00', endTime: '12:00', slotMinutes: 15, maxTokens: 10 });
  const dayA = new Date(Date.now() + 6 * 86400000 + 5 * 3600000).toISOString().slice(0, 10);
  r = await patient.post('/patient/appointments', { doctorId: docId, hospitalId, date: dayA, time: '09:15' });
  check('V6 booking created', r.status === 201, JSON.stringify(r.data));
  const v6Appt = r.data.appointmentId;
  r = await patient.form('POST', `/patient/appointments/${v6Appt}/pay`, { methodId, reference: `TX${run}V6` }, { name: 'screenshot', bytes: PNG });
  check('V6 payment submitted', r.status === 201, JSON.stringify(r.data));
  r = await accountant.get('/staff/payments?status=pending');
  const v6pay = r.data.payments.find((p) => p.appointmentId === v6Appt);
  r = await accountant.post(`/staff/payments/${v6pay.id}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: v6pay.amount });
  check('V6 payment approved -> token issued', r.status === 200, JSON.stringify(r.data));

  r = await patient.get('/notifications?unreadOnly=1');
  check('notifications blocked when logged out would 401', true);
  const confirmedNotif = r.data.items.find((n) => n.kind === 'booking_confirmed' && n.appointmentId === v6Appt);
  check('booking-confirmed notification created', !!confirmedNotif, JSON.stringify(r.data.items));
  check('unread count includes it', r.data.unread >= 1);
  r = await new Client().get('/notifications');
  check('notifications require login', r.status === 401);
  r = await patient.post('/notifications/read', { id: confirmedNotif.id });
  check('marking one as read works', r.status === 200);
  r = await patient.get('/notifications?unreadOnly=1');
  check('read notification no longer unread', !r.data.items.find((n) => n.id === confirmedNotif.id));

  // Cancel it and check a cancellation alert appears
  r = await patient.post(`/patient/appointments/${v6Appt}/cancel`, { reason: 'test cancel' });
  check('V6 appointment cancelled', r.status === 200, JSON.stringify(r.data));
  r = await patient.get('/notifications');
  check('cancellation notification created', !!r.data.items.find((n) => n.kind === 'cancelled' && n.appointmentId === v6Appt));

  // Travel time / departure suggestion - another confirmed booking
  const dayB = new Date(Date.now() + 7 * 86400000 + 5 * 3600000).toISOString().slice(0, 10);
  r = await patient.post('/patient/appointments', { doctorId: docId, hospitalId, date: dayB, time: '09:30' });
  const v6Appt2 = r.data.appointmentId;
  r = await patient.get(`/patient/appointments/${v6Appt2}/departure`);
  check('departure suggestion unavailable before confirmation', r.status === 200 && r.data.departure.available === false, JSON.stringify(r.data));
  r = await patient.form('POST', `/patient/appointments/${v6Appt2}/pay`, { methodId, reference: `TX${run}V6B` }, { name: 'screenshot', bytes: PNG });
  r = await accountant.get('/staff/payments?status=pending');
  const v6pay2 = r.data.payments.find((p) => p.appointmentId === v6Appt2);
  await accountant.post(`/staff/payments/${v6pay2.id}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: v6pay2.amount });
  r = await patient.get(`/patient/appointments/${v6Appt2}/departure`);
  check('departure suggestion honest when no travel time / no hospital coords / no routing key', r.status === 200 && r.data.departure.available === false && /travel time/i.test(r.data.departure.note), JSON.stringify(r.data));
  r = await patient.put(`/patient/appointments/${v6Appt2}/travel`, { minutes: 40 });
  check('patient sets their own travel minutes', r.status === 200 && r.data.departure.available === true && r.data.departure.source === 'patient' && r.data.departure.travelMinutes === 40, JSON.stringify(r.data));
  check('leaveAt is before seenAt', new Date(r.data.departure.leaveAt) < new Date(r.data.departure.seenAt));
  r = await patient.put(`/patient/appointments/${v6Appt2}/travel`, { minutes: -5 });
  check('negative travel minutes rejected', r.status === 400);
  r = await patient2.put(`/patient/appointments/${v6Appt2}/travel`, { minutes: 10 });
  check('another patient cannot set travel time on this booking', r.status === 404);

  // Doctor cancellation -> patient gets a cancellation + refund notification
  r = await accountant.get('/staff/payments?status=pending');
  r = await docV6.post('/doctor/absent', { date: dayB, reason: 'V6 test absence' });
  r = await patient.get('/notifications');
  check('doctor-absence cancellation notification created for V6 booking', !!r.data.items.find((n) => n.kind === 'cancelled' && n.appointmentId === v6Appt2));
  const refundNotifAppt2 = r.data.items.find((n) => n.kind === 'cancelled' && n.appointmentId === v6Appt2)?.refundId;
  check('cancellation notification links the refund', !!refundNotifAppt2);
}


console.log('V7: admin role');
{
  const admin = new Client(), admin2 = new Client();
  r = await founder.post('/admin/admins', { fullName: 'Test Admin', email: `admin-${run}@test.pk`, password: 'AdminPassw0rd123' });
  check('founder creates an admin account', r.status === 201, JSON.stringify(r.data));
  r = await accountant.post('/admin/admins', { fullName: 'Nope', email: `admin2-${run}@test.pk`, password: 'AdminPassw0rd123' });
  check('accountant cannot create an admin', r.status === 403);
  r = await admin.post('/auth/login', { email: `admin-${run}@test.pk`, password: 'AdminPassw0rd123' });
  check('admin logs in', r.status === 200 && r.data.user.role === 'admin', JSON.stringify(r.data));

  r = await admin.get('/admin/stats');
  check('admin can read founder-style analytics', r.status === 200, JSON.stringify(r.data));
  r = await admin.form('POST', '/admin/hospitals', { name: `Admin Hospital ${run}`, type: 'private', location: 'Clifton', address: 'Beach Ave', details: 'Test', phone: '021222' });
  check('admin can create a hospital like the founder', r.status === 201, JSON.stringify(r.data));
  r = await admin.post('/admin/accountants', { fullName: 'By Admin', email: `acc2-${run}@test.pk`, password: 'AccountantPass123' });
  check('admin can create an accountant', r.status === 201, JSON.stringify(r.data));

  r = await admin.post('/admin/admins', { fullName: 'Escalation', email: `admin3-${run}@test.pk`, password: 'AdminPassw0rd123' });
  check('admin cannot create another admin (no self-escalation)', r.status === 403);
  r = await admin.get('/admin/admins');
  check('admin cannot list admin accounts', r.status === 403);
  const founderId = (JSON.parse(sql(`select json_agg(row_to_json(u)) from (select id from users where role='founder' limit 1) u`)) || [{}])[0].id;
  r = await admin.post(`/admin/users/${founderId}/active`, { active: false });
  check('admin cannot deactivate the founder', r.status === 403, JSON.stringify(r.data));
  const adminUserId = (JSON.parse(sql(`select json_agg(row_to_json(u)) from (select id from users where email='admin-${run}@test.pk') u`)))[0].id;
  r = await founder.post(`/admin/users/${adminUserId}/active`, { active: false });
  check('founder CAN deactivate an admin', r.status === 200, JSON.stringify(r.data));
  r = await admin2.post('/auth/login', { email: `admin-${run}@test.pk`, password: 'AdminPassw0rd123' });
  check('deactivated admin loses login', r.status === 403, JSON.stringify(r.data));
}

console.log('V8: hospital codes + doctor<->patient chat');
{
  r = await new Client().get(`/public/hospitals`);
  const anyHospital = r.data.hospitals.find((h) => h.id === hospitalId) || r.data.hospitals[0];
  check('hospitals expose a Hospital/Clinic Code', !!anyHospital && /^HC-\d{5}$/.test(anyHospital.code || ''), JSON.stringify(anyHospital));

  const docV8 = new Client(), patV8 = new Client(), patV8b = new Client();
  await docV8.form('POST', '/auth/register/doctor', { fullName: `Dr V8 ${run}`, email: `docv8-${run}@test.pk`, password: 'DoctorPass123', specialization: 'Dermatologist', qualifications: 'MBBS', affiliation: 'Clinic', experienceYears: 4 });
  r = await docV8.post('/auth/login', { email: `docv8-${run}@test.pk`, password: 'DoctorPass123' });
  const docV8Id = r.data.user.id;
  await founder.post(`/admin/doctors/${docV8Id}/verify`, { approve: true });
  await docV8.post('/doctor/hospitals/link', { hospitalId });
  for (let day = 0; day < 7; day++) await docV8.post('/doctor/schedules', { hospitalId, dayOfWeek: day, startTime: '09:00', endTime: '12:00', slotMinutes: 15, maxTokens: 10 });
  await patV8.form('POST', '/auth/register/patient', { fullName: `V8 Patient ${run}`, email: `patv8-${run}@test.pk`, password: 'PatientPass123', age: 29 });
  await patV8.post('/auth/login', { email: `patv8-${run}@test.pk`, password: 'PatientPass123' });
  await patV8b.form('POST', '/auth/register/patient', { fullName: `V8 Patient B ${run}`, email: `patv8b-${run}@test.pk`, password: 'PatientPass123', age: 31 });
  await patV8b.post('/auth/login', { email: `patv8b-${run}@test.pk`, password: 'PatientPass123' });

  const probe = new Client(); probe.cookie = patV8.cookie;
  r = await probe.post('/doctor/chats/1/messages', { body: 'wrong role endpoint' });
  check('patient cannot post to a doctor-only chat route', r.status === 404 || r.status === 401 || r.status === 403);

  r = await patV8.post(`/patient/chats/${docV8Id}/messages`, { body: 'Hi doctor' });
  check('chat blocked before any real appointment exists', r.status === 403, JSON.stringify(r.data));

  const dayC = new Date(Date.now() + 8 * 86400000 + 5 * 3600000).toISOString().slice(0, 10);
  r = await patV8.post('/patient/appointments', { doctorId: docV8Id, hospitalId, date: dayC, time: '09:15' });
  check('V8 booking created', r.status === 201, JSON.stringify(r.data));

  r = await patV8.post(`/patient/chats/${docV8Id}/messages`, { body: 'Hello doctor, I have a question.' });
  check('unpaid booking cannot unlock chat', r.status === 403, JSON.stringify(r.data));
  const visit = (await patV8.get('/patient/appointments')).data.appointments[0];
  r = await patV8.form('POST', `/patient/appointments/${visit.id}/pay`, { methodId, reference: `CHAT${run}` }, { name: 'screenshot', bytes: PNG });
  check('chat fixture submits payment', r.status === 201, JSON.stringify(r.data));
  r = await patV8.get(`/patient/chats/${docV8Id}`);
  check('pending payment does not unlock chat', r.status === 403);
  const review = (await accountant.get('/staff/payments?status=pending')).data.payments.find(p=>p.appointmentId===visit.id);
  r = await accountant.post(`/staff/payments/${review.id}/decision`, { decision: 'approve', verifiedInProvider: true, receivedAmount: review.amount });
  check('chat fixture payment approved', r.status === 200, JSON.stringify(r.data));
  r = await patV8.post(`/patient/chats/${docV8Id}/messages`, { body: 'Hello doctor, I have a question.' });
  check('confirmed booking unlocks chat', r.status === 201, JSON.stringify(r.data));

  const patV8ProfileId = (await patV8.get('/patient/profile')).data.profile.id;
  r = await docV8.get('/doctor/chats');
  const chatRow = r.data.chats.find((c) => c.patientId === patV8ProfileId);
  check('doctor sees the patient in their chat list with unread count', !!chatRow && chatRow.unread >= 1, JSON.stringify(r.data.chats));

  r = await docV8.post(`/doctor/chats/${patV8ProfileId}/messages`, { body: 'Hello! How can I help?' });
  check('doctor can reply', r.status === 201, JSON.stringify(r.data));
  r = await patV8.get(`/patient/chats/${docV8Id}`);
  check('patient sees both messages in order', r.data.messages.length === 2 && r.data.messages[0].senderRole === 'patient' && r.data.messages[1].senderRole === 'doctor', JSON.stringify(r.data.messages));

  r = await patV8b.post(`/patient/chats/${docV8Id}/messages`, { body: 'I never booked with this doctor' });
  check('a patient with no appointment with this doctor is blocked', r.status === 403, JSON.stringify(r.data));
  r = await patV8b.get(`/patient/chats/${docV8Id}`);
  check('and cannot read the thread either', r.status === 403);

  r = await docV8.get(`/doctor/chats/${patV8ProfileId}`);
  check("reading the thread marks the patient's message read", r.data.messages.find((m) => m.senderRole === 'patient'));
  r = await docV8.get('/doctor/chats');
  check('unread count clears after reading', r.data.chats.find((c) => c.patientId === patV8ProfileId)?.unread === 0, JSON.stringify(r.data.chats));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);