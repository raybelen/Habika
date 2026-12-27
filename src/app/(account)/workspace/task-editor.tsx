'use client'

import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { Pencil } from 'lucide-react'
import { editTask } from './actions'
import { priorities, statuses, type Task } from './task'

const date = new Intl.DateTimeFormat('en',{dateStyle:'medium',timeZone:'UTC'})

export function Deadline({due,done}:{due:string,done:boolean}) {
  const [today,setToday] = useState('')
  useEffect(() => {
    function refresh() {
      const now = new Date()
      setToday(new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10))
    }
    refresh()
    const timer = setInterval(refresh,60000)
    return () => clearInterval(timer)
  },[])
  const overdue = !done && due < today
  return <time className={overdue ? 'overdue' : undefined} dateTime={due}>
    {!done && due === today ? 'Due today' : (overdue ? 'Overdue · ' : 'Due ') + date.format(new Date(due))}
  </time>
}

export function TaskEditor({task,project}:{task:Task,project:string}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const [open,setOpen] = useState(false)
  const [remove,setRemove] = useState(false)
  const [error,setError] = useState('')
  const [pending,start] = useTransition()
  useEffect(() => { if (open) dialog.current?.showModal() },[open])
  return <>
    <button type="button" className="editTask" aria-label={'Edit task: '+task.title} onClick={()=>setOpen(true)}>
      <Pencil size={16}/>
    </button>
    {open && <dialog ref={dialog} className="projectEditor" aria-labelledby={heading}
      onCancel={e=>{if (pending) e.preventDefault()}}
      onClose={()=>{setOpen(false);setRemove(false);setError('')}}>
      <h3 id={heading}>{remove ? 'Delete task?' : 'Edit task'}</h3>
      <form className="quickAdd" onSubmit={e=>{
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        data.set('intent',remove ? 'remove' : 'save')
        start(async ()=>{
          const message = await editTask(task.id,project,task.updated_at,data)
          if (message) setError(message)
          else dialog.current?.close()
        })
      }}>
        <fieldset disabled={remove || pending} hidden={remove}>
          <label>Task title<input name="title" required maxLength={150} defaultValue={task.title}/></label>
          <label>Details<textarea name="description" rows={3} maxLength={5000} defaultValue={task.description ?? ''}/></label>
          <div className="projectDates">
            <label>Status<select name="status" defaultValue={task.status}>
              {Object.entries(statuses).map(([key,name])=><option key={key} value={key}>{name}</option>)}
            </select></label>
            <label>Priority<select name="priority" defaultValue={task.priority}>
              {priorities.map(p=><option key={p} value={p}>{p[0].toUpperCase()+p.slice(1)}</option>)}
            </select></label>
          </div>
          <label>Due date<input type="date" name="date" max="9999-12-31" defaultValue={task.due_date ?? ''}/></label>
        </fieldset>
        {remove && <p>Permanently delete <strong>{task.title}</strong> from this project?</p>}
        {error && <p role="alert">{error}</p>}
        <div key={String(remove)} className="editorActions">
          <button className="button" disabled={pending}>{pending ? 'Working…' : remove ? 'Confirm deletion' : 'Save task'}</button>
          <button type="button" disabled={pending} onClick={()=>remove ? setRemove(false) : dialog.current?.close()}>{remove ? 'Back' : 'Cancel'}</button>
          {!remove && <button type="button" disabled={pending} onClick={()=>setRemove(true)}>Delete task</button>}
        </div>
      </form>
    </dialog>}
  </>
}
