import Link from 'next/link'
import type { createClient } from '@/lib/supabase/server'
import type { Project } from './project'
import { Planner, type PlannedTask } from './planner'
import { monday, shift, validDay, weekDate } from './week'

type Props = {
  client: Awaited<ReturnType<typeof createClient>>
  projects: Project[]
  selected: string
  week?: string
}

export async function WeeklyPlanner({client,projects,selected,week}:Props) {
  const start = validDay(week) ? monday(week) : null
  const tasks: PlannedTask[] = []
  if (start) {
    const visible = new Set(projects.map(p=>p.id))
    const size = 250
    // RLS limits reads to the student. Exclude archived projects from this week's results.
    for (let offset=0; ; offset+=size) {
      const {data,error,count} = await client.from('tasks')
        .select('id,title,project_id,description,priority,status,due_date,updated_at,assignee_id',{count:'exact'})
        .gte('due_date',start).lte('due_date',shift(start,6))
        .order('due_date').order('id').range(offset,offset+size-1)
      if (error) return <p role="alert">Couldn’t load deadlines. <Link href={'/workspace?section=planner&week='+start}>Try again</Link></p>
      tasks.push(...data.filter(t=>visible.has(t.project_id)))
      if (data.length < size || offset+size >= (count ?? Infinity)) break
    }
  }
  const label = start ? weekDate.formatRange(new Date(start),new Date(shift(start,6))) : ''
  return <Planner label={label} start={start} selected={selected} tasks={tasks}
    projects={projects.map(({id,title,status,target_date,shared})=>({id,title,status,target_date,shared}))}/>
}
