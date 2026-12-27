'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { ArrowUpRight, ListPlus, Pin, PinOff, Plus, Search } from 'lucide-react'
import { addItem, changeNote } from './actions'
import './notebook.css'

export type Note = { id:string, title:string, content:string, is_pinned:boolean, updated_at:string }
type Draft = { note?:Note, title:string, content:string, task?:boolean }

const starters = [
  {title:'Topic idea', content:'What problem have I noticed?\n\nWho experiences it?\n\nWhat could I build or test?\n\nWhat would make this feasible in one semester?\n'},
  {title:'Research question', content:'What do I want to find out?\n\nWhich group or setting will I study?\n\nWhat evidence can I collect?\n\nHow will I measure the outcome?\n'},
  {title:'Adviser feedback', content:'Meeting date\n\nWhat did my adviser suggest?\n\nWhat should I revise first?\n\nQuestions for our next meeting\n'},
]
const date = new Intl.DateTimeFormat('en',{dateStyle:'medium',timeZone:'UTC'})
const edit = (note:Note) => ({note,title:note.title,content:note.content})

export function Notebook({readOnly,project,notes,initial}:{readOnly:boolean,project:string,notes:Note[],initial?:string}) {
  const [query,setQuery] = useState('')
  const [pinned,setPinned] = useState(false)
  const [limit,setLimit] = useState(12)
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  const [pending,start] = useTransition()
  const [draft,setDraft] = useState<Draft | null>(() => {
    const selected = notes.find(n => n.id === initial)
    return selected ? edit(selected) : null
  })
  const search = query.trim().toLowerCase()
  const results = notes.filter(n => (!pinned || n.is_pinned) &&
    (!search || n.title.toLowerCase().includes(search) || n.content.toLowerCase().includes(search)))

  function open(next:Draft) {
    setError('')
    setMessage('')
    setDraft(next)
  }
  function toggle(note:Note) {
    const form = new FormData()
    form.set('intent','pin')
    if (!note.is_pinned) form.set('pinned','on')
    setMessage('')
    start(async () => {
      const issue = await changeNote(project,note.id,note.updated_at,form)
      setError(issue)
      if (!issue) setMessage(note.is_pinned ? 'Note unpinned.' : 'Note pinned.')
    })
  }

  return <section className="notebook">
    <div className="noteCollection">
      <div className="noteHeading">
        <h3>My notes <small>{notes.length}</small></h3>
        {!readOnly && <button className="button" onClick={()=>open({title:'',content:''})}><Plus size={17}/>New note</button>}
      </div>
      <div className="noteSearch">
        <label><Search size={17}/><input type="search" aria-label="Search notes" placeholder="Search titles and text"
          value={query} onChange={e=>{setQuery(e.target.value); setLimit(12)}}/></label>
        <button aria-pressed={pinned} onClick={()=>{setPinned(!pinned);setLimit(12)}}><Pin size={16}/>Pinned</button>
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {!results.length && <p className="noNotes">{!notes.length && readOnly ? 'No shared notes yet.' : !notes.length ? 'Start with a blank note or choose a brainstorming prompt.' :
        search ? 'No matching notes.' : 'No pinned notes yet.'}</p>}
      {results.slice(0,limit).map(note => <article key={note.id} className="noteRow">
        <button className="noteRead" aria-label={'Open note: '+note.title} onClick={()=>open(edit(note))}>
          <strong>{note.title}</strong>
          {note.content && <span>{note.content.slice(0,300)}</span>}
          <small>{note.is_pinned && 'Pinned · '}Updated {date.format(new Date(note.updated_at))}</small>
        </button>
        {!readOnly && <div className="noteTools">
          <button disabled={pending} onClick={()=>toggle(note)}
            aria-label={(note.is_pinned?'Unpin: ':'Pin: ')+note.title} title={note.is_pinned?'Unpin note':'Pin note'}>
            {note.is_pinned ? <PinOff size={17}/> : <Pin size={17}/>}
          </button>
          <button onClick={()=>open({note,title:note.title,content:'',task:true})}
            aria-label={'Create task from '+note.title} title="Create task from note"><ListPlus size={20}/></button>
        </div>}
      </article>)}
      {results.length > limit && <button className="moreNotes" onClick={()=>setLimit(limit+12)}>Show more notes</button>}
    </div>
    {readOnly ? <p>Shared notes are read-only. Open a note to read it.</p> : <div className="brainstorm">
      <h3>Brainstorm</h3>
      <p>Choose a prompt to start a guided note.</p>
      {starters.map(item=><button key={item.title} onClick={()=>open(item)}>{item.title}<ArrowUpRight size={17}/></button>)}
    </div>}
    {draft && <NoteDialog readOnly={readOnly} draft={draft} project={project} close={status=>{
      setDraft(null)
      if (initial) window.history.replaceState(null,'','/workspace?project='+project+'&section=notes')
      if (status) {
        setMessage(status)
        setQuery('')
        setPinned(false)
      }
    }}/>}
  </section>
}

function NoteDialog({readOnly,draft,project,close}:{readOnly:boolean,draft:Draft,project:string,close:(status?:string)=>void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [confirm,setConfirm] = useState<'delete'|'discard' | null>(null)
  const [dirty,setDirty] = useState(false)
  const [error,setError] = useState('')
  const [pending,start] = useTransition()
  const {note,task} = draft
  useEffect(()=>{
    const el = dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  function cancel() {
    if (pending) return
    if (confirm) setConfirm(null)
    else if (dirty) setConfirm('discard')
    else close()
  }
  if (readOnly) return <dialog className="projectEditor noteEditor" ref={dialog} aria-labelledby="noteHeading"
    onCancel={e=>{e.preventDefault();close()}}>
    <h3 id="noteHeading">{draft.title}</h3>
    <p style={{whiteSpace:'pre-wrap'}}>{draft.content}</p>
    <button className="editLink" onClick={()=>close()}>Close note</button>
  </dialog>
  return <dialog className="projectEditor noteEditor" ref={dialog} aria-labelledby="noteHeading"
    onCancel={e=>{e.preventDefault();cancel()}}>
    <h3 id="noteHeading">{confirm === 'delete' ? 'Delete note?' : confirm ? 'Discard changes?' :
      task ? 'Create a task' : note ? 'Edit note' : 'New note'}</h3>
    <form className="quickAdd" onChange={()=>setDirty(true)} onSubmit={event=>{
      event.preventDefault()
      if (confirm === 'discard') return close()
      const form = new FormData(event.currentTarget)
      form.set('intent',confirm || 'save')
      setError('')
      start(async ()=>{
        const issue = task ? await addItem(project,form) :
          await changeNote(project,note?.id ?? null,note?.updated_at ?? '',form)
        if (issue) setError(issue)
        else close(task ? 'Task added to this project.' : confirm ? 'Note deleted.' : 'Note saved.')
      })
    }}>
      <fieldset hidden={!!confirm} disabled={!!confirm || pending}>
        {task && <p>The original note will stay in your notebook.</p>}
        <label>{task ? 'Task title':'Note title'}<input required name="title" maxLength={150} defaultValue={draft.title}/></label>
        {task ? <label>Due date<input name="date" type="date" max="9999-12-31"/></label> : <>
          <label>Note text<textarea name="content" rows={11} maxLength={50000} defaultValue={draft.content}/></label>
          <label className="noteCheck"><input name="pinned" type="checkbox" defaultChecked={note?.is_pinned}/>Pin to top</label>
        </>}
      </fieldset>
      {confirm && <p>{confirm === 'delete' ? 'Permanently delete “'+note?.title+'”?' : 'Your unsaved changes will be lost.'}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="editorActions" key={confirm || 'edit'}>
        <button className="button" disabled={pending}>{pending?'Working…':confirm === 'delete'?'Confirm deletion':confirm?'Discard':task?'Create task':'Save note'}</button>
        <button type="button" disabled={pending} onClick={cancel}>{confirm?'Back':'Cancel'}</button>
        {note && !task && !confirm && <button type="button" disabled={pending} onClick={()=>setConfirm('delete')}>Delete note</button>}
      </div>
    </form>
  </dialog>
}
