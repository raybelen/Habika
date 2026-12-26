'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { Menu, X } from 'lucide-react'

export function Navigation() {
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  return <nav aria-label="Main" onKeyDown={e => {
    if (e.key === 'Escape' && open) {
      setOpen(false)
      toggle.current?.focus()
    }
  }} onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }}>
    <button ref={toggle} aria-label="Menu" aria-expanded={open} aria-controls="links" onClick={() => setOpen(!open)}>
      {open ? <X/> : <Menu/>}
    </button>
    <div id="links" onClick={() => setOpen(false)}>
      <a href="#features">Features</a>
      <a href="#demo">How it works</a>
      <a href="#faq">FAQ</a>
      <Link href="/sign-in">Sign in</Link>
    </div>
  </nav>
}
