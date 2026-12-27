export const stages: Record<string, string> = {
  idea: 'Idea', planning: 'Planning', in_progress: 'In progress', completed: 'Completed',
}

export type Project = {
  id: string
  owner_id: string
  shared: boolean
  title: string
  description: string | null
  status: string
  start_date: string | null
  target_date: string | null
  updated_at: string
}
