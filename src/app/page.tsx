import Link from 'next/link'
import { Navigation } from './navigation'
import Image from 'next/image'
import { ArrowRight, ArrowUpRight, ArrowUp, Plus } from 'lucide-react'
import { Showcase } from './showcase'

function Brand() {
  return <a className="brand" href="#top" aria-label="Habika home">
    <Image src="/icon.svg" alt="" width={42} height={39} />Habika
  </a>
}

const questions = [
  ['Do I need an account?', 'You can try the full sample project without signing up. Create an account to save your student profile. Demo changes remain temporary.'],
  ['Does the demo save my work?', 'Changes stay in this page until you refresh it or reset the demo. Copy anything you want to keep before leaving.'],
  ['Can I use Habika with a group?', 'This first version is a personal workspace. You can use the demo to plan your part of a group project, but sharing and team invitations aren’t available yet.'],
  ['Can I use it before I have a title?', 'Yes. Give your project a working title, jot down possible research questions in Notes, and change the title as your idea takes shape.'],
]

export default function Home() {
  return <div id="top">
    <header>
      <div className="wrap header">
        <Brand />
        <Navigation />
        <Link className="button outline" href="/sign-up">Join Habika <ArrowUpRight size={18} /></Link>
      </div>
    </header>
    <main>
      <section className="wrap hero">
        <div>
          <div className="eyebrow">
            <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true">
              {Array.from({length: 8}, (_, i) => <path key={i} d="M12 0v24" stroke="currentColor" strokeWidth="2" transform={`rotate(${i * 22.5} 12 12)`} />)}
            </svg>
            Built for college students
          </div>
          <h1>Your capstone,<br />all in <em>one place.
            <svg aria-hidden="true" viewBox="0 0 320 18" preserveAspectRatio="none">
              <path fill="currentColor" d="M1 15Q89 -4 235 3q60 2 84 10Q185 1 3 18Z"/>
              <path fill="none" stroke="currentColor" d="M12 17Q157 -7 308 12"/>
            </svg>
          </em></h1>
          <p>Organize tasks, capture ideas, and keep your research together from first proposal to final defense.</p>
          <div className="actions">
            <a className="button" href="#demo">Try the demo <ArrowRight size={20} /></a>
            <span>No sign-up needed</span>
          </div>
        </div>
        <Image className="campus" src="/campus.png" alt="A university campus rising from the pages of an open book" width={1536} height={1024} sizes="(max-width: 760px) 92vw, 48vw" preload />
      </section>
      <Showcase />
      <section className="wrap split faq" id="faq">
        <h2>Common <em>questions</em></h2>
        <div>{questions.map(([q, a]) =>
          <details key={q}><summary>{q}<Plus size={21} /></summary><p>{a}</p></details>
        )}</div>
      </section>
    </main>
    <footer><div className="wrap"><Brand /><a href="#top">Back to top <ArrowUp size={16} /></a></div></footer>
  </div>
}
