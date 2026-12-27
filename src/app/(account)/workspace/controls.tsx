'use client'

import { useActionState, useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { addItem, setCompletion } from './actions'
import { priorities } from './task'

export function QuickAdd({ projectId = null, withPriority = false }: { projectId?: string | null, withPriority?: boolean }) {
  const [priority,setPriority] = useState('medium')
  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [error, action, pending] = useActionState(async (_previous: string, form: FormData) => {
    const message = await addItem(projectId, form)
    if (!message) {
      setTitle('')
      setDate('')
      setPriority('medium')
    }
    return message
  }, '')

  return <form className="quickAdd" action={action}>
    <label>{projectId ? 'Task title' : 'Project title'}
      <input name="title" value={title} onChange={e => setTitle(e.target.value)}
        placeholder={projectId ? 'Review related studies' : 'My capstone project'}
        maxLength={150} required readOnly={pending} />
    </label>
    <label>{projectId ? 'Due date' : 'Target date'} <small>Optional</small>
      <input name="date" type="date" max="9999-12-31" value={date} onChange={e => setDate(e.target.value)} readOnly={pending} />
    </label>
    {withPriority && <label>Priority
      <select name="priority" value={priority} onChange={e=>setPriority(e.target.value)} disabled={pending}>
        {priorities.map(p=><option key={p} value={p}>{p[0].toUpperCase()+p.slice(1)}</option>)}
      </select>
    </label>}
    <button className="button" disabled={pending}><Plus size={18}/>
      {pending ? 'Saving…' : projectId ? 'Add task' : 'Create project'}
    </button>
    {error && <p role="alert">{error}</p>}
  </form>
}

export function TaskToggle({ id, title, done }: { id: string, title: string, done: boolean }) {
  const [error, action, pending] = useActionState(async () => setCompletion(id, !done), '')
  return <form className="taskToggle" action={action}>
    <button disabled={pending} aria-label={(done ? 'Reopen ' : 'Complete ') + title}>
      <span className="checkmark">{done && <Check size={15}/>}</span>
      <span>{title}</span>
    </button>
    {error && <small role="alert">{error}</small>}
  </form>
}
