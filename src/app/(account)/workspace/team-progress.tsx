'use client'

import { useEffect, useState } from 'react'
import { localDay } from './week'
import type { Task } from './task'

export type Member = { id:string, name:string }
export type SharedTask = Pick<Task,'id'|'title'|'status'|'due_date'|'updated_at'> & { assignee:string | null }

export function TeamProgress({members,tasks}:{members:Member[],tasks:SharedTask[]}) {
  const [today,setToday] = useState('')
  useEffect(()=>{
    const refresh = () => setToday(localDay())
    refresh()
    const timer = setInterval(refresh,60000)
    return ()=>clearInterval(timer)
  },[])
  return <section className="teamProgress">
    <h3>Team progress</h3>
    {members.map(member=>{
      const assigned = tasks.filter(task=>task.assignee === member.id)
      const done = assigned.filter(t=>t.status === 'done').length
      const active = assigned.filter(t=>t.status === 'in_progress').length
      const late = assigned.filter(t=>t.status !== 'done' && t.due_date && t.due_date < today).length
      return <div className="memberProgress" key={member.id}>
        <strong>{member.name}</strong>
        {assigned.length ? <div>
          <span>{done} of {assigned.length} done · {active} in progress</span>
          {late > 0 && <strong className="overdue"> · {late} overdue</strong>}
          <progress aria-label={member.name+' task completion'} value={done} max={assigned.length}/>
        </div> : <small>No tasks assigned</small>}
      </div>
    })}
  </section>
}
