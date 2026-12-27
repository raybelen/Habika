'use client'

import { useEffect, useRef, useState } from 'react'
import { FileText, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { blank, detect, options, sides, type Key, type Rules } from '@/lib/manuscript/rules'

type Draft = {name:string, created_at:string | null}
const limit = 10 * 1024 * 1024
const labels = {font:'Font',size:'Size (pt)',spacing:'Line spacing',alignment:'Alignment',paper:'Paper size'}
const filename = (name: string) => name.slice(37)
const bucket = () => createClient().storage.from('manuscripts')

async function list(project: string) {
  const rows: Draft[] = []
  for (let offset = 0; ; offset += 100) {
    const {data,error} = await bucket().list(project,{limit:100,offset,sortBy:{column:'created_at',order:'desc'}})
    if (error) throw error
    rows.push(...data.filter(d => d.name.endsWith('.docx')))
    if (data.length < 100) return rows
  }
}

function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href),60000)
}

export function Manuscripts({ readOnly, project, dedicated }: {readOnly:boolean, project:string, dedicated:boolean}) {
  const [loaded,setLoaded] = useState(dedicated)
  const [open,setOpen] = useState(false)
  return <details className="manuscripts" open={open || dedicated} onToggle={e => { setOpen(e.currentTarget.open); if (e.currentTarget.open) setLoaded(true) }}>
    <summary hidden={dedicated}><FileText size={20}/>Manuscripts</summary>
    {(loaded || dedicated) && <Library readOnly={readOnly} project={project}/>}
  </details>
}

function Library({ readOnly, project }: {readOnly:boolean, project:string}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [dialogOpen,setDialogOpen] = useState(false)
  useEffect(() => {
    if (dialogOpen) dialog.current?.showModal()
  }, [dialogOpen])
  const [drafts,setDrafts] = useState<Draft[]>([])
  const [selected,select] = useState('')
  const [busy,setBusy] = useState('Loading drafts…')
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [review,setReview] = useState<ReturnType<typeof detect>>()
  const [rules,setRules] = useState<Rules>(blank)
  const [confirmed,confirmRules] = useState(false)
  const [guide,setGuide] = useState('')
  const [preview,setPreview] = useState('')
  const [removing,setRemoving] = useState(false)
  const path = project+'/'+selected
  useEffect(() => {
    let active = true
    list(project).then(rows => {
      if (!active) return
      setDrafts(rows)
      select(rows[0]?.name ?? '')
    }).catch(() => { if (active) setError('Couldn’t load drafts. Refresh to try again.') })
      .finally(() => { if (active) setBusy('') })
    return () => { active = false }
  },[project])

  async function run(label:string, failure:string, work:()=>Promise<void>) {
    setBusy(label)
    setError('')
    setNotice('')
    setRemoving(false)
    try { await work() } catch { setError(failure) } finally { setBusy('') }
  }

  function upload(file:File) {
    return run('Uploading…','Couldn’t upload. Use an unlocked DOCX under 10 MB and check your connection.',async () => {
      if (!/\.docx$/i.test(file.name) || file.size > limit) throw Error()
      const {extractWord,mime} = await import('@/lib/manuscript/word')
      await extractWord(file)
      const stem = file.name.slice(0,-5).replace(/[^a-zA-Z0-9_. -]/g,'_').trim().slice(0,100) || 'Draft'
      const name = crypto.randomUUID()+'-'+stem+'.docx'
      const {error} = await bucket().upload(project+'/'+name,file.slice(0,file.size,mime),{contentType:mime})
      if (error) throw error
      setDrafts([{name,created_at:new Date().toISOString()},...drafts])
      setPreview('')
      select(name)
      setNotice('Original saved to this project.')
    })
  }

  function analyze(file: File) {
    return run('Reading guidelines…','Couldn’t read this file. Your current rules are unchanged. Use a text PDF or DOCX under 10 MB.',async () => {
      if (!/\.(pdf|docx)$/i.test(file.name) || file.size > limit) throw Error()
      const text = /\.pdf$/i.test(file.name)
        ? await (await import('@/lib/manuscript/pdf')).extractPdf(file)
        : await (await import('@/lib/manuscript/word')).extractWord(file)
      const found = detect(text)
      confirmRules(false)
      setGuide(file.name)
      setReview(found)
      setRules(found.rules)
      setDialogOpen(true)
    })
  }

  function save(kind:'preview'|'original'|'docx'|'pdf') {
    return run('Preparing download…','Couldn’t prepare this file. Try downloading the original or using a smaller Word file.',async () => {
      const {data,error} = await bucket().download(path)
      if (error || data.size > limit) throw Error()
      if (kind === 'preview') {
        const {extractWord} = await import('@/lib/manuscript/word')
        const text = (await extractWord(data)).trim()
        setPreview(text || 'This file has no extractable body text.')
        return
      }
      const original = filename(selected)
      if (kind === 'original') return download(data,original)
      const {formatWord} = await import('@/lib/manuscript/word')
      const copy = await formatWord(data,rules)
      const output = kind === 'pdf' ? await (await import('@/lib/manuscript/pdf')).exportPdf(copy,rules.font) : copy
      download(output,original.slice(0,-5)+'-formatted.'+kind)
      setNotice('Copy ready. Review page breaks and figures before submitting.')
    })
  }

  function remove() {
    return run('Removing…','Couldn’t remove this file. Refresh and try again.',async () => {
      const {data,error} = await bucket().remove([path])
      if (error || !data.length) throw Error()
      const remaining = drafts.filter(d => d.name !== selected)
      setPreview('')
      setDrafts(remaining)
      select(remaining[0]?.name ?? '')
      setNotice('Draft removed.')
    })
  }

  function change(key:Key,value:string) {
    setRules({...rules,[key]:value})
    confirmRules(false)
    setNotice('')
  }
  const hasRules = Object.values(rules).some(Boolean)
  const conflicts = review && [...review.matches].filter(([,values]) => values.size > 1).map(([key])=>key)
  const ruleForm = <form className="ruleReview" onSubmit={e => {
    e.preventDefault()
    if (!selected || !confirmed || !hasRules) return
    const target = (e.nativeEvent as SubmitEvent).submitter
    void save(target?.getAttribute('value') === 'pdf' ? 'pdf' : 'docx')
  }}>
    {guide && <p><strong>{guide}</strong> · {review?.matches.size ? 'Check suggestions against your guide.' : 'No supported rules found. Enter them below.'}</p>}
    {!!conflicts?.length && <p>Conflicting values left blank for {conflicts.join(', ')}.</p>}
    {review && !!review.matches.size && <details><summary>View matched excerpts</summary>
      {[...review.matches].map(([key,values])=><p key={key}><strong>{key}</strong> — {[...values.values()].join(' / ')}</p>)}
    </details>}
    <p>Blank fields keep the original formatting. Text rules apply to normal body paragraphs, excluding styled headings, lists and tables.</p>
    <div className="ruleGrid">
      {(Object.keys(options) as (keyof typeof options)[]).map(key=><label key={key}>{labels[key]}
        <select value={rules[key]} onChange={e=>change(key,e.target.value)}>
          <option value="">Keep original</option>
          {options[key].map(v=><option key={v}>{v}</option>)}
        </select>
      </label>)}
    </div>
    <strong>Margins in inches</strong>
    <div className="ruleGrid margins">
      {sides.map(side=><label key={side}>{side}
        <input type="number" min="0.25" max="3" step="0.01" placeholder="Keep" value={rules[side]} onChange={e=>change(side,e.target.value)}/>
      </label>)}
    </div>
    <p>PDF uses Tinos or Arimo substitute fonts. Complex layouts may differ from Word.</p>
    <label className="reviewCheck"><input type="checkbox" checked={confirmed} onChange={e=>confirmRules(e.target.checked)}/>I’ve reviewed these rules</label>
    {!selected && <p>Upload a manuscript to export a copy.</p>}
    <div className="draftActions">
      <button className="button" value="docx" disabled={!confirmed || !hasRules || !selected}>Download DOCX</button>
      <button className="button outline" value="pdf" disabled={!confirmed || !hasRules || !selected}>Export PDF</button>
    </div>
  </form>

  return <fieldset disabled={!!busy} className="library">
    <div className="drafts">
      <h3>Original drafts</h3>
      {readOnly ? <p>Shared drafts are available to preview and download.</p> : <>
      <p>Each upload saves a separate copy. Project members can read and download it.</p>
      <label>Upload manuscript <small>DOCX · 10 MB max</small>
        <input type="file" accept=".docx" onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void upload(file)
        }}/>
      </label></>}
      {!!drafts.length && <>
        <label>Saved draft
          <select value={selected} onChange={e => {select(e.target.value);setPreview('');setRemoving(false);setNotice('');setError('')}}>
            {drafts.map((d,i) => <option key={d.name} value={d.name}>{drafts.length-i}. {filename(d.name)} · {d.created_at ? new Date(d.created_at).toLocaleDateString() : ''}</option>)}
          </select>
        </label>
        <div className="draftActions">
          <button type="button" onClick={()=>preview ? setPreview('') : save('preview')}>{preview ? 'Close preview' : 'Preview text'}</button>
          <button type="button" onClick={()=>save('original')}>Download original</button>
          {!readOnly && <button type="button" onClick={()=>setRemoving(!removing)}>{removing ? 'Cancel' : 'Remove'}</button>}
        </div>
        {preview && <div className="draftPreview" role="region" aria-label="Manuscript text preview" tabIndex={0}>{preview}</div>}
        {removing && <div>
          <p>Permanently remove {filename(selected)} from this project?</p>
          <button type="button" onClick={remove}>Confirm removal</button>
        </div>}
      </>}
    </div>
    <div className="guidelines">
      <h3>Format a copy</h3>
      <p>Guidelines are read in this tab only. Use selectable text, or enter the rules yourself.</p>
      <label>School guidelines <small>PDF or DOCX · 10 MB max</small>
        <input type="file" accept=".docx,.pdf" onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void analyze(file)
        }}/>
      </label>
      <button type="button" aria-haspopup="dialog" onClick={() => {
        setError('')
        setNotice('')
        setDialogOpen(true)
      }}>{review ? 'Review detected rules' : 'Enter rules manually'}</button>
      {dialogOpen && <dialog onClose={() => setDialogOpen(false)} className="formattingDialog" ref={dialog} aria-labelledby="formatting-title">
        <div className="formattingHeading">
          <h3 id="formatting-title">{review ? 'Review detected rules' : 'Manual formatting'}</h3>
          <button type="button" aria-label="Close formatting" onClick={() => dialog.current?.close()}><X size={22}/></button>
        </div>
        {ruleForm}
        {error && <p role="alert">{error}</p>}
        <p role="status">{busy || notice}</p>
      </dialog>}
    </div>
    {!dialogOpen && <>
      {error && <p role="alert">{error}</p>}
      <p role="status">{busy || notice}</p>
    </>}
  </fieldset>
}
