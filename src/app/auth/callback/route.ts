import { createClient } from '@/lib/supabase/server'
import type { NextRequest } from 'next/server'

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')
  let destination = '/sign-in?notice=expired'
  if (code) {
    const client = await createClient()
    let recovery = false
    const { data: { subscription } } = client.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') recovery = true
    })
    const { error } = await client.auth.exchangeCodeForSession(code)
    subscription.unsubscribe()
    if (error?.code === 'bad_code_verifier' || error?.name === 'AuthPKCECodeVerifierMissingError') {
      destination = '/sign-in?notice=browser'
    }
    if (!error) destination = recovery ? '/reset-password' : '/workspace'
  }

  return new Response(null, {
    status: 303,
    headers: { Location: destination, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' },
  })
}
