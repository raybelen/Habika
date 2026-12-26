# Habika

Next.js App Router, React, TypeScript and hosted Supabase.

## Development

Use Node.js 24 and npm. Run `npm ci` for a fresh checkout. The development dependencies include a pinned Node runtime for npm scripts.

Copy `.env.example` to `.env.local` if missing. Use the project URL and publishable key from the Habika dashboard. Never put a secret or service role key in public environment variables.

Run `npm run dev` and open http://localhost:3000.

## Verification

- `npm run lint` checks source files.
- `npm run typecheck` generates route types and checks TypeScript.
- `npm run check:supabase` checks Auth settings and verifies that all five workspace tables reject anonymous reads.
- `npm run build` creates the production build. Run `npm start` to serve it.

## Supabase

The browser and server helpers are in `src/lib/supabase`. Use the server helper in a route handler or server action where cookies can be written. Add session refresh handling when building authenticated pages.

The hosted backend works independently of the local CLI. For remote management from a terminal, sign in with `npx supabase login` and run `npx supabase link --project-ref dgbsokypioqtobvenpvr`. The generated local configuration does not mirror hosted settings. No local database is required.

## Student workspace

Supabase Auth creates an empty profile on signup. Students edit their own profile and own their projects. Tasks, notes and research references inherit access through their project. Omit generated IDs and timestamps on writes. The database defaults project ownership to the signed-in user.

- Project stages are `idea`, `planning`, `in_progress`, `completed` and `archived`.
- Task states are `todo`, `in_progress` and `done`. Priorities are `low`, `medium` and `high`. The database sets and clears `completed_at` on status changes.
- Archive projects to preserve their contents. Deleting a project cascades to all its tasks, notes and references. Deleting an Auth user cascades to the entire workspace. Require explicit confirmation in any future deletion UI.

### Database regression test

Run the entire `supabase/tests/student_workspace.sql` file in one SQL Editor session as postgres on a migrated database. It creates temporary Auth users inside a transaction, switches to the authenticated role with each user ID, checks access and constraints, and rolls back. Any failed assertion raises an error. This exercises database policies independently of browser login and email delivery.
