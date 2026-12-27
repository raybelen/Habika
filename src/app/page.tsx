import Link from 'next/link'
import { Navigation } from './navigation'
import { Brand } from '@/app/brand'
import { ArrowRight, ArrowUpRight, ArrowUp, Plus } from 'lucide-react'
import { Showcase } from './showcase'

const questions = [
  ['Do I need an account?', 'You can try the full sample project without signing up. Create an account to save your projects and tasks. Demo changes remain temporary.'],
  ['Does the demo save my work?', 'Changes stay in this page until you refresh it or reset the demo. Copy anything you want to keep before leaving.'],
  ['Can I use Habika with a group?', 'Yes. Invite classmates from Team using their verified Habika email. Once they accept in Habika, they can read the project’s notes, download manuscripts, and update their assigned tasks.'],
  ['Can I use it before I have a title?', 'Yes. Give your project a working title, jot down possible research questions in Notes, and change the title as your idea takes shape.'],
]

export default function Home() {
  return <div id="top">
    <header>
      <div className="wrap header">
        <Brand href="#top" />
        <Navigation />
        <Link className="button outline" href="/sign-up">Join Habika <ArrowUpRight size={18} /></Link>
      </div>
    </header>
    <main>
      <Showcase>
        <div>
          <div className="eyebrow">Built for college students</div>
          <h1>Your capstone,<br />all in <em>one place.</em></h1>
          <p>Organize tasks, capture ideas, and keep your research together from first proposal to final defense.</p>
          <div className="actions">
            <a className="button" href="#demo">Try the demo <ArrowRight size={20} /></a>
            <span>No sign-up needed</span>
          </div>
        </div>
      </Showcase>
      <section className="wrap split faq" id="faq">
        <h2>Common <em>questions</em></h2>
        <div>{questions.map(([q, a]) =>
          <details key={q}><summary>{q}<Plus size={21} /></summary><p>{a}</p></details>
        )}</div>
      </section>
    </main>
    <footer><div className="wrap"><Brand href="#top" /><a href="#top">Back to top <ArrowUp size={16} /></a></div></footer>
  </div>
}
