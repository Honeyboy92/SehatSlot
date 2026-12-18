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
r = await doctor.post('/doctor/schedules', { hospitalId, dayOfWeek: 2, startTime: '10:00', endTime: '11:00', slotMinutes: 15, maxTokens: 5 });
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
r = await accountant.post(`/staff/payments/${pay.id}/decision`, { decision: 'approve' });
check('accountant approves payment', r.status === 200, JSON.stringify(r.data));
r = await accountant.post(`/staff/payments/${pay.id}/decision`, { decision: 'approve' });
check('payment cannot be approved twice', r.status === 409);

console.log('Token & QR');
r = await patient.get(`/patient/appointments/${apptId}/token`);
const tok = r.data.token;
check('token issued with QR, number, code', r.status === 200 && tok.qr.startsWith('data:image/png') && /^ST-\d{8}-\d{6}$/.test(tok.tokenNumber) && /^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(tok.verificationCode), JSON.stringify(r.data).slice(0, 300));
check('token carries patient/doctor/hospital/date/time', tok.patientName && tok.patientCode === patientCode && tok.doctorName && tok.hospitalName && tok.date === date && tok.time === '09:15' && tok.expiresAt);

console.log('Verification at reception');
r = await accountant.get(`/staff/verify/lookup?code=${tok.verificationCode.toLowerCase().replace('-', ' ')}`);
check('manual code lookup (lowercase/spaced) works', r.status === 200 && r.data.token.state === 'active', JSON.stringify(r.data));
r = await accountant.get(`/staff/verify/lookup?code=SEHATSLOT:${tok.verificationCode}`);
check('QR payload lookup works', r.status === 200);
r = await accountant.get('/staff/verify/lookup?code=ZZZZZ-ZZZZZ');
check('unknown code -> 404', r.status === 404);
r = await accountant.post('/staff/verify/decision', { code: tok.verificationCode, decision: 'approve' });
check('accountant approves token', r.status === 200, JSON.stringify(r.data));
r = await accountant.post('/staff/verify/decision', { code: tok.verificationCode, decision: 'approve' });
check('DUPLICATE verification blocked', r.status === 409 && /already used/i.test(r.data.error), JSON.stringify(r.data));
r = await accountant.get(`/staff/verify/lookup?code=${tok.verificationCode}`);
check('lookup now reports used', r.data.token.state === 'used');
r = await patient.get('/patient/appointments');
check('appointment marked completed', r.data.appointments.find((a) => a.id === apptId)?.status === 'completed');

console.log('Expiry & 50% refund');
const d2 = new Date(Date.now() + 3 * 86400000 + 5 * 3600000).toISOString().slice(0, 10);
r = await patient.post('/patient/appointments', { doctorId: docId, hospitalId, date: d2, time: '10:00' });
const appt2 = r.data.appointmentId;
r = await patient.form('POST', `/patient/appointments/${appt2}/pay`, { methodId, reference: `TX${run}003` }, { name: 'screenshot', bytes: PNG });
r = await accountant.get('/staff/payments?status=pending');
const pay2 = r.data.payments.find((p) => p.appointmentId === appt2);
r = await accountant.post(`/staff/payments/${pay2.id}/decision`, { decision: 'approve' });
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
check('accountant sees refund', !!rf);
r = await accountant.post(`/staff/refunds/${rf.id}/decision`, { decision: 'process' });
check('refund needs a transaction reference', r.status === 400);
r = await accountant.post(`/staff/refunds/${rf.id}/decision`, { decision: 'process', reference: `RF${run}` });
check('accountant processes refund', r.status === 200);
r = await accountant.post(`/staff/refunds/${rf.id}/decision`, { decision: 'process', reference: `RF${run}B` });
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
r = await accountant.post(`/staff/subscriptions/${r.data.subscriptions.find((s) => s.plan === 'Gold').id}/decision`, { decision: 'approve' });
check('accountant activates subscription', r.status === 200);
r = await patient2.get('/patient/profile');
check('subscription shows in patient profile', r.data.subscription?.plan === 'Gold');
const d4 = new Date(Date.now() + 5 * 86400000 + 5 * 3600000).toISOString().slice(0, 10);
r = await patient2.post('/patient/appointments', { doctorId: docId, hospitalId, date: d4, time: '09:00' });
const a4 = await patient2.get(`/patient/appointments/${r.data.appointmentId}`);
check('Gold discount applied to booking', a4.data.appointment.discount > 0 && a4.data.appointment.amountDue < a4.data.appointment.fee, JSON.stringify(a4.data));
void sub;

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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
