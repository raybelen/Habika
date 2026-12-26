import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  const url = request.nextUrl
  if (url.pathname === '/') {
    // Default Supabase email templates return to the project's Site URL.
    if (!url.searchParams.has('code') && !url.searchParams.has('error')) return NextResponse.next()
    const callback = url.clone()
    callback.pathname = '/auth/callback'
    return NextResponse.rewrite(callback)
  }

  let response = NextResponse.next({ request })
  const client = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        for (const { name, value } of values) request.cookies.set(name, value)
        const next = NextResponse.next({ request })
        for (const cookie of response.cookies.getAll()) next.cookies.set(cookie)
        for (const { name, value, options } of values) next.cookies.set(name, value, options)
        for (const [key, value] of Object.entries(headers)) next.headers.set(key, value)
        response = next
      },
    } },
  )
  await client.auth.getClaims()
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}

export const config = {
  matcher: ['/', '/sign-in', '/sign-up', '/forgot-password', '/reset-password', '/onboarding', '/workspace'],
}
