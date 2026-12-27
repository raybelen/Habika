'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { ChevronLeft, ChevronRight, Flag, Plus } from 'lucide-react'
import { addItem } from './actions'
import { TaskToggle } from './controls'
import { TaskEditor } from './task-editor'
import type { Task } from './task'
import type { Project } from './project'
import { localDay, monday, shift, weekDate } from './week'
import './planner.css'

export type PlannedTask = Task & {project_id:string, due_date:string}
type ProjectInfo = Pick<Project,'id'|'title'|'status'|'target_date'|'shared'>
type Props = {label:string, start:string | null, tasks:PlannedTask[], projects:ProjectInfo[], selected:string}
const weekday = new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'UTC'})

export function Planner({label,start,tasks,projects,selected}:Props) {
  const router = useRouter()
  const [today,setToday] = useState('')
  const [filter,setFilter] = useState('')
  const [hideDone,setHideDone] = useState(false)
  const [adding,setAdding] = useState('')
  const [added,setAdded] = useState({week:start,message:''})
  const base = '/workspace?project='+selected+'&section=planner&week='

  useEffect(()=>{
    const refresh = () => setToday(localDay())
    refresh()
    const timer = setInterval(refresh,60000)
    return ()=>clearInterval(timer)
  },[])
  useEffect(()=>{
    if (!start) router.replace(base+monday(localDay()),{scroll:false})
  },[base,router,start])

  if (!start) return <p role="status">Opening this week…</p>
  const end = shift(start,6)
  const byId = new Map(projects.map(p=>[p.id,p]))
  const visible = (id:string) => !filter || filter === id
  const editable = projects.filter(p=>!p.shared && visible(p.id))
  const targets = projects.filter(p=>visible(p.id) && p.target_date && p.target_date >= start &&
    p.target_date <= end && (!hideDone || p.status !== 'completed'))
  const items = tasks.filter(t=>visible(t.project_id) && (!hideDone || t.status !== 'done'))
  const taskCount = items.filter(t=>t.status !== 'done').length

  return <section className="planner" aria-label="Weekly agenda">
    <div className="weekBar">
      <div>
        <p className="eyebrow">Monday to Sunday</p>
        <h2>{label}</h2>
      </div>
      <div className="weekMove">
        <Link scroll={false} href={base+shift(start,-7)} aria-label="Previous week"><ChevronLeft size={19}/></Link>
        <Link scroll={false} href={base+(today ? monday(today) : '')}>This week</Link>
        <Link scroll={false} href={base+shift(start,7)} aria-label="Next week"><ChevronRight size={19}/></Link>
      </div>
    </div>
    <div className="weekFilters">
      <select aria-label="Filter projects" value={filter} onChange={e=>{setFilter(e.target.value);setAdded({week:start,message:''})}}>
        <option value="">All projects</option>
        {projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}
      </select>
      <label><input type="checkbox" checked={hideDone} onChange={e=>setHideDone(e.target.checked)}/>Hide completed</label>
      <small>{taskCount} open {taskCount===1?'task':'tasks'} · {targets.length} project {targets.length===1?'target':'targets'}</small>
    </div>
    {added.week===start && added.message && <p role="status">{added.message}</p>}
    {Array.from({length:7},(_,i)=>{
      const day = shift(start,i)
      const label = weekday.format(new Date(day))
      const due = items.filter(t=>t.due_date===day)
      const milestones = targets.filter(p=>p.target_date===day)
      return <section className="weekDay" key={day} aria-label={label} aria-current={day===today?'date':undefined}>
        <div className="dayLabel">
          <time dateTime={day}>{Number(day.slice(-2))}</time>
          <div>{label}{day===today && <strong>Today</strong>}</div>
        </div>
        <div className="dayItems">
          {milestones.map(p=><div className="milestone" key={p.id}>
            <Flag size={16}/>
            <div><Link href={'/workspace?project='+p.id}>{p.title}</Link>
              <small>Project target{p.status==='completed'?' · Completed':day<today?' · Overdue':''}</small>
            </div>
          </div>)}
          {due.map(t=><div key={t.id} className="agendaTask">
            <div className="taskText">
              {byId.get(t.project_id)?.shared ? <strong>{t.title}</strong> : <TaskToggle id={t.id} title={t.title} done={t.status==='done'}/>}
              <div className="agendaMeta">
                <Link href={'/workspace?project='+t.project_id+'&section=tasks'}>{byId.get(t.project_id)?.title}</Link>
                {t.status==='done' ? <span>Completed</span> : <>
                  {day<today && <strong className="overdue">Overdue</strong>}
                  {t.priority==='high' && <strong>High priority</strong>}
                  {t.status==='in_progress' && <span>In progress</span>}
                </>}
              </div>
            </div>
            {!byId.get(t.project_id)?.shared && <TaskEditor key={t.updated_at} task={t} project={t.project_id}/>}
          </div>)}
          {!due.length && !milestones.length && <small>No deadlines</small>}
        </div>
        {!!editable.length && <button type="button" className="addDay" aria-label={'Add task for '+label} title={'Add task for '+label}
          onClick={()=>{setAdding(day);setAdded({week:start,message:''})}}><Plus size={19}/></button>}
      </section>
    })}
    {adding && <DayTask day={adding} projects={editable} initial={editable.some(p=>p.id===selected)?selected:editable[0]?.id}
      close={message=>{setAdding('');setAdded({week:start,message})}}/>}
  </section>
}

function DayTask({day,projects,initial,close}:{
  day:string,projects:ProjectInfo[],initial:string,close:(message:string)=>void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [pending,start] = useTransition()
  const [error,setError] = useState('')
  useEffect(()=>{
    const el = dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog ref={dialog} className="projectEditor" aria-labelledby="newDayTask"
    onCancel={e=>{e.preventDefault();if(!pending) close('')}}>
    <h3 id="newDayTask">Add task for {weekDate.format(new Date(day))}</h3>
    <form className="quickAdd" onSubmit={e=>{
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      data.set('date',day)
      start(async ()=>{
        const issue = await addItem(String(data.get('project')),data)
        if (issue) setError(issue)
        else close('Task added for '+weekDate.format(new Date(day))+'.')
      })
    }}>
      <fieldset disabled={pending}>
        <label>Task title<input name="title" required maxLength={150}/></label>
        <label>Project<select name="project" defaultValue={initial}>
          {projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}
        </select></label>
        <label>Priority<select name="priority" defaultValue="medium">
          <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
        </select></label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="editorActions">
        <button className="button" disabled={pending}>{pending?'Saving…':'Add task'}</button>
        <button disabled={pending} type="button" onClick={()=>close('')}>Cancel</button>
      </div>
    </form>
  </dialog>
}
