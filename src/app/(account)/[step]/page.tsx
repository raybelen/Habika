import Link from 'next/link'
import Image from 'next/image'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { signOut } from '../actions'
import { AccountForm, type Profile } from '../form'
import '../account.css'

const titles = {
  'sign-up': 'Create an account',
  'sign-in': 'Welcome back',
  'forgot-password': 'Reset your password',
  'reset-password': 'Choose a new password',
  onboarding: 'Your student profile',
  workspace: 'Your workspace',
}
type Step = keyof typeof titles
type Props = { params: Promise<{step: string}>, searchParams: Promise<{notice?: string}> }

function isStep(value: string): value is Step {
  return Object.hasOwn(titles, value)
}

export async function generateMetadata({ params }: Props) {
  const { step } = await params
  if (!isStep(step)) notFound()
  return { title: titles[step] + ' — Habika', robots: { index: false } }
}

export default async function Account({ params, searchParams }: Props) {
  const { step } = await params
  if (!isStep(step)) notFound()
  const { notice } = await searchParams
  const client = await createClient({ readOnly: true })
  const { data: { user } } = await client.auth.getUser()
  const protectedPage = ['onboarding', 'workspace', 'reset-password'].includes(step)
  if (protectedPage && !user) redirect(step === 'reset-password' ? '/forgot-password?notice=expired' : '/sign-in')
  if (!protectedPage && user) redirect('/workspace')

  let profile: Profile | undefined
  if (user && (step === 'workspace' || step === 'onboarding')) {
    const { data, error } = await client.from('profiles')
      .select('full_name,school,program,year_level').eq('id', user.id).single()
    if (!error) profile = data
    if (step === 'workspace' && profile && !profile.full_name?.trim()) redirect('/onboarding')
  }

  const sent = notice === 'sent' && (step === 'sign-up' || step === 'forgot-password')
  const missing = (step === 'workspace' || step === 'onboarding') && !profile
  return <div className="account">
    <header className="wrap header">
      <Link className="brand" href="/"><Image src="/icon.svg" alt="" width={42} height={39}/>Habika</Link>
      {user ? <form action={signOut}><button className="outline button">Sign out</button></form>
        : <Link href="/#demo">Explore the demo</Link>}
    </header>
    <main className="wrap">
      <section>
        <div className="eyebrow">{user ? 'Student workspace' : 'Student access'}</div>
        <h1>{sent ? 'Check your inbox' : titles[step]}</h1>
        {notice === 'browser' && <p role="alert">This browser couldn’t finish the email request. If you just confirmed your address, sign in below. For password recovery, <Link href="/forgot-password">request a new link</Link> and open it in this browser.</p>}
        {notice === 'expired' && <p role="alert">This link couldn’t be verified. Request a new link and open it in the same browser.</p>}
        {notice === 'out' && <p role="status">You’re signed out.</p>}
        {notice === 'retry' && <p role="alert">Sign-out failed. Please try again.</p>}
        {notice === 'changed' && <p role="status">Your password has been updated.</p>}
        {missing ? <p role="alert">We couldn’t load your profile. <Link href="/workspace">Try again</Link></p>
          : sent ? <>
            <p>{step === 'sign-up' ? 'If your address is new, look for “Confirm your email address” from Habika.' :
              'If you have an account, look for a password reset email from Habika.'}</p>
            <p>Check your spam or junk folder too. Open the latest link in this browser.</p>
            <p><Link href="/sign-in">Sign in</Link> or <Link href={`/${step}`}>try again</Link></p>
          </> : step === 'workspace' ? <>
            <p>Welcome, {profile?.full_name}.</p>
            <dl>{[
              ['Email', user?.email], ['School', profile?.school], ['Program', profile?.program], ['Year level', profile?.year_level],
            ].map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            <Link href="/onboarding">Edit profile</Link>
            <p>Personal project tools are in development. You can <Link href="/#demo">try the sample project</Link> without changing your profile.</p>
          </> : <>
            {step === 'onboarding' && <p>Tell us how to address you. You can edit these details later.</p>}
            {step === 'forgot-password' && <p>Enter the email address you used to join Habika.</p>}
            <AccountForm step={step} profile={profile} />
            {step === 'sign-up' && <p>Already have an account? <Link href="/sign-in">Sign in</Link></p>}
            {step === 'sign-in' && <p>New to Habika? <Link href="/sign-up">Create an account</Link></p>}
            {step === 'forgot-password' && <p><Link href="/sign-in">Back to sign in</Link></p>}
            {step === 'onboarding' && profile?.full_name && <p><Link href="/workspace">Cancel</Link></p>}
          </>}
      </section>
      <Image loading="eager" className="campus" src="/campus.png" alt="" width={1536} height={1024} sizes="(max-width: 760px) 85vw, 43vw"/>
    </main>
  </div>
}
