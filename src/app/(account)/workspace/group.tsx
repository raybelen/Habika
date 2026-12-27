'use client'

import { useState } from 'react'
import { Operation } from './operation'
import type { Member } from './team-progress'
import './collaboration.css'

export type GroupData = {
  code:string|null
  requests:(Member & {email:string})[]
  roles:{id:string,role:string,duties:string}[]
  history:{actor:string|null,name:string,event:string,title:string,at:string}[]
  reviews:{subject:string,score:number,feedback:string}[]
}

export function JoinByCode() {
  return <details className="teamPanel">
    <summary>Join with a project code</summary>
    <Operation op="request" project={null} reset success="Request sent. Once approved, refresh to see the shared project.">
      <label>Project code<input required name="code" maxLength={12} minLength={12} autoComplete="off"/></label>
      <small>The owner will see your name and verified email to approve your request.</small>
      <button className="button">Request access</button>
    </Operation>
  </details>
}

export function GroupTools({data,owner,user,people,project}:{
  data:GroupData,owner:boolean,user:string,people:Member[],project:string
}) {
  const [author,setAuthor] = useState('')
  const [limit,setLimit] = useState(15)
  const [subject,setSubject] = useState('')
  const events = data.history.filter(e=>!author || e.actor===author)
  const review = data.reviews.find(r=>r.subject===subject)
  const peers = people.filter(p=>p.id!==user)
  const authors = new Map(data.history.map(h=>[h.actor,h.name]))
  return <div className="groupTools">
    {owner && <details className="teamPanel">
      <summary>Project code and join requests ({data.requests.length})</summary>
      <p>Share the code with your groupmates. You approve each request before anyone gains access. Codes expire in seven days.</p>
      {data.code && <output className="projectCode">{data.code}</output>}
      <div className="codeButtons">
        <Operation op="generate" project={project} success="Share this code with your group."
          confirm={data.code?'Replace the current code and clear pending code requests?':undefined}>
          <button className="button">{data.code?'Replace code':'Generate code'}</button>
        </Operation>
        {data.code && <Operation op="disable" project={project} success="" confirm="Disable this code and clear pending code requests?">
          <button className="button outline">Disable code</button>
        </Operation>}
      </div>
      {data.requests.map(p=><div className="teamRow" key={p.id}>
        <div>{p.name}<small>{p.email}</small></div>
        {['approve','deny'].map(op=><Operation key={op} op={op} project={project} success=""
          confirm={op==='approve'?'Share this project, including all notes and manuscripts, with '+p.email+'?':undefined}>
          <input name="person" type="hidden" value={p.id}/>
          <button>{op==='approve'?'Approve':'Deny'}</button>
        </Operation>)}
      </div>)}
    </details>}
    <details className="teamPanel">
      <summary>Roles and responsibilities</summary>
      <p>Roles describe the work each person is responsible for. Only the project owner manages access.</p>
      {people.map(p=>{
        const role = data.roles.find(r=>r.id===p.id)
        return <div key={p.id} className="roleRow">
          <strong>{p.name}</strong>
          <div>{role?.role || 'No role assigned'}<p>{role?.duties}</p></div>
          {owner && <details>
            <summary>Edit role for {p.name}</summary>
            <Operation op="role" project={project} success="Role saved.">
              <input type="hidden" name="person" value={p.id}/>
              <label>Role<input name="role" maxLength={80} defaultValue={role?.role} placeholder="Research lead"/></label>
              <label>Responsibilities<textarea name="duties" rows={3} maxLength={1000} defaultValue={role?.duties}/></label>
              <small>Clear both fields to remove this role.</small>
              <button className="button">Save role</button>
            </Operation>
          </details>}
        </div>
      })}
    </details>
    <details className="teamPanel">
      <summary>Contribution history</summary>
      <p>New task, note and consultation activity appears here. Times are in UTC.</p>
      <select aria-label="Filter contributions" value={author} onChange={e=>{setAuthor(e.target.value);setLimit(15)}}>
        <option value="">Everyone</option>
        {[...authors].map(([id,name])=>id && <option value={id} key={id}>{name}</option>)}
      </select>
      {!events.length && <p>No contributions recorded yet.</p>}
      {events.slice(0,limit).map((event,i)=><div className="teamRow" key={event.at+i}>
        <div><strong>{event.name}</strong> · {event.event}<p>{event.title}</p></div>
        <small>{new Date(event.at).toISOString().slice(0,16).replace('T',' ')}</small>
      </div>)}
      {events.length>limit && <button className="editLink" onClick={()=>setLimit(limit+15)}>Show more</button>}
    </details>
    <details className="teamPanel">
      <summary>Confidential peer evaluations</summary>
      {owner ? <>
        <p>Results omit reviewer names. Comments or small groups can still reveal who submitted them.</p>
        {!data.reviews.length && <p>No evaluations yet.</p>}
        {data.reviews.map((r,i)=><div className="teamRow" key={i}>
          <div><strong>{people.find(p=>p.id===r.subject)?.name || 'Former member'}</strong><p>{r.feedback}</p></div>
          <strong>{r.score} / 5</strong>
        </div>)}
      </> : <>
        <p>Only you and the project owner can read your submission. The owner sees the person evaluated, score and comment. Avoid identifying details, especially in a small group.</p>
        <label>Evaluate a groupmate<select value={subject} onChange={e=>setSubject(e.target.value)}>
          <option value="">Choose a person</option>
          {peers.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}
        </select></label>
        {subject && <Operation key={subject} op="review" project={project} success="Evaluation saved.">
          <input type="hidden" name="person" value={subject}/>
          <label>Contribution score<select required name="score" defaultValue={review?.score ?? ''}>
            <option value="" disabled>Choose 1 to 5</option>
            {['1 — Needs improvement','2 — Limited','3 — Meets expectations','4 — Strong','5 — Outstanding'].map((v,i)=><option key={v} value={i+1}>{v}</option>)}
          </select></label>
          <label>Private comment<textarea rows={4} maxLength={2000} name="feedback" defaultValue={review?.feedback}/></label>
          <button className="button">{review?'Update evaluation':'Submit evaluation'}</button>
        </Operation>}
      </>}
    </details>
  </div>
}
