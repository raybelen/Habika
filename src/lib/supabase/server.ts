import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

type Options = {
  readOnly?: boolean
  deferred?: Array<() => void>
}

export async function createClient({ readOnly = false, deferred }: Options = {}) {
  const store = await cookies()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll(values) {
          // Proxy refreshes the session before Server Components read cookies.
          if (readOnly) return
          const write = () => values.forEach(({ name, value, options }) => store.set(name, value, options))
          if (deferred) deferred.push(write)
          else write()
        },
      },
    },
  )
}
