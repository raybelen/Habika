# Habika

Next.js App Router, React, TypeScript and hosted Supabase.

## Development

Use Node.js 24 and npm. Run `npm ci` for a fresh checkout. The development dependencies include a pinned Node runtime for npm scripts.

Copy `.env.example` to `.env.local` if missing. Use the project URL and publishable key from the Habika dashboard. Never put a secret or service role key in public environment variables.

Run `npm run dev` and open http://localhost:3000. Use that exact host and port for account tests.

## Student accounts

Use `/sign-up` or `/sign-in` to start. Supabase sends confirmation and recovery links to the configured Site URL. The root proxy forwards email codes to `/auth/callback`. Open the latest link in the same browser profile that requested it so the PKCE verifier cookie is available. Before deployment, set the hosted Supabase Auth Site URL to the public HTTPS origin and verify outbound email delivery.

A signed-in student without a name goes to `/onboarding`. The name is required. School, program and year level are optional. The protected `/workspace` page shows the saved profile and links to editing and the public demo. Demo changes stay separate from student data.

### Brevo transactional email

Supabase Auth sends confirmation and recovery messages through Brevo. The Next.js app only uses the Supabase publishable key. Keep all SMTP credentials out of the application environment and source control.

From the repository root in PowerShell, with the Supabase CLI signed in:

- `./scripts/brevo/setup.ps1 -Preview` compares the email settings with placeholder login and sender values. It makes no remote changes.
- `./scripts/brevo/setup.ps1` prompts for the [Brevo SMTP login and SMTP key](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP) and verified sender address. The last prompt applies the settings to hosted Habika. Use a dedicated SMTP key. The script restores the original environment on exit.
- The isolated config sets the sender name to Habika, relay to `smtp-relay.brevo.com` on port 587, and Supabase Auth to 30 emails per hour. Brevo separately enforces the account's daily allowance. The script checks settings, not delivery or key validity.
- Verify with a real recipient inbox. Register at `http://localhost:3000/sign-up`, open the latest confirmation link in the same browser, complete onboarding, and sign out. Then request a reset, open the new link, change the password, sign out and sign in again. If a message is missing, check Brevo's transactional logs and Supabase Auth logs before retrying.

## Verification

- `npm run check:accounts` runs Chrome against temporary local Auth and profile fixtures. Install Chrome and stop the Next development server first. This tests browser navigation, form errors, cookies, callbacks, onboarding, recovery and sign-out without sending emails or changing hosted data.
- `npm run lint` checks source files.
- `npm run typecheck` generates route types and checks TypeScript.
- `npm run check:supabase` checks Auth settings and verifies that all five workspace tables reject anonymous reads.
- `npm run build` creates the production build. Run `npm start` to serve it.

## Supabase

The browser and server helpers are in `src/lib/supabase`. Proxy refreshes session cookies. Server Components use the read-only client and verify the user with Auth. Server actions and the callback use the writable client.

The hosted backend works independently of the local CLI. For remote management from a terminal, sign in with `npx supabase login` and run `npx supabase link --project-ref dgbsokypioqtobvenpvr`. The generated local configuration does not mirror hosted settings. No local database is required.

## Student workspace

Supabase Auth creates an empty profile on signup. Students edit their own profile and own their projects. Tasks, notes and research references inherit access through their project. Omit generated IDs and timestamps on writes. The database defaults project ownership to the signed-in user.

- Project stages are `idea`, `planning`, `in_progress`, `completed` and `archived`.
- Task states are `todo`, `in_progress` and `done`. Priorities are `low`, `medium` and `high`. The database sets and clears `completed_at` on status changes.
- Archive projects to preserve their contents. Deleting a project cascades to all its tasks, notes and references. Deleting an Auth user cascades to the entire workspace. Require explicit confirmation in any future deletion UI.

### Database regression test

Run the entire `supabase/tests/student_workspace.sql` file in one SQL Editor session as postgres on a migrated database. It creates temporary Auth users inside a transaction, switches to the authenticated role with each user ID, checks access and constraints, and rolls back. Any failed assertion raises an error. This exercises database policies independently of browser login and email delivery.
