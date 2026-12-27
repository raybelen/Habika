'use server'

import { revalidatePath } from 'next/cache'
import { priorities, statuses } from './task'
import { stages } from './project'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

const value = (data: FormData, key: string) => String(data.get(key) ?? '').trim()

async function student() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) redirect('/sign-in')
  const { data, error } = await client.from('profiles').select('full_name').eq('id', user.id).single()
  if (error) return null
  if (!data.full_name?.trim()) redirect('/onboarding')
  return client
}

function validateFields(title: string, ...dates: string[]) {
  if (!title || title.length > 150) return 'Enter a title of up to 150 characters.'
  for (const date of dates) {
    if (date && (date.startsWith('0000-') || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date)) return 'Enter a valid date.'
  }
}

export async function addItem(projectId: string | null, data: FormData) {
  const title = value(data, 'title')
  const date = value(data, 'date')
  const errorMessage = validateFields(title, date)
  if (errorMessage) return errorMessage
  const client = await student()
  if (!client) return 'Couldn’t load your profile. Try again.'

  if (projectId === null) {
    // owner_id defaults to the authenticated user. RLS also checks ownership.
    const { data: project, error } = await client.from('projects')
      .insert({ title, target_date: date || null }).select('id').single()
    if (error) return 'Couldn’t create the project. Try again.'
    revalidatePath('/workspace')
    redirect('/workspace?project=' + project.id)
  }
  const priority = value(data,'priority') || 'medium'
  if (!priorities.some(p => p === priority)) return 'Choose a valid priority.'
  const { error } = await client.from('tasks')
    .insert({ project_id: projectId, title, priority, due_date: date || null })
  if (error) return 'Couldn’t add the task. Check your project and try again.'
  revalidatePath('/workspace')
  return ''
}

export async function setCompletion(taskId: string, done: boolean) {
  const client = await student()
  if (!client) return 'Couldn’t load your profile.'
  const { error } = await client.from('tasks').update({ status: done ? 'done' : 'todo' })
    .eq('id', taskId).select('id').single()
  if (error) return 'Couldn’t update the task. Try again.'
  revalidatePath('/workspace')
  return ''
}

export async function updateProject(id: string, version: string, data: FormData) {
  const archive = value(data, 'intent') === 'archive'
  const title = value(data, 'title')
  const description = value(data, 'description')
  const status = value(data, 'status')
  const start = value(data, 'start_date')
  const target = value(data, 'target_date')
  if (!archive) {
    const message = validateFields(title, start, target)
    if (message) return message
    if (start && target && target < start) return 'Target date must be on or after the start date.'
    if (!Object.hasOwn(stages, status)) return 'Choose a project stage.'
    if (description.length > 5000) return 'Keep the description within 5,000 characters.'
  }

  const client = await student()
  if (!client) return 'Couldn’t load your profile. Try again.'
  const changes = archive ? { status: 'archived' } : {
    title, description: description || null, status, start_date: start || null, target_date: target || null,
  }
  // RLS scopes the update to the student. A stale editor must not overwrite newer changes.
  const { error } = await client.from('projects').update(changes)
    .eq('id', id).eq('updated_at', version).select('id').single()
  if (error) return 'Couldn’t save this project. Reload the page to check for changes and try again.'
  revalidatePath('/workspace')
  redirect(archive ? '/workspace' : '/workspace?project=' + id)
}

export async function editTask(id: string, project: string, version: string, form: FormData) {
  const remove = value(form,'intent') === 'remove'
  const title = value(form,'title')
  const date = value(form,'date')
  const status = value(form,'status')
  const priority = value(form,'priority')
  const description = value(form,'description')
  if (!remove) {
    const invalid = validateFields(title,date)
    if (invalid) return invalid
    if (!Object.hasOwn(statuses,status) || !priorities.some(p => p === priority)) return 'Choose a valid status and priority.'
    if (description.length > 5000) return 'Keep task details within 5,000 characters.'
  }
  const client = await student()
  if (!client) return 'Couldn’t load your profile.'
  const tasks = client.from('tasks')
  const query = remove ? tasks.delete() : tasks.update({
    title, description: description || null, status, priority, due_date:date || null,
  })
  const { error } = await query.eq('project_id',project).eq('id',id).eq('updated_at',version).select('id').single()
  if (error) return 'Couldn’t change this task. Reload to check for newer edits and try again.'
  revalidatePath('/workspace')
  return ''
}

export async function changeNote(project: string, id: string | null, version: string, form: FormData) {
  const intent = value(form,'intent')
  const client = await student()
  if (!client) return 'Couldn’t load your profile.'
  const notes = client.from('notes')
  const pinned = form.get('pinned') === 'on'
  const title = value(form,'title')
  const content = String(form.get('content') ?? '')
  if (intent === 'save') {
    const invalid = validateFields(title)
    if (invalid) return invalid
    if (content.length > 50000) return 'Keep your note within 50,000 characters.'
  } else if (!id || !['pin','delete'].includes(intent)) {
    return 'Choose a valid note action.'
  }
  const changes = {title,content,is_pinned:pinned}
  if (!id) {
    const {error} = await notes.insert({...changes,project_id:project})
    if (error) return 'Couldn’t create the note. Please try again.'
  } else {
    const query = intent === 'delete' ? notes.delete() :
      notes.update(intent === 'pin' ? {is_pinned:pinned} : changes)
    const {error} = await query.eq('id',id).eq('project_id',project)
      .eq('updated_at',version).select('id').single()
    if (error) return 'This note may have changed. Copy any edits, then reload and try again.'
  }
  revalidatePath('/workspace')
  return ''
}

export async function teamAction(op:string, project:string, item:string|null=null, person:string|null=null, detail:string|null=null) {
  const client = await student()
  if (!client) return 'Couldn’t load your profile.'
  if (!['invite','accept','decline','cancel','remove','leave','assign','status'].includes(op)) return 'Invalid team action.'
  const {error} = await client.rpc('team_action',{op,project,item,person,detail})
  if (error) return op === 'invite' ? 'Check the email address. You can’t invite yourself or an existing member.' :
    'This action is unavailable. Refresh to check your access and try again.'
  revalidatePath('/workspace')
  if (op === 'accept') redirect('/workspace?section=team&project='+project)
  if (op === 'leave') redirect('/workspace?section=team')
  return ''
}

export async function collaborationAction(op:string,project:string|null,form:FormData) {
  const client = await student()
  if (!client) return 'Couldn’t load your profile.'
  const get = (name:string)=>value(form,name)
  const person = get('person')
  const date = get('date')
  const details:Record<string,unknown> = {}
  let rpc = 'group_action'
  switch (op) {
    case 'request':
      details.code=get('code')
      break
    case 'generate': case 'disable': break
    case 'approve': case 'deny':
      details.person=person
      break
    case 'role':
      details.person=person
      details.role=get('role')
      details.duties=get('duties')
      if (!details.role && details.duties) return 'Enter a role or clear both fields.'
      break
    case 'review':
      details.person=person
      details.score=get('score')
      details.feedback=get('feedback')
      break
    case 'record': {
      rpc='consultation_action'
      const items=get('items').split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
      if (!date || validateFields(get('adviser'),date)) return 'Enter the adviser’s name and a valid date.'
      if (!items.length || items.length>30 || items.some(item=>item.length>2000)) return 'Enter 1 to 30 recommendations, each up to 2,000 characters.'
      Object.assign(details,{adviser:get('adviser'),date,items})
      break
    }
    case 'convert': {
      rpc='consultation_action'
      const issue=validateFields(get('title'),date)
      if (issue) return issue
      Object.assign(details,{id:get('id'),title:get('title'),assignee:person,due:date||null})
      break
    }
    default: return 'Unsupported action.'
  }
  const {error}=await client.rpc(rpc,{op,project,details})
  if (error) return op==='request'?'Check your code and verified email. Existing members cannot join again.':
    'Couldn’t save this change. Refresh to check project access and try again.'
  revalidatePath('/workspace')
  return ''
}
