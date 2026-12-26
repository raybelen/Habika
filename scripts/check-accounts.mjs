import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import next from 'next'
import { chromium } from 'playwright-core'

// Isolate the browser workflow from hosted Auth, email and real profile data.
const user = {
  id: '00000000-0000-4000-8000-000000000001', email: 'student@example.invalid',
  role: 'authenticated', aud: 'authenticated', app_metadata: {}, user_metadata: {},
}
const profile = { id: user.id, full_name: null, school: null, year_level: null, program: null }
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const claims = { sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600, role: user.role }
const session = {
  access_token: [encode({ alg: 'HS256', typ: 'JWT' }), encode(claims), 'dGVzdA'].join('.'),
  refresh_token: 'fixture', token_type: 'bearer', expires_in: 3600, user,
}
let pending = false
let password
const fixture = createServer(async (req, res) => {
  let body = ''
  for await (const part of req) body += part
  const data = body ? JSON.parse(body) : {}
  function reply(obj, status = 200) {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(obj))
  }
  const path = new URL(req.url, 'http://localhost').pathname
  if (['/auth/v1/signup', '/auth/v1/recover'].includes(path) && data.email === 'limited@example.invalid') {
    return reply({message: 'Email rate limit exceeded', code: 'over_email_send_rate_limit'}, 429)
  }
  if (path === '/auth/v1/signup' && data.email === 'delivery@example.invalid') {
    return reply({message: 'Error sending confirmation email', code: 'unexpected_failure'}, 500)
  }
  switch (path) {
    case '/auth/v1/signup':
      password = data.password
      pending = Boolean(data.code_challenge)
      return reply(user)
    case '/auth/v1/recover':
      pending = Boolean(data.code_challenge)
      return reply({})
    case '/auth/v1/token':
      if (data.auth_code) {
        if (!pending || !data.code_verifier || data.auth_code !== 'sample') return reply({message: 'Invalid link'}, 400)
        pending = false
      } else if (data.password !== password) return reply({message: 'Invalid login'}, 400)
      return reply(session)
    case '/auth/v1/user':
      if (req.method === 'PUT') password = data.password
      return reply(user)
    case '/auth/v1/logout':
      return reply({})
    case '/rest/v1/profiles':
      if (req.method === 'PATCH') Object.assign(profile, data)
      return reply(profile)
    default:
      return reply({}, 404)
  }
})

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}

async function check(page, origin) {
  const visit = route => page.goto(origin + route, { waitUntil: 'networkidle' })
  const checkPath = route => page.waitForURL(origin + route)
  const fill = (key, value) => page.fill('[name=' + key + ']', value)
  const submit = () => page.locator('.accountForm .button').click()
  async function logout() {
    await page.getByText('Sign out', {exact: true}).click()
    await checkPath('/sign-in?notice=out')
  }
  page.setDefaultTimeout(15000)
  await visit('/workspace')
  await checkPath('/sign-in')
  await visit('/reset-password')
  await checkPath('/forgot-password?notice=expired')
  for (const route of ['/forgot-password', '/sign-up']) {
    await visit(route)
    await fill('email', 'limited@example.invalid')
    if (route === '/sign-up') {
      await fill('password', 'sample password')
      await fill('confirm', 'sample password')
    }
    await submit()
    await page.getByText(/email limit has been reached/).waitFor()
  }
  await visit('/sign-up')
  await fill('email', 'delivery@example.invalid')
  await fill('password', 'sample password')
  await fill('confirm', 'sample password')
  await submit()
  await page.getByText(/couldn’t send the email/).waitFor()
  await fill('email', user.email)
  await fill('password', 'sample password')
  await fill('confirm', 'mismatch')
  await submit()
  await page.getByText(/passwords don’t match/).waitFor()
  await fill('password', 'sample password')
  await fill('confirm', 'sample password')
  await submit()
  await checkPath('/sign-up?notice=sent')
  await page.getByText(/spam or junk/).waitFor()
  await visit('/?code=sample')
  await checkPath('/onboarding')
  await fill('full_name', 'A Student')
  await fill('year_level', '3')
  await submit()
  await checkPath('/workspace')
  await page.reload()
  await page.getByText('Welcome, A Student.').waitFor()
  await page.getByText('Edit profile').click()
  await fill('program', 'Information Technology')
  await submit()
  await page.getByText('Information Technology').waitFor()
  await logout()

  await visit('/sign-in')
  await fill('email', user.email)
  await fill('password', 'wrong')
  await submit()
  await page.getByText(/Check your email and password/).waitFor()
  await fill('password', 'sample password')
  await submit()
  await checkPath('/workspace')
  await logout()
  await page.setViewportSize({ width: 375, height: 812 })
  await visit('/forgot-password')
  await fill('email', user.email)
  await submit()
  await checkPath('/forgot-password?notice=sent')
  // A rejected retry must leave the already emailed recovery link usable.
  const verifier = async () => (await page.context().cookies()).find(
    cookie => cookie.name.endsWith('-auth-token-code-verifier')
  )?.value
  const original = await verifier()
  assert.ok(original)
  await visit('/forgot-password')
  await fill('email', 'limited@example.invalid')
  await submit()
  await page.getByText(/email limit has been reached/).waitFor()
  assert.ok(original === await verifier(), 'A failed retry replaced the verifier')
  await visit('/?code=sample')
  await checkPath('/reset-password')
  await fill('password', 'updated password')
  await fill('confirm', 'updated password')
  await submit()
  await checkPath('/workspace?notice=changed')
  assert.equal(password, 'updated password')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375)
  await logout()
  await visit('/?code=stale')
  await page.getByRole('alert').filter({ hasText: /couldn’t be verified|couldn’t finish/ }).waitFor()
  assert.equal(new URL(page.url()).pathname, '/sign-in')
}

process.env.NEXT_PUBLIC_SUPABASE_URL = await listen(fixture)
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fixture'
const server = createServer()
const origin = await listen(server)
const app = next({ dev: true, hostname: '127.0.0.1', port: server.address().port })
let browser
let status = 1
try {
  await app.prepare()
  server.on('request', app.getRequestHandler())
  browser = await chromium.launch({ channel: 'chrome' })
  await check(await browser.newPage(), origin)
  console.log('Account browser checks passed with local fixtures.')
  status = 0
} catch (error) {
  console.error(error)
} finally {
  await browser?.close()
  server.close()
  fixture.close()
  await app.close()
  // Next's development watchers can otherwise keep the CLI process alive.
  process.exit(status)
}
