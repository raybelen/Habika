'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { accountAction } from './actions'

export type Profile = {
  full_name: string | null
  school: string | null
  program: string | null
  year_level: number | null
}

const labels = {
  'sign-in': 'Sign in',
  'sign-up': 'Create account',
  'forgot-password': 'Send reset link',
  'reset-password': 'Save new password',
  onboarding: 'Save profile',
}

export function AccountForm({ step, profile }: { step: keyof typeof labels, profile?: Profile }) {
  const [error, action, pending] = useActionState(accountAction.bind(null, step), '')
  const [visible, show] = useState(false)
  const [email, setEmail] = useState('')
  const [fields, setFields] = useState({
    full_name: profile?.full_name ?? '', school: profile?.school ?? '',
    program: profile?.program ?? '', year_level: String(profile?.year_level ?? ''),
  })
  const newPassword = step === 'sign-up' || step === 'reset-password'
  return <form action={action} className="accountForm">
    {step === 'onboarding' ? <>
      {(['full_name', 'school', 'program', 'year_level'] as const).map((key, i) =>
        <label key={key}>{['Full name', 'College or university', 'Program', 'Year level'][i]}
          {i > 0 && <small>Optional</small>}
          <input name={key} value={fields[key]} required={!i}
            onChange={event => setFields({...fields, [key]: event.target.value})}
            autoComplete={['name', 'organization', 'off', 'off'][i]}
            {...(key === 'year_level' ? {type: 'number', min: 1, max: 99} : {maxLength: i ? 150 : 100})} />
        </label>)}
    </> : <>
      {step !== 'reset-password' && <label>Email address
        <input type="email" name="email" autoComplete="email" required maxLength={254}
          value={email} onChange={e => setEmail(e.target.value)} />
      </label>}
      {step !== 'forgot-password' && <>
        <div className="password">
          <label>{step === 'reset-password' ? 'New password' : 'Password'}
            {newPassword && <small>8+ characters</small>}
            <input name="password" required minLength={newPassword ? 8 : 1} maxLength={256}
              type={visible ? 'text' : 'password'} autoComplete={newPassword ? 'new-password' : 'current-password'} />
          </label>
          <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => show(!visible)}>
            {visible ? <EyeOff size={19}/> : <Eye size={19}/>}
          </button>
        </div>
        {newPassword && <label>Confirm password
          <input name="confirm" required type={visible ? 'text' : 'password'} autoComplete="new-password" maxLength={256} />
        </label>}
        {step === 'sign-in' && <Link href="/forgot-password">Forgot your password?</Link>}
      </>}
    </>}
    {error && <p role="alert">{error}</p>}
    <button className="button" disabled={pending}>{pending ? 'Please wait…' : labels[step]} <ArrowRight size={18}/></button>
  </form>
}
