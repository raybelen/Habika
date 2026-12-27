'use client'

import Link from 'next/link'
import { useRef, useEffect } from 'react'
import { CalendarDays, CalendarRange, ClipboardList, FileText, LayoutDashboard, ListChecks, NotebookPen, Menu, Users, X } from 'lucide-react'

const sections = [
  ['', 'Dashboard', LayoutDashboard],
  ['planner', 'Weekly planner', CalendarRange],
  ['tasks', 'Tasks', ListChecks],
  ['deadlines', 'Deadlines', CalendarDays],
  ['team', 'Team', Users],
  ['consultations', 'Consultations', ClipboardList],
  ['notes', 'Notes', NotebookPen],
  ['manuscripts', 'Manuscripts', FileText],
] as const

type Props = { projects: {id:string, title:string, shared:boolean}[], invites:number, current?:string, section:string }

export function Sidebar({invites,projects, current, section}: Props) {
  const drawer = useRef<HTMLDialogElement>(null)
  const close = () => drawer.current?.close()
  useEffect(() => {
    const desktop = matchMedia('(min-width: 961px)')
    desktop.addEventListener('change', close)
    return () => desktop.removeEventListener('change', close)
  }, [])
  const destination = (id:string, key:string) => '/workspace?project='+id+(key ? '&section='+key : '')
  const navigation = <nav className="workspaceNav" aria-label="Workspace">
    <p className="eyebrow">Workspace</p>
    {sections.map(([key,label,Icon]) => !key || key === 'team' || current ?
      <Link key={key} href={current ? destination(current,key) : key ? '/workspace?section='+key : '/workspace'}
        onClick={close} aria-current={key === section ? 'page' : undefined}>
        <Icon size={19}/>{label}{key === 'team' && invites > 0 && <strong>({invites})</strong>}
      </Link> : null)}
    {projects.length > 0 && <div className="workspaceProjects">
      <p className="eyebrow">Projects</p>
      {projects.map(project => <Link key={project.id} href={destination(project.id,section === 'planner' ? '' : section)}
        aria-current={section !== 'planner' && project.id === current ? 'true' : undefined} onClick={close}>
        {project.title}{project.shared && <Users size={16} aria-label="Shared project"/>}
      </Link>)}
    </div>}
    {!current && <p>Create a project to unlock tasks, deadlines and manuscripts.</p>}
  </nav>
  return <>
    <div className="desktopNav">{navigation}</div>
    <button className="openNav" aria-label="Open navigation" aria-haspopup="dialog"
      onClick={()=>drawer.current?.showModal()}><Menu size={22}/></button>
    <dialog className="workspaceDrawer" aria-label="Navigation" ref={drawer}>
      <button aria-label="Close navigation" onClick={close}><X size={22}/></button>
      {navigation}
    </dialog>
  </>
}
