'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { collaborationAction } from './actions'

export function Operation({op,project,success,children,reset=false,confirm}:{
  op:string, project:string|null, success:string, children:ReactNode, reset?:boolean, confirm?:string
}) {
  const [busy,start] = useTransition()
  const [error,setError] = useState('')
  const [saved,setSaved] = useState(false)
  return <form className="operation" onChange={()=>setSaved(false)} onSubmit={e=>{
    e.preventDefault()
    if (busy || (confirm && !window.confirm(confirm))) return
    const form = e.currentTarget
    const data = new FormData(form)
    setError('')
    setSaved(false)
    start(async ()=>{
      const issue = await collaborationAction(op,project,data)
      if (issue) setError(issue)
      else {
        if (reset) form.reset()
        setSaved(true)
      }
    })
  }}>
    <fieldset disabled={busy}>{children}</fieldset>
    {error && <p role="alert">{error}</p>}
    {(saved || busy) && <p role="status">{busy?'Saving…':success}</p>}
  </form>
}
