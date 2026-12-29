// Fail the build before promotion. Only inspect metadata, never log connection details.
const { Client } = require('pg')
const env=process.env
async function verify(){
  if(!['production','preview'].includes(env.VERCEL_ENV)) return
  const production=env.VERCEL_ENV==='production'
  if(!env.JWT_SECRET || env.JWT_SECRET.length<32) throw Error('Session configuration')
  if(production && (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET_KEY || !env.SMTP_USER || !env.SMTP_PASS)) throw Error('Verification configuration')
  const url=new URL(env.DATABASE_URL)
  for(const k of ['ssl','sslmode','sslcert','sslkey','sslrootcert','uselibpqcompat'])url.searchParams.delete(k)
  const db=new Client({connectionString:url.href,connectionTimeoutMillis:8000,ssl:{rejectUnauthorized:true,ca:env.DATABASE_CA_PEM?.replace(/\\n/g,'\n') || (/\.supabase\.(co|com)$/.test(url.hostname) ? require('./src/supabase-ca.json').pem : undefined)}})
  try {
    await db.connect()
    await db.query('BEGIN READ ONLY')
    await db.query('SELECT id,role,password_hash FROM public.users LIMIT 0')
    if(production){
      await db.query('SELECT session_version,suspended_until FROM public.users LIMIT 0')
      for(const name of ['keys','sessions','events','control','alerts','limits','challenges']){
        const result=await db.query("SELECT has_table_privilege(current_user,$1,'SELECT') AND has_table_privilege(current_user,$1,'INSERT') AS ok",['public.security_'+name])
        if(!result.rows[0].ok)throw Error('Missing security grants')
      }
    }
    await db.query('ROLLBACK')
    console.log('Read-only release preflight passed')
  } finally {await db.end()}
}
verify().catch(e=>{
  const safe=['Session configuration','Verification configuration','Missing security grants']
  console.error('Preflight failed',safe.includes(e.message)?e.message:/^[A-Z0-9_]+$/.test(e.code||'')?e.code:'database configuration')
  process.exitCode=1
})
