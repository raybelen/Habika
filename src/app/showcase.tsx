'use client'

import Image from 'next/image'
import { useRef, useState } from 'react'
import { ArrowUpRight, Plus, RotateCcw, X } from 'lucide-react'

const sections = [
  ['Projects', 'Plan your proposal and set a target date.', 'Give your capstone a working title and pick a date for your next milestone.'],
  ['Tasks', 'Break down the work and track progress.', 'Check off a task or add the next step. Your progress updates as you work.'],
  ['Notes', 'Capture ideas and adviser feedback.', 'Try writing a research question or a reminder for your next adviser meeting.'],
  ['References', 'Keep sources and links together.', 'Add a link to a study or a useful resource for your literature review.'],
]

const sample = {
  name: 'Campus Food Waste Study',
  date: '2027-03-15',
  tasks: [
    { title: 'Choose a research topic', done: true },
    { title: 'Draft the problem statement', done: true },
    { title: 'Review five related studies', done: false },
    { title: 'Prepare interview questions', done: false },
    { title: 'Meet with the project adviser', done: false },
  ],
  notes: 'Research question\nHow much food goes uneaten after lunch in the campus cafeteria?\n\nAdviser feedback\nCompare portions served with leftovers across five weekdays.',
  sources: [{ title: 'UNEP Food Waste Index Report 2024', url: 'https://www.unep.org/resources/publication/food-waste-index-report-2024' }],
}

export function Showcase() {
  const addForm = useRef<HTMLFormElement>(null)
  const [tab, select] = useState(1)
  const [project, setProject] = useState(sample)
  const { tasks, sources } = project
  const done = tasks.filter(task => task.done).length

  return <>
    <section id="features" aria-label="Features" className="features wrap">
      {sections.map(([name, description], i) => (
        <a key={name} href="#demo" onClick={() => select(i)}>
          <span className="print">
            <Image src="/tools.png" alt="" width={200} height={200} style={{left: i % 2 ? '-100%' : 0, top: i > 1 ? '-100%' : 0}} />
          </span>
          <div><h3>{name}</h3><p>{description}</p></div>
        </a>
      ))}
    </section>
    <section className="demo" id="demo">
      <div className="wrap split">
        <div>
          <div className="eyebrow">Interactive demo</div>
          <h2>See how <em>it works.</em></h2>
          <p aria-live="polite">{sections[tab][2]}</p>
          <small>Changes last until you refresh this page.</small>
        </div>
        <div className="desk">
          <div className="projectTitle">
            <strong>{project.name.trim() || 'Untitled project'}</strong>
            <button type="button" onClick={() => { addForm.current?.reset(); setProject(sample); select(1) }}>
              <RotateCcw size={14} /> Reset demo
            </button>
          </div>
          <div className="tabs" role="group" aria-label="Demo tools">
            {sections.map(([name], i) =>
              <button key={name} aria-pressed={tab === i} onClick={() => select(i)}>{name}</button>
            )}
          </div>
          {tab === 0 && <>
            <label>Project title<input value={project.name} maxLength={100} onChange={e => setProject({...project, name: e.target.value})} /></label>
            <label>Target date<input type="date" value={project.date} onChange={e => setProject({...project, date: e.target.value})} /></label>
          </>}
          {tab === 1 && <>
            <div className="progress" aria-live="polite">
              <progress value={done} max={tasks.length || 1} />{done} of {tasks.length} done
            </div>
            {tasks.map((task, i) => <div className="row" key={i}>
              <label>
                <input type="checkbox" checked={task.done} onChange={() => setProject({...project,
                  tasks: tasks.map((t, j) => j === i ? {...t, done: !t.done} : t)})} />
                <span>{task.title}</span>
              </label>
              <button aria-label={'Delete ' + task.title} onClick={() => setProject({...project, tasks: tasks.filter((_, j) => j !== i)})}><X size={16} /></button>
            </div>)}
            <form ref={addForm} onSubmit={e => {
              e.preventDefault()
              const title = String(new FormData(e.currentTarget).get('task')).trim()
              setProject({...project, tasks: [...tasks, {title, done: false}]})
              e.currentTarget.reset()
            }}>
              <input name="task" aria-label="New task" placeholder="What’s next?" required pattern=".*\S.*" maxLength={120} />
              <button className="button"><Plus size={17}/> Add task</button>
            </form>
          </>}
          {tab === 2 && <label>Project notes<textarea rows={8} value={project.notes} onChange={e => setProject({...project, notes: e.target.value})} /></label>}
          {tab === 3 && <>
            {sources.map(({title, url}, i) => <div className="row" key={i}>
              <a target="_blank" rel="noopener noreferrer" href={url}>{title} <ArrowUpRight size={15}/></a>
              <button aria-label={'Remove ' + title} onClick={() => setProject({...project, sources: sources.filter((_, j) => j !== i)})}><X size={16}/></button>
            </div>)}
            <form className="source" onSubmit={e => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              const url = new URL(String(data.get('url')))
              if (!['https:', 'http:'].includes(url.protocol)) return
              setProject({...project, sources: [...sources, {title: String(data.get('title')).trim(), url: url.href}]})
              e.currentTarget.reset()
            }}>
              <input aria-label="Source title" name="title" required pattern=".*\S.*" placeholder="Source title" maxLength={150} />
              <input aria-label="Source URL" name="url" type="url" required pattern="https?://.+" placeholder="https://" />
              <button className="button"><Plus size={17}/> Add reference</button>
            </form>
          </>}
        </div>
      </div>
    </section>
  </>
}
