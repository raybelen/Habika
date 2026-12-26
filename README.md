# Habika

Next.js App Router, React, TypeScript and hosted Supabase.

## Development

Use Node.js 24 and npm. Run `npm ci` for a fresh checkout. The development dependencies include a pinned Node runtime for npm scripts.

Copy `.env.example` to `.env.local` if missing. Use the project URL and publishable key from the Habika dashboard. Never put a secret or service role key in public environment variables.

Run `npm run dev` and open http://localhost:3000.

## Verification

- `npm run lint` checks source files.
- `npm run typecheck` generates route types and checks TypeScript.
- `npm run check:supabase` checks Auth settings and sends a zero-row request to the Data API. A missing probe table is expected. This does not test user sign-in or row permissions.
- `npm run build` creates the production build. Run `npm start` to serve it.

## Supabase

The browser and server helpers are in `src/lib/supabase`. Use the server helper in a route handler or server action where cookies can be written. Add session refresh handling when building authenticated pages.

The hosted backend works independently of the local CLI. For remote management from a terminal, sign in with `npx supabase login` and run `npx supabase link --project-ref dgbsokypioqtobvenpvr`. The generated local configuration does not mirror hosted settings. No local database is required.
