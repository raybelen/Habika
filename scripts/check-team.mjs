import { checkOwner, checkMember } from './check-collaboration.mjs'
import assert from 'node:assert/strict'

export function teamFixture(me,tables) {
  const board = {people:[],incoming:[],pending:[]}
  return {
    board,
    request({op,project,item,person,detail}) {
      if (op === 'read') return board
      if (op === 'invite') board.pending.push({project,id:'invitation',email:detail})
      if (op === 'cancel') board.pending=[]
      if (op === 'assign') tables.tasks.find(t=>t.id===item).assignee_id=person
      if (op === 'status') tables.tasks.find(t=>t.id===item).status=detail
      if (op === 'accept') {
        board.incoming=[]
        board.people.push({id:me,name:'Student',project},{id:'partner',name:'Lee',project})
        tables.projects.push({id:project,owner_id:'partner',title:'Group study',status:'planning'})
        tables.tasks.push({id:'shared',project_id:project,title:'Collect data',status:'todo',assignee_id:me},
          {id:'other',project_id:project,title:'Submit proposal',status:'todo',assignee_id:'partner'})
        tables.notes.push({project_id:project,id:'note',title:'Shared research',content:'Survey results',updated_at:new Date().toISOString()})
      }
      return {}
    },
  }
}

export async function checkTeam(page,team,snapshot) {
  const button = name=>page.getByRole('button',{name,exact:true})
  const nav = name=>page.getByRole('navigation').getByRole('link',{name,exact:true}).click()
  team.board.people.push({id:'partner',name:'Lee',project:'1'})
  await nav('Team')
  await page.getByLabel('Groupmate email').fill('partner@example.invalid')
  await button('Invite to project').click()
  await page.getByText('Pending',{exact:true}).waitFor()
  await button('Cancel invite').click()
  await page.getByText('Invitation cancelled.').waitFor()
  await page.getByLabel('Assign Review related studies').selectOption('partner')
  await page.getByText('0 of 1 done · 0 in progress').waitFor()
  await checkOwner(page,snapshot)
  team.board.incoming.push({id:'received',project:'4',title:'Group study',name:'Lee'})
  await page.reload({waitUntil:'networkidle'})
  await button('Accept').click()
  await button('Leave project').waitFor()
  await checkMember(page,snapshot)
  assert.equal(await button('Invite to project').count(),0)
  assert.equal(await page.getByLabel('Status of Submit proposal').count(),0)
  await page.getByLabel('Status of Collect data').selectOption('in_progress')
  await page.getByText('0 of 1 done · 1 in progress').waitFor()
  await snapshot(page,'team')
  await page.getByLabel('My tasks only').check()
  assert.equal(await page.getByText('Submit proposal').count(),0)
  await page.setViewportSize({width:320,height:700})
  await snapshot(page,'team-small')
  await page.setViewportSize({width:1280,height:800})
  await nav('Tasks')
  await page.getByText('Collect data',{exact:true}).waitFor()
  await page.getByLabel('Status of Collect data').selectOption('done')
  await page.getByText('Completed (1)').waitFor()
  assert.equal(await page.getByLabel('Status of Submit proposal').count(),0)
  assert.equal(await button('Add task').count(),0)
  assert.equal(await button('Edit project').count(),0)
  await nav('Notes')
  await button('Open note: Shared research').click()
  await page.getByRole('dialog').getByText('Survey results').waitFor()
  assert.equal(await button('Save note').count(),0)
  await button('Close note').click()
  await nav('Manuscripts')
  await page.getByText('Original drafts').waitFor()
  assert.equal(await page.getByLabel('Upload manuscript').count(),0)
  await nav('Dashboard')
}
