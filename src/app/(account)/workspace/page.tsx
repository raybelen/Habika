import Link from 'next/link'
import { Brand } from '@/app/brand'
import { CalendarDays, Plus, UserRound } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { signOut } from '../actions'
import { QuickAdd, TaskToggle } from './controls'
import { Notebook, type Note } from './notebook'
import { Manuscripts } from './manuscripts'
import { ProjectEditor } from './project-editor'
import { stages, type Project } from './project'
import { WeeklyPlanner } from './weekly-planner'
import { Consultations, type Meeting } from './consultations'
import type { GroupData } from './group'
import { AssignedStatus, Team, type Board } from './team'
import type { SharedTask } from './team-progress'
import { Sidebar } from './sidebar'
import { TaskEditor, Deadline } from './task-editor'
import { priorities, type Task } from './task'
import './workspace.css'

export const metadata = { title: 'My dashboard — Habika', robots: { index: false } }

const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })

function Retry() {
  return <p role="alert">We couldn’t load your workspace. <Link href="/workspace">Try again</Link></p>
}

type Props = { searchParams: Promise<{ project?: string, notice?: string, view?: string, page?: string, section?:string, priority?:string, note?:string, week?:string }> }

export default async function Workspace({searchParams}: Props) {
  const client = await createClient({readOnly: true})
  const { data: {user} } = await client.auth.getUser()
  if (!user) redirect('/sign-in')
  const { project, notice, view, page, section:requested, priority, note, week } = await searchParams
  const [profile, projects, team] = await Promise.all([
    client.from('profiles').select('full_name,school,program,year_level').eq('id', user.id).single(),
    client.from('projects').select('id,owner_id,title,description,status,start_date,target_date,updated_at')
      .order('created_at', { ascending: false }),
    client.rpc('team_action',{op:'read'}),
  ])
  const student = profile.data
  if (student && !student.full_name?.trim()) redirect('/onboarding')
  const board = team.data as Board | null
  const all: Project[] = (projects.data ?? []).map(p=>({...p,shared:p.owner_id!==user.id}))
  const list = all.filter(item => item.status !== 'archived')
  const archived = all.filter(item => item.status === 'archived')
  const selected = list.find(p => p.id === project) ?? list[0]

  const section = requested === 'team' ? 'team' : selected && requested && ['planner','consultations','tasks','deadlines','notes','manuscripts'].includes(requested) ? requested : ''
  const title = {team:'Team', consultations:'Consultations & revisions', planner:'Weekly planner', tasks:'Tasks', deadlines:'Deadlines', notes:'Notes & brainstorming', manuscripts:'Manuscripts'}[section]

  return <div className="dashboard wrap">
    <Sidebar invites={board?.incoming.length ?? 0} projects={list.map(({id,title,shared})=>({id,title,shared}))} current={selected?.id} section={section}/>
    <header className="header">
      <Brand />
      <Link href="/onboarding" className="profileLink"><UserRound size={18}/>Edit profile</Link>
      <form action={signOut}><button className="button outline">Sign out</button></form>
    </header>
    <main>
      {notice === 'retry' && <p role="alert">Sign-out failed. Please try again.</p>}
      {notice === 'changed' && <p role="status">Your password has been updated.</p>}
      {!student || projects.error ? <Retry/> : <>
        {title ? <div className="sectionTitle"><h1>{title}</h1></div> : <div className="welcome">
          <p className="eyebrow">Personal dashboard</p>
          <h1>Welcome, <em>{student.full_name}.</em></h1>
          <p>{[student.program, student.year_level && 'Year ' + student.year_level, student.school]
            .filter(Boolean).join(' · ') || user.email}</p>
        </div>}
        {!section && archived.length > 0 && <details className="archiveList" key={archived.length}>
          <summary>Archived projects ({archived.length})</summary>
          {archived.map(item => <div key={item.id}>
            <strong>{item.title}</strong>
            <ProjectEditor project={item}/>
          </div>)}
        </details>}
        {!section && !!board?.incoming.length && <p role="status"><Link href="/workspace?section=team">Review project invitations ({board.incoming.length})</Link></p>}
        {section === 'team' ? board ?
          <TeamPage key={selected?.id} client={client} project={selected} user={user.id} board={board}/> : <Retry/> :
        !selected ? <>
          <section className="firstProject">
            <div>
              <h2>{archived.length ? 'Start a new' : 'Start your first'} <em>project.</em></h2>
              <p>A working title is enough. Choose a target date if you already have one.</p>
            </div>
            <QuickAdd/>
          </section>
          <div className="demoHint">Want to look around first? <Link href="/#demo">Try the sample project</Link></div>
        </> : <>
          {!section && <div className="projectBar">
            <strong>{selected.shared ? 'Shared with you' : list.length === 1 ? 'My project' : 'Selected project'}</strong>
            <details key={selected.id}>
              <summary><Plus size={17}/>New project</summary>
              <QuickAdd/>
            </details>
          </div>}
          {section === 'consultations' ? board ?
            <ConsultationPage key={selected.id} project={selected} client={client} user={user.id} board={board}/> : <Retry/> :
          section === 'planner' ?
            <WeeklyPlanner client={client} projects={list} selected={selected.id} week={week}/> :
            <Overview user={user.id} people={board?.people.filter(m=>m.project===selected.id) ?? []} note={note} section={section} priority={priority} key={selected.id} client={client} project={selected} view={view} page={Number(page)}/>}
        </>}
      </>}
    </main>
  </div>
}

const pageSize = 8

async function Overview({ user, people, client, project, view, page, section, priority, note }: {
  client: Awaited<ReturnType<typeof createClient>>, user:string, people:Board['people'], project: Project, view?: string, page: number, section:string, priority?:string, note?:string
}) {
  const deadlines = section === 'deadlines'
  const done = !deadlines && view === 'done'
  const filter = section === 'tasks' && priorities.find(p => p === priority)
  const base = '/workspace?project=' + project.id + (section ? '&section='+section : '')
  const current = Number.isSafeInteger(page) && page > 0 && page <= 100000 ? page : 1
  const offset = (current - 1) * pageSize
  const tab = base + (done ? '&view=done' : '')
  const path = tab + (filter ? '&priority='+filter : '')
  const tasks = client.from('tasks').select('id,title,description,status,priority,due_date,updated_at,assignee_id', {count:'exact'})
    .eq('project_id', project.id).range(offset, offset + pageSize - 1)
  if (deadlines) tasks.not('due_date','is',null)
  if (filter) tasks.eq('priority',filter)
  const [items, other, notes, sources, unfiltered] = await Promise.all([
    done ? tasks.eq('status','done').order('completed_at',{ascending:false}).order('id')
      : tasks.neq('status','done').order('due_date',{nullsFirst:false}).order('created_at').order('id'),
    client.from('tasks').select('id',{count:'exact', head:true}).eq('project_id',project.id)
      .in('status', done ? ['todo','in_progress'] : ['done']),
    section ? {data:[],count:0} : client.from('notes').select('id,title',{count:'exact'}).eq('project_id',project.id)
      .order('updated_at',{ascending:false}).limit(3),
    section ? {data:[],count:0} : client.from('research_references').select('id,title,url',{count:'exact'}).eq('project_id',project.id)
      .order('created_at',{ascending:false}).limit(3),
    deadlines || filter ? client.from('tasks').select('id',{count:'exact',head:true})
      .eq('project_id',project.id).in('status',done ? ['done'] : ['todo','in_progress']) : null,
  ])
  if (items.status === 416 && current > 1) redirect(path)
  if (unfiltered?.error || !items.data || !notes.data || !sources.data || other.error) return <Retry/>
  const count = unfiltered?.count ?? items.count
  const completed = (done ? count : other.count) ?? 0
  const open = (done ? other.count : count) ?? 0
  const total = open + completed
  const pages = Math.max(1, Math.ceil((items.count ?? 0) / pageSize))
  if (current > pages) redirect(path + '&page=' + pages)
  return <section className="overview">
    <div className="projectHeading">
      <div>
        <p className="eyebrow">{stages[project.status]}</p>
        <h2>{project.title}</h2>
        {project.description && <p className="projectDescription">{project.description}</p>}
        <div className="projectMeta">
          {project.start_date && <span className="target"><CalendarDays size={16}/>Start {dateFormat.format(new Date(project.start_date))}</span>}
          {project.target_date && <span className="target"><CalendarDays size={16}/>Target {dateFormat.format(new Date(project.target_date))}</span>}
          {project.shared ? <Link href={'/workspace?project='+project.id+'&section=team'}>Team access</Link> : <ProjectEditor project={project}/>}
        </div>
      </div>
      <div className="completion" aria-live="polite">
        <span>{completed} of {total} tasks done</span>
        <b>{total ? Math.round(completed / total * 100) : 0}%</b>
        <progress aria-label="Task completion" value={completed} max={total || 1}/>
      </div>
    </div>
    <div hidden={!!section && section !== 'manuscripts'}>
      <Manuscripts readOnly={project.shared} project={project.id} dedicated={section === 'manuscripts'}/>
    </div>
    {section === 'notes' && <ProjectNotes readOnly={project.shared} client={client} project={project.id} initial={note}/>}
    {section !== 'notes' && section !== 'manuscripts' && <div className={section ? 'columns fullTasks' : 'columns'}>
      <section>
        {deadlines ? <h3>Open tasks with deadlines</h3> : <>
        {!section && <h3>Tasks</h3>}
        <div className="taskFilters">
          <Link href={base} scroll={false} aria-current={!done ? 'page' : undefined}>Open ({open})</Link>
          <Link href={base + '&view=done'} scroll={false} aria-current={done ? 'page' : undefined}>Completed ({completed})</Link>
        </div>
        {section === 'tasks' && <div className="priorityLinks" role="group" aria-label="Filter by priority">
          <Link scroll={false} href={tab} aria-current={!filter ? 'page' : undefined}>All priorities</Link>
          {priorities.map(p=><Link key={p} scroll={false} href={tab+'&priority='+p} aria-current={filter === p ? 'page' : undefined}>
            {p[0].toUpperCase()+p.slice(1)}
          </Link>)}
        </div>}
        </>}
        {!items.data.length && <p>{deadlines ? 'No open tasks with due dates.' : filter ? 'No tasks at this priority.' : done ? 'No completed tasks yet.' : total ? 'All tasks complete.' : project.shared ? 'No tasks yet.' : 'Add a first step for this project.'}</p>}
        {(items.data as Task[]).map(item => <div className="taskLine" key={item.id}>
          <div className="taskText">
            {project.shared ? <strong>{item.title}</strong> : <TaskToggle id={item.id} title={item.title} done={done}/>}
            {section && item.description && <p>{item.description}</p>}
            <div className="taskBadges">
              {item.assignee_id && <small>{people.find(m=>m.id===item.assignee_id)?.name}</small>}
              {item.status === 'in_progress' && <small>In progress</small>}
              {item.priority && (section || item.priority !== 'medium') && <small className={item.priority}>{item.priority} priority</small>}
            </div>
          </div>
          {item.due_date && <Deadline due={item.due_date} done={done}/>}
          {project.shared ? item.assignee_id === user &&
            <AssignedStatus project={project.id} id={item.id} title={item.title} status={item.status}/> :
            <TaskEditor key={item.updated_at} task={item} project={project.id}/>}
        </div>)}
        {pages > 1 && <div className="taskPages">
          {current > 1 && <Link scroll={false} href={path + '&page=' + (current - 1)}>Previous</Link>}
          <small>Page {current} of {pages}</small>
          {current < pages && <Link scroll={false} href={path + '&page=' + (current + 1)}>Next</Link>}
        </div>}
        {!project.shared && !done && !deadlines && !filter && <QuickAdd projectId={project.id} withPriority={section === 'tasks'}/>}
        {deadlines && <Link className="manageTasks" href={'/workspace?project='+project.id+'&section=tasks'}>Manage all tasks</Link>}
      </section>
      {!section && <aside>
        <h3><Link href={base+'&section=notes'}>Notes</Link> <small>{notes.count}</small></h3>
        {notes.data.length ? notes.data.map(item => <p key={item.id}><Link href={base+'&section=notes&note='+item.id}>{item.title}</Link></p>) : <p>No notes yet.</p>}
        {!project.shared && <><h3>References <small>{sources.count}</small></h3>
        {sources.data.length ? sources.data.map(item => <p key={item.id}>{/^https?:\/\//i.test(item.url)
          ? <a href={item.url} rel="noopener noreferrer" target="_blank">{item.title}</a>
          : item.title}</p>) : <p>No references yet.</p>}</> }
      </aside>}
    </div>}
  </section>
}

async function ProjectNotes({readOnly,client,project,initial}: {
  client: Awaited<ReturnType<typeof createClient>>, readOnly:boolean, project:string, initial?:string
}) {
  const notes: Note[] = []
  for (let offset = 0; ; offset += 100) {
    const {data,error,count} = await client.from('notes')
      .select('id,title,content,is_pinned,updated_at',{count:'exact'})
      .eq('project_id',project).order('is_pinned',{ascending:false})
      .order('updated_at',{ascending:false}).order('id').range(offset,offset+99)
    if (error) return <Retry/>
    notes.push(...data)
    if (data.length < 100 || notes.length >= (count ?? Infinity)) break
  }
  return <Notebook readOnly={readOnly} notes={notes} project={project} initial={initial}/>
}

async function TeamPage({client,project,user,board}:{
  client:Awaited<ReturnType<typeof createClient>>,project?:Project,user:string,board:Board
}) {
  const tasks:SharedTask[] = []
  if (project) {
    for(let offset=0; ; offset+=200) {
      const {data,error,count} = await client.from('tasks')
        .select('id,title,status,due_date,updated_at,assignee_id',{count:'exact'})
        .eq('project_id',project.id).order('due_date',{nullsFirst:false}).order('id').range(offset,offset+199)
      if (error) return <Retry/>
      tasks.push(...data.map(t=>({...t,assignee:t.assignee_id})))
      if (data.length<200 || tasks.length>=(count ?? Infinity)) break
    }
  }
  const tools = project ? await client.rpc('group_action',{op:'read',project:project.id}) : null
  return <Team tools={tools?.data as GroupData | null} tasks={tasks} board={board} project={project} user={user}/>
}

async function ConsultationPage({client,project,user,board}:{
  client:Awaited<ReturnType<typeof createClient>>,project:Project,user:string,board:Board
}) {
  const {data,error} = await client.rpc('consultation_action',{op:'read',project:project.id})
  if (error) return <Retry/>
  return <Consultations meetings={data as Meeting[]} user={user} owner={!project.shared}
    project={project.id} title={project.title} people={board.people.filter(p=>p.project===project.id)}/>
}
