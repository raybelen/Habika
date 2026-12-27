export const priorities = ['low','medium','high'] as const
export const statuses = {todo:'To do', in_progress:'In progress', done:'Completed'}
export type Task = {
  id:string
  assignee_id:string | null
  title:string
  description:string | null
  status:keyof typeof statuses
  priority:typeof priorities[number]
  due_date:string | null
  updated_at:string
}
