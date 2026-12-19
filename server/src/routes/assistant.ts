import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { q } from '../db';
import { env } from '../env';
import { getSettings } from '../settings';
import { validate } from '../middleware';
import { HttpError, wrap } from '../util';
import { REFUND_PERCENT, REFUND_WINDOW_HOURS } from '../jobs';

export const assistantRouter = Router();

const limiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many questions. Please wait a few minutes.' } });

const MEDICAL = /(diagnos|symptom|what (disease|illness|condition)|do i have|am i (sick|ill)|medicine|medication|tablet|dose|dosage|prescri(be|ption) (me|something)|paracetamol|antibiotic|panadol|treat(ment)? for|cure for|pain in|fever|cough|infection)/i;

const MEDICAL_REPLY =
  "I can't diagnose conditions or recommend medicines - that needs a doctor. I can help you find a suitable doctor on SehatSlot and book a token. Try the Find Doctors page and search by specialization (for example General Physician). If this is an emergency, please go to the nearest emergency department or call 1122 right away.";

async function platformFacts() {
  const plans = await q<any>('SELECT name, price, discount_percent, duration_days FROM subscription_plans WHERE is_active ORDER BY price');
  const s = await getSettings();
  const planText = plans.map((p) => `${p.name}: Rs ${p.price} for ${p.duration_days} days, ${p.discount_percent}% off token prices`).join('; ');
  return { planText, grace: s.token_grace_minutes };
}

function faqAnswer(msg: string, f: { planText: string; grace: string }): string {
  const m = msg.toLowerCase();
  if (/(book|appointment|token)/.test(m) && /(how|steps|make|get)/.test(m))
    return '1) Create a patient account. 2) Open Find Doctors or Hospitals and pick a doctor. 3) Choose the hospital, date and an available time. 4) Pay using one of the listed methods (JazzCash, EasyPaisa, NayaPay or bank transfer) and upload the payment screenshot. 5) After the accountant verifies it, your token with a QR code and verification code appears in your dashboard.';
  if (/(verif|qr|scan|code)/.test(m))
    return `At the hospital, show your QR token (or read out the verification code printed above the QR). The receptionist scans it or types the code, and the system shows whether it is valid, already used or expired. A token can be verified only once, and stays valid for ${f.grace} minutes after your appointment time.`;
  if (/(subscri|plan|bronze|silver|gold|discount)/.test(m)) return `Our plans: ${f.planText}. Subscribe from the Subscription Plans page; discounts apply automatically to new bookings once the payment is verified.`;
  if (/(refund|expire|money back)/.test(m))
    return `If your token expires without the appointment being fulfilled, you are eligible for a ${REFUND_PERCENT}% refund, processed within ${REFUND_WINDOW_HOURS === 48 ? '24-48' : REFUND_WINDOW_HOURS} hours. You can follow the status in the Refunds tab of your dashboard.`;
  if (/(pay|jazz|easypaisa|nayapay|bank)/.test(m))
    return 'After you choose a slot, the payment page shows the account details for each active method. Send the amount, enter the transaction ID and upload a screenshot. An accountant verifies it, then your token is issued.';
  if (/(doctor|hospital|find|search)/.test(m)) return 'Use the Find Doctors page to search by name, specialization or hospital, and the Hospitals page to browse government and private hospitals in Karachi.';
  return 'I can help with booking appointments, payments, QR token verification, refunds and subscription plans. What would you like to know?';
}

type Turn = { role: 'user' | 'assistant'; content: string };

async function askModel(system: string, history: Turn[], message: string): Promise<string> {
  const turns: Turn[] = [...history, { role: 'user', content: message }];
  const signal = AbortSignal.timeout(20000);
  let text: string | undefined;

  if (env.groqKey) {
    // Groq is OpenAI-compatible and has a free tier.
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.groqKey}` },
      body: JSON.stringify({ model: env.groqModel, max_tokens: 400, temperature: 0.3, messages: [{ role: 'system', content: system }, ...turns] }),
      signal,
    });
    if (!r.ok) throw new Error(`Groq returned ${r.status}`);
    const data: any = await r.json();
    text = data.choices?.[0]?.message?.content;
  } else if (env.geminiKey) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.content }] })),
        generationConfig: { maxOutputTokens: 400, temperature: 0.3 },
      }),
      signal,
    });
    if (!r.ok) throw new Error(`Gemini returned ${r.status}`);
    const data: any = await r.json();
    text = data.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('');
  } else {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.anthropicKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: env.assistantModel, max_tokens: 400, system, messages: turns }),
      signal,
    });
    if (!r.ok) throw new Error(`AI provider returned ${r.status}`);
    const data: any = await r.json();
    text = data.content?.find((b: any) => b.type === 'text')?.text;
  }
  if (!text?.trim()) throw new Error('empty reply');
  return text.trim();
}

assistantRouter.post('/', limiter, wrap(async (req, res) => {
  const s = await getSettings();
  if (s.ai_enabled !== 'true') throw new HttpError(503, 'The assistant is currently switched off.');
  const d = validate(
    z.object({
      message: z.string().trim().min(1).max(500),
      history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(1500) })).max(10).optional().default([]),
    }),
    req.body
  );
  if (MEDICAL.test(d.message)) return res.json({ reply: MEDICAL_REPLY });

  const facts = await platformFacts();
  if (!env.groqKey && !env.geminiKey && !env.anthropicKey) return res.json({ reply: faqAnswer(d.message, facts) });

  const system = `You are the SehatSlot website assistant for a hospital appointment and token platform in Karachi, Pakistan.
You ONLY help with using the platform: finding doctors/hospitals, booking tokens, payment steps (JazzCash, EasyPaisa, NayaPay, bank transfer with screenshot upload verified by an accountant), QR/verification-code token checking at the hospital, refunds (${REFUND_PERCENT}% refund when a token expires unfulfilled, processed in 24-48 hours), and subscription plans.
Plans: ${facts.planText}. Tokens stay valid ${facts.grace} minutes after the appointment time.
NEVER diagnose, interpret symptoms, suggest medicines or doses. If asked, politely decline and suggest booking a doctor; for emergencies mention calling 1122.
If you are unsure, say so and point to the Contact Us page. Keep answers under 120 words. Do not invent features.`;

  try {
    const text = await askModel(system, d.history, d.message);
    res.json({ reply: text });
  } catch (e) {
    console.error('assistant error', e);
    res.json({ reply: faqAnswer(d.message, facts) }); // graceful fallback to built-in FAQ
  }
}));
