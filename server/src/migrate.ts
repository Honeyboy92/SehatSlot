import fs from 'fs';
import path from 'path';
import { strongPassword, hashPassword } from './passwords';
import { pool, q, q1, tx } from './db';
import { env } from './env';
import { DEFAULT_SETTINGS } from './settings';

export async function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  // One transaction + transaction-level advisory lock: concurrent cold starts apply the schema one at a time
  // (works with Supabase's transaction pooler, unlike session-level locks).
  await tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(727001)');
    await c.query(sql);
  });

  // Default settings (never overwrite values the founder already changed)
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    await q('INSERT INTO settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING', [k, v]);
  }

  // Copy that still advertised government hospitals: SehatSlot launches with private hospitals and clinics only.
  await q(
    `UPDATE settings SET value=$2 WHERE key='hero_subtitle' AND value=$1`,
    [
      'SehatSlot makes hospital appointments, doctor availability and token management simple across Karachi — for government and private hospitals.',
      DEFAULT_SETTINGS.hero_subtitle,
    ]
  );

  // Default subscription plans (founder can edit prices, discounts and duration)
  const plans = [
    ['Bronze', 500, 10, 30, 'Discounted appointment token pricing|Email reminders for upcoming appointments'],
    ['Silver', 1200, 20, 90, 'Better token discounts|Priority support|Everything in Bronze'],
    ['Gold', 2000, 30, 180, 'Maximum token discounts|Premium priority support|Everything in Silver'],
  ];
  for (const [name, price, disc, days, benefits] of plans) {
    await q(
      'INSERT INTO subscription_plans (name, price, discount_percent, duration_days, benefits) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (name) DO NOTHING',
      [name, price, disc, days, benefits]
    );
  }

  // First founder account
  const founder = await q1('SELECT id FROM users WHERE role = $1 LIMIT 1', ['founder']);
  if (!founder) {
    if (!env.founderEmail || !strongPassword.safeParse(env.founderPassword).success) {
      console.warn('! No founder account exists. Set FOUNDER_EMAIL and FOUNDER_PASSWORD (12+ chars) in server/.env and run migrate again.');
    } else {
      const hash = await hashPassword(env.founderPassword);
      await q('INSERT INTO users (role, full_name, email, password_hash) VALUES ($1,$2,$3,$4) ON CONFLICT (email) DO NOTHING', [
        'founder',
        env.founderName,
        env.founderEmail.toLowerCase(),
        hash,
      ]);
      console.log('Founder account created');
    }
  }
  console.log('Migration complete.');
}

if (require.main === module) {
  migrate()
    .then(() => pool.end())
    .catch((e) => {
      console.error('Migration failed');
      process.exit(1);
    });
}
