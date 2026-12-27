import assert from 'node:assert/strict'

export function revisionFixture(tables) {
  const group = {code:null,requests:[],roles:[],reviews:[],history:[]}
  const records = []
  return (path,{op,project,details:d={}}) => {
    if (op==='generate') {
      group.code='ABCDEF123456'
      group.requests=[{id:'new',name:'Sam',email:'sam@example.invalid'}]
    }
    if (op==='approve') group.requests=[]
    if (op==='role') group.roles=[{id:d.person,role:d.role,duties:d.duties}]
    if (op==='review') group.reviews=[{subject:d.person,score:Number(d.score),feedback:d.feedback}]
    if (op==='record') {
      records.unshift({id:'c',project,author:'partner',date:d.date,adviser:d.adviser,
        items:d.items.map((feedback,i)=>({feedback,id:String(i+1)}))})
      group.history=[{name:'Lee',actor:'partner',event:'Recorded consultation with',title:d.adviser,at:new Date().toISOString()}]
    }
    if (op==='convert') {
      const item=records[0].items.find(it=>it.id===d.id)
      item.task='linked'
      tables.tasks.unshift({id:item.task,title:d.title,description:item.feedback,assignee_id:d.assignee,
        status:'todo',project_id:project,due_date:d.due,priority:'medium',updated_at:new Date().toISOString()})
    }
    if (op==='read' && path.endsWith('group_action')) return group
    if (op==='read') return records.filter(m=>m.project===project).map(m=>({...m,items:m.items.map(item=>{
      const t=tables.tasks.find(t=>t.id===item.task)
      return {...item,status:t?.status,due:t?.due_date,assignee:t?.assignee_id}
    })}))
    return {}
  }
}

export async function checkOwner(page,snapshot) {
  const click = text=>page.getByText(text,{exact:true}).click()
  const button = name=>page.getByRole('button',{name,exact:true})
  const nav = name=>page.getByRole('navigation').getByRole('link',{name,exact:true}).click()
  await click('Project code and join requests (0)')
  await button('Generate code').click()
  await page.getByText('ABCDEF123456',{exact:true}).waitFor()
  page.once('dialog',d=>d.accept())
  await button('Approve').click()
  await button('Approve').waitFor({state:'hidden'})
  await click('Roles and responsibilities')
  await click('Edit role for Lee')
  await page.getByLabel('Role',{exact:true}).fill('Research lead')
  await page.getByLabel('Responsibilities').fill('Manage the survey')
  await button('Save role').click()
  await page.getByText('Role saved.').waitFor()
  await nav('Consultations')
  await page.getByLabel('Adviser',{exact:true}).fill('Dr. Cruz')
  const localDate = await page.evaluate(() => new Intl.DateTimeFormat('sv-SE').format(new Date()))
  assert.equal(await page.getByLabel('Consultation date').inputValue(), localDate)
  await page.getByLabel('Consultation date').fill('2026-12-15')
  await page.getByLabel('Recommendations').fill('Revise research objectives\nImprove database design')
  await button('Save consultation').click()
  await page.getByText('Revise research objectives',{exact:true}).waitFor()
  await page.locator('.convert summary').first().click()
  await page.getByRole('combobox',{name:'Assigned to'}).selectOption('partner')
  await page.locator('.convert[open]').getByLabel('Due date (optional)').fill('2027-01-01')
  await button('Assign task').click()
  await page.getByLabel('Status of Revise research objectives').selectOption('done')
  await page.getByText('1 of 2 completed').waitFor()
  await page.getByText('Dec 15, 2026 · Dr. Cruz', {exact:true}).waitFor()
  await page.getByText('Due Jan 1, 2027', {exact:true}).waitFor()
  await snapshot(page,'revisions')
  await page.setViewportSize({width:320,height:760})
  await snapshot(page,'revisions-mobile')
  await page.setViewportSize({width:1280,height:800})
  await nav('Tasks')
  await page.getByText(/^Completed \(\d+\)$/).click()
  await button('Reopen Revise research objectives').waitFor()
  await nav('Team')
  await page.getByText('1 of 2 done · 0 in progress').waitFor()
  await click('Contribution history')
  await page.getByText('Dr. Cruz',{exact:true}).waitFor()
}

export async function checkMember(page,snapshot) {
  await page.getByText('Confidential peer evaluations',{exact:true}).click()
  await page.getByRole('combobox',{name:'Evaluate a groupmate'}).selectOption('partner')
  await page.getByRole('combobox',{name:'Contribution score'}).selectOption('5')
  await page.getByLabel('Private comment').fill('Clear communication')
  await page.getByRole('button',{name:'Submit evaluation'}).click()
  await page.getByText('Evaluation saved.').waitFor()
  assert.equal(await page.getByText(/Project code and join requests/).count(),0)
  await snapshot(page,'peer')
}
