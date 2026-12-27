# Habika

Next.js App Router, React, TypeScript and hosted Supabase.

## Development

Use Node.js 24 and npm. Run `npm ci` for a fresh checkout. The development dependencies include a pinned Node runtime for npm scripts.

Copy `.env.example` to `.env.local` if missing. Use the project URL and publishable key from the Habika dashboard. Never put a secret or service role key in public environment variables.

Run `npm run dev` and open http://localhost:3000. Use that exact host and port for account tests.

## Real-world testing

Run `npm run check:production` with Chrome installed. The script builds an isolated copy under `build/`, runs the student workflows against local fixtures, and removes the copy. Set `HABIKA_TIMEZONE` to an IANA time zone such as `Asia/Manila` or `America/Los_Angeles` to check calendar behavior. This does not test live mail, real students or hosted file storage.

For a supervised pilot, use a disposable project, a sample manuscript and three consenting students in separate browser profiles. Keep real student work and private comments out of test reports.

| Step | Expected result |
| --- | --- |
| Owner generates a code. Two students request access. | Neither can open the project before approval. Both see it after approval and refresh. |
| Assign a research lead and record two adviser recommendations. Convert one to a task due next Monday. | The lead sees the task in the correct week. The other student can read it but cannot update it. |
| The lead completes the revision on a phone. Refresh the owner's workspace. | Consultations, Tasks and Team agree on completion. Contribution history credits the lead. |
| Both members submit distinct sample evaluations. | Each sees only their own submission. The owner sees both results without reviewer names. Neither submission appears in history. |
| Upload a sample DOCX. Have a member download it, then remove that member and retry from their open tab. | A new download fails after removal. Already downloaded copies remain on the device. |

Record the commit, device, browser, time zone, step, expected and observed behavior, and pass or fail. Stop the pilot if another student's private data is visible. Archive the test project when finished.

## Student accounts

Use `/sign-up` or `/sign-in` to start. Supabase sends confirmation and recovery links to the configured Site URL. The root proxy forwards email codes to `/auth/callback`. Open the latest link in the same browser profile that requested it so the PKCE verifier cookie is available. Before deployment, set the hosted Supabase Auth Site URL to the public HTTPS origin and verify outbound email delivery.

A signed-in student without a name goes to `/onboarding`. The name is required. School, program and year level are optional. The protected `/workspace` dashboard shows the saved profile and non-archived projects. Start a project with a title and optional target date. Add tasks, check off finished work, or reopen a task from Completed. Open tasks appear in deadline order, eight per page. The progress percentage uses all tasks in the selected project. The sidebar lists the three most recent notes and references and their full counts. Demo changes stay separate from student data.

### Workspace navigation and tasks

Use the sidebar or the mobile navigation menu to switch projects and open Dashboard, Weekly planner, Tasks, Deadlines, Notes or Manuscripts. The dashboard shows recent notes and references.

**Weekly planner** combines dated tasks and project targets across all non-archived projects. Each week runs from Monday to Sunday. The current day uses your browser’s local date. Move between weeks, filter by project, hide completed work, or use the plus beside a day to schedule a task. Use the pencil to change a due date. Tasks without a due date stay in Tasks. Selecting a project in the sidebar from the planner opens its dashboard.

In Tasks, choose a priority when creating a task. Use the pencil to edit the title, details, status, priority and due date or confirm permanent deletion. Priority filters leave overall project progress unchanged. Deadlines lists dated open tasks in due-date order. Today and overdue labels follow the browser’s local date.

### Notes and brainstorming

Open **Notes** in the workspace sidebar. Create a blank note, or start with a topic idea, research question or adviser feedback prompt. Click **Save note** to keep it in the selected project. Notes are plain text with a 150-character title and up to 50,000 characters of text. Pinned notes appear first. Search checks titles and text across the current project.

Select a note to edit or delete it. If another tab saved changes, copy your unsaved text before reloading. The list-plus icon starts a separate task with the note title and an optional due date. The dashboard links directly to the three most recently updated notes.

### Team collaboration

Owners open Team, select the project and enter a groupmate’s email. Invitations appear inside Habika only. The recipient signs in with the matching confirmed email and accepts under Team within seven days. No email is sent. Owners can revoke pending invitations, assign tasks, and remove members. Members can leave. Archiving suspends member access and restoring the project restores membership access.

Members see project details, member names, task progress, all notes and all manuscripts. They can download drafts and format local copies. They can change only their assigned task statuses. Owner-only controls include note edits, uploads, file removal, project changes and task creation. Removing a member unassigns their tasks and retains completed work. Downloads already saved outside Habika cannot be recalled.

Team shows assigned, completed, in-progress and overdue task counts. It refreshes every minute while visible and when returning to the tab. Use Refresh for an immediate check. The access tests in `supabase/tests/team_collaboration.sql` run in one rolled-back transaction with temporary accounts.

Owners can also generate a seven-day project code. Students enter it in Team and wait for owner approval. Replacing or disabling the code clears pending code requests. A departing member invalidates the code. Owners can describe each person's role and responsibilities without changing permissions.

Contribution history covers task and note activity and consultations from the time tracking was enabled. Peer evaluations stay out of this history. Members can submit or update a score from 1 to 5 and a comment per teammate. They can only read their own submissions. Owners see the person evaluated, score and comment. Small groups or identifying comments can still reveal a reviewer.

### Consultations and revisions

Any project participant can record an adviser, meeting date and one recommendation per line under Consultations. The owner can convert each recommendation into an assigned task with an optional deadline. The tracker shows the task's current assignee and status. Deleting the task preserves the recommendation for reassignment. Run `supabase/tests/team_management.sql` as one transaction to check access, evaluation privacy and revision tracking.

### Managing projects

Choose **Edit project** to change the title, description, stage, start date or target date. Dates are optional. The target cannot precede the start. Stage is set manually and task progress is calculated independently. If you save a newer version in another tab, reload before editing again.

Choose **Archive project** and confirm to hide it from the active list. Open **Archived projects**, select **Restore project**, and choose a stage to bring it back with its tasks, notes and references. Archiving replaces the previous stage.

### Manuscripts

Open **Manuscripts** under the selected project. Upload a DOCX (up to 10 MiB) to save a new original, preview the extracted text or download the file. Supabase Storage uses a private `manuscripts` bucket with project ownership policies. Each upload has a unique path. Archiving retains the drafts. Removing a draft requires confirmation. Before implementing permanent project deletion, remove its files through the Storage API to avoid orphaned objects.

Choose a text PDF or DOCX guide (up to 10 MiB). The browser looks for explicit English rules for font, size, line spacing, alignment, paper and margins. Check matched excerpts, fill in missing or conflicting values and confirm before exporting. Scanned guides need manual entry. The guide and rules last only in the current project view.

The DOCX export edits normal body paragraphs and section settings. It skips styled headings, numbered lists and tables. Manually styled paragraphs may still be treated as body text. Check headings, citations, figures and page breaks yourself. PDF conversion uses Ream with local Tinos and Arimo substitutes from the Expo Google Fonts packages (licenses in `public/pdf-fonts`). Layout and unsupported glyphs can differ from Word. Neither export replaces the stored original.

Run `npm run check:accounts` for the browser workflow with simulated Storage. Run `supabase/tests/manuscripts.sql` as postgres in a single session to test storage policies in a rolled-back transaction.

### Brevo transactional email

Supabase Auth sends confirmation and recovery messages through Brevo. The Next.js app only uses the Supabase publishable key. Keep all SMTP credentials out of the application environment and source control.

From the repository root in PowerShell, with the Supabase CLI signed in:

- `./scripts/brevo/setup.ps1 -Preview` compares the email settings with placeholder login and sender values. It makes no remote changes.
- `./scripts/brevo/setup.ps1` prompts for the [Brevo SMTP login and SMTP key](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP) and verified sender address. The last prompt applies the settings to hosted Habika. Use a dedicated SMTP key. The script restores the original environment on exit.
- The isolated config sets the sender name to Habika, relay to `smtp-relay.brevo.com` on port 587, and Supabase Auth to 30 emails per hour. Brevo separately enforces the account's daily allowance. The script checks settings, not delivery or key validity.
- Verify with a real recipient inbox. Register at `http://localhost:3000/sign-up`, open the latest confirmation link in the same browser, complete onboarding, and sign out. Then request a reset, open the new link, change the password, sign out and sign in again. If a message is missing, check Brevo's transactional logs and Supabase Auth logs before retrying.

## Verification

- `npm run check:accounts` runs Chrome against temporary local Auth and profile fixtures. Install Chrome and stop the Next development server first. This tests browser navigation, form errors, cookies, callbacks, onboarding, project switching, task progress, pagination, recovery and sign-out without sending emails or changing hosted data.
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
