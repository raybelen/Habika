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
const { error } = await client.from('habika_connection_probe').select('*')
  .limit(0).abortSignal(AbortSignal.timeout(15000))
// An empty schema has no probe table. PostgREST still confirms the request reached it.
if (error && error.code !== 'PGRST205') throw new Error(error.message)
console.log(error ? 'Data API reachable (probe table absent as expected)' : 'Data API reachable')
