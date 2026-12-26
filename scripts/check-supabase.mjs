import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
if (!url || !key?.startsWith('sb_publishable_')) {
  throw new Error('Set the Supabase URL and publishable key in .env.local')
}

const response = await fetch(new URL('/auth/v1/settings', url), {
  headers: { apikey: key },
  signal: AbortSignal.timeout(15000),
  redirect: 'error',
})
if (!response.ok) throw new Error('Auth returned HTTP ' + response.status)
await response.json()
console.log('Auth settings accessible')

const client = createClient(url, key)
for (const table of ['profiles', 'projects', 'tasks', 'notes', 'research_references']) {
  const { status, error } = await client.from(table).select('id')
    .limit(0).abortSignal(AbortSignal.timeout(15000))
  if (status !== 401 || error?.code !== '42501') {
    throw new Error(`Expected anonymous access denial for ${table}, got HTTP ${status} (${error?.code ?? 'no error'})`)
  }
  console.log(`${table}: anonymous reads denied`)
}
