'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { RefreshCw } from 'lucide-react'
import { teamAction } from './actions'
import { TeamProgress, type Member, type SharedTask } from './team-progress'
import { statuses } from './task'
import { Deadline } from './task-editor'
import { GroupTools, JoinByCode, type GroupData } from './group'
import './team.css'

export type Board = {
  people:(Member & {project:string})[]
  pending:{id:string,project:string,email:string}[]
  incoming:{id:string,project:string,title:string,name:string}[]
}
type Props = {
  tools:GroupData|null, board:Board, user:string, project?:{id:string,title:string,owner_id:string}, tasks:SharedTask[]
}

export function Team({tools,board,user,project,tasks}:Props) {
  const router = useRouter()
  const [busy,start] = useTransition()
  useEffect(()=>{
    const refresh = () => { if (!document.hidden && !busy) router.refresh() }
    const timer = setInterval(refresh,60000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      clearInterval(timer)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[router,busy])
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [email,setEmail] = useState('')
  const [mine,setMine] = useState(false)
  const owner = project?.owner_id === user
  const people = board.people.filter(p=>p.project === project?.id)
  const invites = board.pending.filter(i=>i.project === project?.id)
  const name = (id:string|null) => people.find(p=>p.id===id)?.name ?? 'Unassigned'
  function act(success:string,...args:Parameters<typeof teamAction>) {
    setNotice('')
    setError('')
    start(async ()=>{
      const issue = await teamAction(...args)
      if (issue) setError(issue)
      else {
        if (args[0]==='invite') setEmail('')
        setNotice(success)
      }
    })
  }
  return <div className="team">
    <div className="teamBar">
      <p>{project ? project.title : 'Your project invitations'}</p>
      <button className="editLink" disabled={busy} onClick={()=>start(()=>router.refresh())}><RefreshCw size={15}/>Refresh</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {board.incoming.length > 0 && <section>
      <h3>Invitations</h3>
      <p>Joining shares your name and assigned task progress with the group.</p>
      {board.incoming.map(i=><div className="teamRow" key={i.id}>
        <div><strong>{i.title}</strong><small>Invited by {i.name}</small></div>
        <button className="button" disabled={busy} onClick={()=>act('','accept',i.project,i.id)}>Accept</button>
        <button disabled={busy} onClick={()=>act('Invitation declined.','decline',i.project,i.id)}>Decline</button>
      </div>)}
    </section>}
    <JoinByCode/>
    {!project && <p>Invitations appear here when a project owner invites your verified Habika email. You can also <Link href="/workspace">start a project</Link>.</p>}
    {project && <>
      {tools ? <GroupTools owner={owner} user={user} people={people} project={project.id} data={tools}/> :
        <p role="alert">Team tools are unavailable. Refresh to try again.</p>}
      <div className="teamColumns">
        <TeamProgress members={people} tasks={tasks}/>
        <section>
          <h3>{owner ? 'Invite a groupmate':'Project access'}</h3>
          {owner ? <>
            <p>Members can read all tasks, notes, manuscripts, consultations and contribution history. They can download drafts, record feedback and update their assigned tasks.</p>
            <form className="quickAdd" onSubmit={e=>{
              e.preventDefault()
              act('Invitation ready in Habika. Ask your groupmate to open Team.','invite',project.id,null,null,email.trim())
            }}>
              <label>Groupmate email<input type="email" required maxLength={254} value={email} disabled={busy} onChange={e=>setEmail(e.target.value)}/></label>
              <small>In-app only. No email is sent. Invites expire in 7 days.</small>
              <button disabled={busy} className="button">Invite to project</button>
            </form>
            {invites.map(i=><div className="teamRow" key={i.id}>
              <div>{i.email}<small>Pending</small></div>
              <button disabled={busy} onClick={()=>act('Invitation cancelled.','cancel',project.id,i.id)}>Cancel invite</button>
            </div>)}
            {people.filter(m=>m.id!==user).map(m=><div key={m.id} className="teamRow">
              <strong>{m.name}</strong>
              <button disabled={busy} onClick={()=>{
                if (window.confirm('Remove '+m.name+'? Their tasks will become unassigned.')) act('Member removed.','remove',project.id,null,m.id)
              }}>Remove</button>
            </div>)}
          </> : <>
            <p>{name(project.owner_id)} owns this project. You can read notes and manuscripts, record consultations and update the status of tasks assigned to you.</p>
            <button className="editLink" disabled={busy} onClick={()=>{
              if (window.confirm('Leave this project and give up access to it?')) act('','leave',project.id)
            }}>Leave project</button>
          </>}
        </section>
      </div>
      <section>
        <div className="teamBar">
          <h3>Assignments</h3>
          <label><input type="checkbox" checked={mine} onChange={e=>setMine(e.target.checked)}/>My tasks only</label>
        </div>
        {!tasks.length && <p>{owner ? <Link href={'/workspace?project='+project.id+'&section=tasks'}>Create your first task</Link> : 'No tasks yet.'}</p>}
        {mine && !!tasks.length && !tasks.some(t=>t.assignee===user) && <p>No tasks assigned to you.</p>}
        {tasks.filter(t=>!mine || t.assignee===user).map(t=><div className="teamRow assignment" key={t.id}>
          <div><strong>{t.title}</strong>{t.due_date && <Deadline due={t.due_date} done={t.status==='done'}/>}</div>
          {owner ? <select aria-label={'Assign '+t.title} disabled={busy} value={t.assignee || ''}
            onChange={e=>act('Assignment updated.','assign',project.id,t.id,e.target.value || null)}>
            <option value="">Unassigned</option>
            {people.map(m=><option value={m.id} key={m.id}>{m.name}{m.id===user?' (you)':''}</option>)}
          </select> : <span>{name(t.assignee)}</span>}
          {owner || t.assignee===user ? <select aria-label={'Status of '+t.title} value={t.status} disabled={busy}
            onChange={e=>act('Status updated.','status',project.id,t.id,null,e.target.value)}>
            {Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select> : <span>{statuses[t.status]}</span>}
        </div>)}
      </section>
    </>}
  </div>
}

export function AssignedStatus({project,id,status,title,labels=statuses}:{
  labels?: Record<keyof typeof statuses,string>
  project:string,id:string,status:keyof typeof statuses,title:string
}) {
  const [pending,start] = useTransition()
  const [error,setError] = useState('')
  return <div className="assignedStatus">
    <select aria-label={'Status of '+title} value={status} disabled={pending} onChange={event=>{
      const next = event.target.value
      start(async ()=>setError(await teamAction('status',project,id,null,next)))
    }}>
      {Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </select>
    {error && <p role="alert">{error}</p>}
  </div>
}
