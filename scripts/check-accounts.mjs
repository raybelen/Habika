import { revisionFixture } from './check-collaboration.mjs'
import { checkTeam, teamFixture } from './check-team.mjs'
import { checkPlanner } from './check-planner.mjs'
import { checkNotes } from './check-notes.mjs'
import { checkManuscripts } from './check-manuscripts.mjs'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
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
let revision = 0
const timestamp = () => new Date(1700000000000 + ++revision).toISOString()
const tables = { projects: [], tasks: [], notes: [], research_references: [] }
const team = teamFixture(user.id,tables)
const collaboration = revisionFixture(tables)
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
  if (path.endsWith('/group_action') || path.endsWith('/consultation_action')) return reply(collaboration(path,data))
  if (path === '/rest/v1/rpc/team_action') return reply(team.request(data))
  const table = path.split('/').at(-1)
  if (path.startsWith('/rest/v1/') && Object.hasOwn(tables, table)) {
    const params = new URL(req.url, 'http://localhost').searchParams
    const rows = tables[table]
    if (req.method === 'POST') {
      const row = { owner_id:user.id, priority:'medium', updated_at: timestamp(), id: String(rows.length + 1), status: table === 'projects' ? 'idea' : 'todo', ...data }
      rows.unshift(row)
      return reply(row, 201)
    }
    const matches = rows.filter(row => {
      if (params.has('updated_at') && params.get('updated_at') !== 'eq.' + row.updated_at) return false
      if (params.has('id') && params.get('id') !== 'eq.' + row.id) return false
      if (params.has('project_id') && params.get('project_id') !== 'eq.' + row.project_id) return false
      if (params.has('priority') && params.get('priority') !== 'eq.' + row.priority) return false
      for (const date of params.getAll('due_date')) {
        if (!row.due_date || (date.startsWith('gte.') && row.due_date < date.slice(4)) ||
          (date.startsWith('lte.') && row.due_date > date.slice(4))) return false
      }
      const status = params.get('status')
      if (!status) return true
      if (status.startsWith('in.')) return status.includes(row.status)
      return status === 'eq.' + row.status || (status.startsWith('neq.') && status !== 'neq.' + row.status)
    })
    if (req.method === 'DELETE' && matches.length === 1) {
      rows.splice(rows.indexOf(matches[0]),1)
      return reply(matches[0])
    }
    if (req.method === 'PATCH') return matches.length === 1
      ? reply(Object.assign(matches[0], data, {updated_at: timestamp()}))
      : reply({message:'No matching row'}, 406)
    if (table === 'notes') {
      matches.sort((a,b) => (params.get('order')?.startsWith('is_pinned') && Number(b.is_pinned)-Number(a.is_pinned)) ||
        b.updated_at.localeCompare(a.updated_at))
    }
    res.setHeader('Content-Range', '0-0/' + matches.length)
    const offset = Number(params.get('offset') ?? 0)
    return reply(matches.slice(offset, offset + Number(params.get('limit') || matches.length)))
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

async function snapshot(page, name) {
  assert.equal(await page.locator('img:not(.brand img)').count(), 0)
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  assert.equal(width, page.viewportSize().width)
  if (process.env.HABIKA_SCREENSHOTS) {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: name + '.png', fullPage: true })
  }
}

async function checkNavigation(page) {
  const button = name => page.getByRole('button',{name,exact:true})
  const visit = async (name, key) => {
    await page.getByRole('navigation',{name:'Workspace'}).getByRole('link',{name,exact:true}).click()
    await page.waitForURL(url => url.searchParams.get('project') === '1' && url.searchParams.get('section') === key)
  }
  await visit('Tasks','tasks')
  await page.getByLabel('Task title').fill('Temporary task')
  await page.getByRole('combobox',{name:'Priority'}).selectOption('low')
  await button('Add task').click()
  await page.getByText('low priority').waitFor()
  await button('Edit task: Temporary task').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Task title').fill('Outline')
  await dialog.getByLabel('Details').fill('Draft the outline')
  await dialog.getByLabel('Due date').fill('2020-01-01')
  await dialog.getByRole('combobox',{name:'Priority'}).selectOption('high')
  await dialog.getByRole('combobox',{name:'Status'}).selectOption('in_progress')
  await button('Save task').click()
  await page.getByText('Draft the outline').waitFor()
  await page.getByRole('link',{name:'High',exact:true}).click()
  await page.waitForURL(/priority=high/)
  await page.getByText('1 of 3 tasks done').waitFor()
  assert.equal(await button('Complete Prepare interview questions').count(),0)
  await visit('Deadlines','deadlines')
  await page.getByText(/Overdue · Jan 1, 2020/).waitFor()
  assert.equal(await button('Complete Prepare interview questions').count(),0)
  await page.setViewportSize({width:320,height:700})
  await snapshot(page,'deadlines')
  await button('Edit task: Outline').click()
  await button('Delete task').click()
  await button('Back').click()
  await button('Delete task').click()
  await button('Confirm deletion').click()
  await page.getByText('No open tasks with due dates.').waitFor()
  await button('Open navigation').click()
  await snapshot(page,'drawer')
  await visit('Manuscripts','manuscripts')
  await page.getByText('Original drafts').waitFor()
  await button('Open navigation').click()
  await visit('Dashboard',null)
  await page.setViewportSize({width:1280,height:800})
  await page.reload({waitUntil:'networkidle'})
}

async function checkDashboard(page) {
  const button = name => page.getByRole('button', {name, exact:true})
  await page.getByText('Create project', {exact:true}).waitFor()
  await snapshot(page, 'empty')
  await page.getByLabel('Project title').fill('Campus Food Waste Study')
  await page.getByLabel('Target date').fill('2027-03-15')
  await button('Create project').click()
  await page.getByLabel('Task title').fill('Review related studies')
  await page.getByLabel('Due date').fill('2027-01-14')
  await button('Add task').click()
  await button('Complete Review related studies').waitFor()
  await page.getByLabel('Task title').fill('Prepare interview questions')
  await button('Add task').click()
  await button('Complete Prepare interview questions').waitFor()
  await button('Complete Review related studies').click()
  await page.getByText('1 of 2 tasks done').waitFor()
  tables.notes.push({ id: '1', project_id: '1', title: 'Adviser feedback', content:'Discuss sampling', is_pinned:false, updated_at:timestamp() })
  tables.research_references.push({ id: '1', project_id: '1', title: 'Food Waste Index', url: 'https://example.org' })
  await page.reload({waitUntil:'networkidle'})
  await page.getByText('Adviser feedback').waitFor()
  await page.getByRole('link', {name:'Food Waste Index'}).waitFor()
  await snapshot(page, 'project')
  for (const width of [320, 390, 768, 1024, 1280]) {
    await page.setViewportSize({width, height: 800})
    await snapshot(page, 'project-' + width)
  }
  await checkNavigation(page)
  await checkManuscripts(page, snapshot)
  const dialog = page.getByRole('dialog')
  await button('Edit project').click()
  await dialog.getByLabel('Project title').fill('Campus Food Waste Survey')
  await dialog.getByLabel('Description').fill('Compare lunch waste over five days.')
  await dialog.getByLabel('Project stage').selectOption('planning')
  await dialog.getByLabel('Start date').fill('2027-03-16')
  await button('Save changes').click()
  await dialog.getByText(/Target date must/).waitFor()
  assert.equal(tables.projects[0].status, 'idea')
  await dialog.getByLabel('Start date').fill('2027-01-15')
  await page.setViewportSize({width:320,height:800})
  assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth))
  await button('Save changes').click()
  await dialog.waitFor({state:'hidden'})
  await page.reload({waitUntil:'networkidle'})
  await page.getByText('Compare lunch waste over five days.').waitFor()
  await page.getByText('Planning', {exact:true}).waitFor()
  await page.getByText('Start Jan 15, 2027').waitFor()
  await button('Edit project').click()
  await button('Archive project').click()
  await button('Back').click()
  await button('Cancel').click()
  assert.equal(tables.projects[0].status, 'planning')
  await button('Edit project').click()
  await button('Archive project').click()
  await button('Confirm archive').click()
  await page.getByText('Archived projects (1)').click()
  await button('Restore project').click()
  await dialog.getByLabel('Project stage').selectOption('in_progress')
  await button('Restore').click()
  await page.getByText('1 of 2 tasks done').waitFor()
  await page.getByText('Adviser feedback').waitFor()
  await page.getByText('Food Waste Index').waitFor()
  await page.getByText('In progress', {exact:true}).waitFor()
  await button('Edit project').click()
  tables.projects[0].updated_at = timestamp()
  await dialog.getByLabel('Project title').fill('Stale title')
  await button('Save changes').click()
  await dialog.getByRole('alert').waitFor()
  assert.equal(tables.projects[0].title, 'Campus Food Waste Survey')
  await button('Cancel').click()
  await page.setViewportSize({width:1280,height:800})
  await page.getByText('Completed (1)').click()
  await button('Reopen Review related studies').click()
  await page.getByText('0 of 2 tasks done').waitFor()
  for (let i = 0; i < 8; i++) {
    tables.tasks.push({ project_id: '1', id: String(i + 3), title: 'Read study ' + i, status: 'todo' })
  }
  await page.getByText('Open (2)').click()
  await page.getByRole('link', {name: 'Next', exact:true}).click()
  await page.getByText('Page 2 of 2').waitFor()
  await button('Complete Read study 7').waitFor()
  await page.getByText('New project', {exact:true}).click()
  await page.getByLabel('Project title').fill('Second study')
  await button('Create project').click()
  await page.getByRole('heading',{name:'Second study'}).waitFor()
  await page.getByText('0 of 0 tasks done').waitFor()
  assert.equal(await page.getByText('Adviser feedback').count(), 0)
  await checkNotes(page, snapshot)
  await checkPlanner(page,snapshot,tables)
  await page.getByRole('link',{name:'Campus Food Waste Survey'}).click()
  await button('Complete Review related studies').waitFor()
  await checkTeam(page,team,snapshot)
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
  await visit('/')
  for (const width of [320, 390, 768, 1024, 1280]) {
    await page.setViewportSize({width, height: 800})
    await snapshot(page, 'home-' + width)
  }
  await page.getByLabel('New task').fill('Review proposal')
  await page.getByRole('button', {name: 'Add task'}).click()
  await page.getByText('2 of 6 done').waitFor()
  await page.getByRole('link', {name: /Notes Capture/}).click()
  await page.getByLabel('Project notes').waitFor()
  await page.getByRole('button', {name: 'Reset demo'}).click()
  await page.getByText('2 of 5 done').waitFor()
  await visit('/workspace')
  await checkPath('/sign-in')
  await snapshot(page, 'signin')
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
  await page.getByText(/Information Technology/).waitFor()
  await checkDashboard(page)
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
const production = process.argv.includes('--production')
let dir, app
let browser
let status = 1
try {
  if (production) {
    // Bind the build to this run's fixture without replacing the developer's .next or .env.local.
    mkdirSync('build', { recursive: true })
    dir = mkdtempSync(join(process.cwd(), 'build', 'production-test-'))
    for (const entry of ['package.json','tsconfig.json','next.config.ts','src','public']) {
      cpSync(entry, join(dir, entry), { recursive: true })
    }
    const cli = createRequire(import.meta.url).resolve('next/dist/bin/next')
    execFileSync(process.execPath, [cli, 'build'], { cwd: dir, stdio: 'inherit' })
  }
  app = next({ dir, dev: !production, hostname: '127.0.0.1', port: server.address().port })
  await app.prepare()
  server.on('request', app.getRequestHandler())
  browser = await chromium.launch({ channel: 'chrome' })
  const context = await browser.newContext({ timezoneId: process.env.HABIKA_TIMEZONE })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await check(page, origin)
  assert.deepEqual(errors, [], 'Uncaught browser errors: ' + errors.join('\n'))
  console.log('Account browser checks passed with local fixtures.')
  status = 0
} catch (error) {
  console.error(error)
} finally {
  await browser?.close()
  server.close()
  fixture.close()
  await app?.close()
  if (dir) rmSync(dir, {recursive:true, force:true, maxRetries:3})
  // Next's development watchers can otherwise keep the CLI process alive.
  process.exit(status)
}
