'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { RefreshCw } from 'lucide-react'
import { localDay, weekDate } from './week'
import type { Member } from './team-progress'
import { Operation } from './operation'
import { AssignedStatus } from './team'
import type { Task } from './task'
import './collaboration.css'

type Revision = {
  id:string, feedback:string, task:string|null, status:Task['status']|null, assignee:string|null, due:string|null
}
export type Meeting = {id:string,adviser:string,date:string,author:string|null,items:Revision[]}

const labels = {todo:'Pending',in_progress:'In progress',done:'Completed'}

export function Consultations({meetings,project,people,user,owner,title}:{
  meetings:Meeting[], project:string, people:Member[], user:string, owner:boolean, title:string
}) {
  const router = useRouter()
  const name = (id:string|null)=>people.find(m=>m.id===id)?.name || 'Former member'
  const items = meetings.flatMap(m=>m.items)
  const completed = items.filter(t=>t.status==='done').length
  return <div className="consultations">
    <div className="teamBar">
      <p>{title}</p>
      <button className="editLink" onClick={()=>router.refresh()}><RefreshCw size={15}/>Refresh</button>
    </div>
    <details className="recordMeeting" open={!meetings.length}>
      <summary>Record consultation</summary>
      <Operation project={project} op="record" reset success="Consultation saved.">
        <div className="projectDates">
          <label>Adviser<input name="adviser" required maxLength={150}/></label>
          <label>Consultation date<input ref={field => {
            if (field && !field.defaultValue) field.defaultValue = localDay()
          }} name="date" type="date" required max="9999-12-31"/></label>
        </div>
        <label>Recommendations<textarea name="items" required rows={5} placeholder={'Revise research objectives\nImprove database design'}/></label>
        <small>One recommendation per line, up to 30. Everyone on this project can read these records.</small>
        <button className="button">Save consultation</button>
      </Operation>
    </details>
    <div className="revisionSummary">
      <h3>Revision tracker</h3>
      <span>{completed} of {items.length} completed</span>
    </div>
    {!meetings.length && <p>Record your adviser’s feedback above to start tracking revisions.</p>}
    {meetings.map(m=><section key={m.id} className="meeting">
      <h4>{weekDate.format(new Date(m.date))} · {m.adviser}</h4>
      <small>Recorded by {name(m.author)}</small>
      <div className="revisionRow revisionLabels"><strong>Recommendation</strong><strong>Assigned to</strong><strong>Status</strong></div>
      {m.items.map(item=><div className="revisionRow" key={item.id}>
        <div className="feedback">{item.feedback}{item.due && <small>Due {weekDate.format(new Date(item.due))}</small>}</div>
        {item.task && item.status ? <>
          <span>{item.assignee ? name(item.assignee) : 'Unassigned'}</span>
          {owner || user===item.assignee ?
            <AssignedStatus project={project} title={item.feedback} id={item.task} status={item.status} labels={labels}/> :
            <span>{labels[item.status]}</span>}
        </> : owner ? <details className="convert">
          <summary>Create task</summary>
          <Operation op="convert" project={project} success="Task created.">
            <input type="hidden" name="id" value={item.id}/>
            <label>Task title<input required name="title" defaultValue={item.feedback.slice(0,150)} maxLength={150}/></label>
            <label>Assigned to<select name="person" required defaultValue="">
              <option value="" disabled>Choose groupmate</option>
              {people.map(p=><option key={p.id} value={p.id}>{p.name}{p.id===user?' (you)':''}</option>)}
            </select></label>
            <label>Due date (optional)<input name="date" type="date" max="9999-12-31"/></label>
            <button className="button">Assign task</button>
          </Operation>
        </details> : <span className="convert">Awaiting assignment</span>}
      </div>)}
    </section>)}
    {items.length>0 && <p className="revisionHelp">Status is shared with Tasks. {owner ? <Link href={'/workspace?project='+project+'&section=team'}>Reassign tasks in Team</Link> : 'The project owner assigns revisions.'}</p>}
  </div>
}
