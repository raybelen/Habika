'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

const field = (data: FormData, key: string) => String(data.get(key) ?? '').trim()
const emailLimit = 'The email limit has been reached. Check your inbox and spam folder for an earlier message, or try again later.'
const mailUnavailable = 'We couldn’t send the email. Please try again later.'
const unavailable = 'Habika could not connect. Please try again in a moment.'

export async function accountAction(step: string, _previous: string, data: FormData) {
  // Auth writes the verifier before sending email. Keep the previous link
  // usable if the mailer fails or a retry is rate-limited.
  const deferred = step === 'sign-up' || step === 'forgot-password' ? [] as Array<() => void> : undefined
  const client = await createClient({ deferred })
  const email = field(data, 'email')
  const password = String(data.get('password') ?? '')

  if (step === 'onboarding') {
    const { data: { user } } = await client.auth.getUser()
    if (!user) redirect('/sign-in')
    const full_name = field(data, 'full_name')
    const school = field(data, 'school')
    const program = field(data, 'program')
    const year = field(data, 'year_level')
    if (!full_name || full_name.length > 100) return 'Enter your name using up to 100 characters.'
    if (school.length > 150 || program.length > 150) return 'Use up to 150 characters per field.'
    if (year && !/^[1-9]\d?$/.test(year)) return 'Enter a year level between 1 and 99.'
    const { error } = await client.from('profiles').update({
      full_name, school: school || null, program: program || null, year_level: year ? Number(year) : null,
    }).eq('id', user.id).select('id').single()
    if (error) return 'We couldn’t save your profile. Please try again.'
    redirect('/workspace')
  }

  if (step !== 'reset-password' && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) {
    return 'Enter a valid email address.'
  }
  if (step === 'forgot-password') {
    const { error } = await client.auth.resetPasswordForEmail(email)
    if (error?.status === 429) return emailLimit
    if (error?.code === 'email_address_invalid') return 'Please check your email address.'
    if (error && (!error.status || error.status >= 500)) return mailUnavailable
    if (!error) deferred?.forEach(write => write())
    redirect('/forgot-password?notice=sent')
  }
  if (!password || password.length > 256) return 'Enter a password of up to 256 characters.'
  if (step === 'sign-in') {
    const { error } = await client.auth.signInWithPassword({ email, password })
    if (error?.code === 'email_not_confirmed') return 'Confirm your email before signing in.'
    if (error?.status === 429) return 'Too many attempts. Please try again later.'
    if (error) return !error.status || error.status >= 500 ? unavailable : 'Check your email and password and try again.'
    redirect('/workspace')
  }
  if (password.length < 8) return 'Use at least 8 characters.'
  if (password !== data.get('confirm')) return 'Your passwords don’t match.'
  if (step === 'sign-up') {
    const { data: result, error } = await client.auth.signUp({ email, password })
    if (error && (!error.status || error.status >= 500)) return mailUnavailable
    if (error?.code === 'weak_password') return 'Choose a stronger password.'
    if (error?.status === 429) return emailLimit
    if (error && error.code !== 'user_already_exists') return 'Account creation failed. Check your email address and try again later.'
    if (!error) deferred?.forEach(write => write())
    redirect(result.session ? '/workspace' : '/sign-up?notice=sent')
  }
  if (step === 'reset-password') {
    const { data: { user } } = await client.auth.getUser()
    if (!user) redirect('/forgot-password?notice=expired')
    const { error } = await client.auth.updateUser({ password })
    if (error) return 'Couldn’t change your password. Try a different password or request a new link.'
    redirect('/workspace?notice=changed')
  }
  return 'Unknown account action.'
}

export async function signOut() {
  const client = await createClient()
  const { error } = await client.auth.signOut({ scope: 'local' })
  if (error) redirect('/workspace?notice=retry')
  redirect('/sign-in?notice=out')
}
