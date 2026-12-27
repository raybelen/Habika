'use client'

import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { ArchiveRestore, Pencil } from 'lucide-react'
import { updateProject } from './actions'
import { stages, type Project } from './project'

export function ProjectEditor({ project }: { project: Project }) {
  return <Editor key={project.updated_at} project={project}/>
}

function Editor({ project }: { project: Project }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (open) dialog.current?.showModal()
  }, [open])
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const archived = project.status === 'archived'
  const label = archived ? 'Restore project' : 'Edit project'

  return <>
    <button className="editLink" onClick={() => setOpen(true)}>
      {archived ? <ArchiveRestore size={16}/> : <Pencil size={15}/>}{label}
    </button>
    {open && <dialog className="projectEditor" ref={dialog} aria-labelledby={heading}
      onCancel={event => { if (pending) event.preventDefault() }}
      onClose={() => {
        setOpen(false)
        setConfirming(false)
        setError('')
      }}>
      <h3 id={heading}>{confirming ? 'Archive project?' : label}</h3>
      <form className="quickAdd" onSubmit={event => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        data.set('intent', confirming ? 'archive' : 'save')
        setError('')
        start(async () => setError(await updateProject(project.id, project.updated_at, data)))
      }}>
        <fieldset hidden={confirming} disabled={pending || confirming}>
          <label>Project title<input name="title" required maxLength={150} defaultValue={project.title}/></label>
          <label>Description<textarea name="description" rows={3} maxLength={5000} defaultValue={project.description ?? ''}/></label>
          <label>Project stage
            <select name="status" defaultValue={archived ? '' : project.status} required>
              {archived && <option value="" disabled>Choose a stage to restore</option>}
              {Object.entries(stages).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          <div className="projectDates">
            <label>Start date<input name="start_date" type="date" max="9999-12-31" defaultValue={project.start_date ?? ''}/></label>
            <label>Target date<input name="target_date" type="date" max="9999-12-31" defaultValue={project.target_date ?? ''}/></label>
          </div>
        </fieldset>
        {confirming && <p>Move <strong>{project.title}</strong> to Archived projects? You can restore it with all its tasks, notes and references. Unsaved edits will be discarded.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="editorActions" key={String(confirming)}>
          <button type="submit" className="button" disabled={pending}>
            {pending ? 'Saving…' : confirming ? 'Confirm archive' : archived ? 'Restore' : 'Save changes'}
          </button>
          <button type="button" disabled={pending} onClick={() => {
            if (confirming) { setConfirming(false); setError('') }
            else dialog.current?.close()
          }}>{confirming ? 'Back' : 'Cancel'}</button>
          {!archived && !confirming && <button type="button" disabled={pending} onClick={() => {
            setError('')
            setConfirming(true)
          }}>Archive project</button>}
        </div>
      </form>
    </dialog>}
  </>
}
