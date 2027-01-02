import { Snow } from '../components/Snow';
import { Link } from 'react-router-dom';
import { Container } from '../components/Layout';
import { useAuth } from '../lib/auth';

const sections = [
  ['Accounts and profiles', 'When you register, we use the details you provide, such as your name, phone number, email and sign-in information, to create and protect your account. Doctors may also provide qualifications, a photo, fees and schedules. Public doctor profiles and clinic listings can appear in search results.'],
  ['Appointments and medical information', 'We use patient details, selected doctors, appointment times, token status and check-in records to manage visits. The doctor and clinic staff involved in your visit use information relevant to their roles. Information you share with your doctor, such as messages and prescriptions, can contain sensitive health details. Keep QR tokens and verification codes private until check-in.'],
  ['Payments and refunds', 'We use payment references, amounts, uploaded receipts, subscription details and refund records to check transactions, apply discounts and resolve disputes. Staff handling payments can review proof. Remove unrelated details from screenshots while keeping the transaction details needed for verification visible.'],
  ['Location and directions', 'Near me uses your device location with permission to sort nearby facilities. You can search by area instead. When a departure estimate is active, your browser may send updated coordinates to SehatSlot. If routing is enabled, OpenRouteService receives route coordinates to estimate travel time. OpenStreetMap serves map tiles. Directions opens Google Maps with the clinic destination. You can revoke location access in browser settings.'],
  ['Support and the website assistant', 'The contact form collects your name, email and message so our team can respond. Support tickets may include booking details and replies. Depending on configuration, the website assistant may send your question and recent conversation to Groq, Google Gemini or Anthropic. Use it for general booking questions. Keep medical records, payment proofs and sign-in codes out of the assistant and social messages.'],
  ['Cookies and service providers', 'We use cookies to maintain sign-in sessions and recognise devices. Browser storage can remember display settings and cache site files. Our hosting, database, file storage and security providers process information needed to operate these features, including technical data such as IP addresses. Cloudflare Turnstile may check for automated activity. Clearing browser data may sign you out.'],
  ['External services', 'If you choose Google sign-in, we use the account details Google shares for authentication. Google advertising services, when enabled, may use cookies and device information to deliver and measure ads. Opening WhatsApp, Instagram, Facebook or YouTube takes you to a separate service with its own privacy practices.'],
  ['Retention and requests', 'How long information is kept depends on the record. Booking history, medical records, transactions and security logs may need to be retained for ongoing care, dispute resolution, security or legal obligations. You can update available details in your profile or contact us to request access, correction or deletion. We may need to verify your identity and explain which records can be removed.'],
];

export default function Privacy(){
  const {config}=useAuth();
  const email=config?.content.contactEmail || 'sehatslotadmin@gmail.com';
  return <Container className="py-10 sm:py-14">
    <article className="mx-auto max-w-3xl">
      <header className="clinic-hero snow-heading rounded-xl p-6 sm:p-8">
        <Snow/>
        <h1 className="text-3xl text-sehat-900 sm:text-4xl">Privacy policy</h1>
        <p className="mt-3 leading-relaxed">This page explains how SehatSlot handles information when you use our website to find care in Karachi, book a visit or manage a clinic.</p>
      </header>
      {sections.map(([heading,body])=><section key={heading} className="border-b border-ink-100 py-6">
        <h2 className="text-xl text-sehat-900">{heading}</h2>
        <p className="mt-2 leading-7 text-ink-700">{body}</p>
        {heading==='External services' && <a className="mt-3 inline-block text-sehat-700 underline" href="https://policies.google.com/technologies/partner-sites" rel="noreferrer" target="_blank">How Google uses information from partner sites</a>}
      </section>)}
      <h2 className="mt-8 text-xl">Contact us about privacy</h2>
      <p className="mt-2 leading-7">Email <a className="break-all text-sehat-700 underline" href={`mailto:${email}`}>{email}</a> or use our <Link to="/contact" className="text-sehat-700 underline">contact form</Link>. Describe your request without attaching private medical or financial documents.</p>
    </article>
  </Container>;
}
