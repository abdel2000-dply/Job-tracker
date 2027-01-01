# Next Role — Job Tracker

A responsive, multi-user job search workspace with a dashboard, Kanban pipeline, follow-ups, compensation and sponsorship notes, reusable application materials, fit tags, and opportunity comparison. Includes a tool endpoint for a compatible GPT/MCP assistant to import jobs as **To apply**.

## Daily workflow

- **Today** is the focused dashboard: high-fit applications and upcoming follow-ups.
- **Jobs** is the searchable, sortable list. Use the work-arrangement and eligibility filters to narrow the results; open any role to review its details in a read-only drawer before editing.
- **Pipeline** preserves the drag-and-drop desktop board and offers selectable stage tabs on smaller screens.
- **Assistant** shows saved imports grouped by date, a pending-review inbox, token expiry, and a manual JSON import with per-job selection. An active token is not proof that a scheduled assistant is connected.
- **Tasks** includes due, upcoming and recently completed follow-ups. Complete a reminder, postpone by three or seven days, choose a new date, or restore the most recently completed reminder. This does not contact employers or submit applications.

Every job can store a separate, editable plain-text tailored cover letter. Open a job to read and copy it; this is independent of linked reusable material versions.

The latest completed follow-up date and previous due date are optional per-record JSON fields; existing records and the assistant import contract are unchanged. The mobile navigation exposes Today, Jobs, Pipeline, Tasks and More.

## Maintainer handover

See [AGENTS.md](AGENTS.md) for the architecture, coding-agent instructions, security invariants, testing checklist, deployment history and suggested improvements.

Live app: https://job-tracker-delta-tawny.vercel.app/ (Vercel Hobby + Turso). GitHub automatic deploy was not connected at initial handover; verify the deployed revision after code changes.

## Run locally

Node.js 24 or later is required (built-in SQLite and TypeScript stripping).

```sh
npm ci
npm run build
npm start
```

Open http://localhost:3000 and create an account. Each user has their own workspace, application records, profile and documents. Passwords are salted and hashed with scrypt; session and integration tokens are randomly generated and stored only as hashes. Create accounts with real unique email addresses and use strong passwords (12 or more characters). Email verification and password reset are not implemented yet; the email is a login identifier, not verified ownership. Do not use a shared password.

## Hosting on Render

### Free option: Render + Turso

The default `render.yaml` uses a free Render web service and a free [Turso Cloud](https://turso.tech/) database. Accounts, sessions, jobs and uploaded documents are stored in Turso, not in Render's temporary filesystem. No disk or paid database is provisioned.

1. Create a free Turso account at https://turso.tech/ and create a database named `job-tracker`.
2. Copy its database URL and create a database-specific read/write authentication token. In the Turso CLI, these are `turso db show job-tracker --url` and `turso db tokens create job-tracker`. Keep the token private.
3. Create a Render Blueprint using this repository, branch `main`, and `render.yaml`. Confirm the plan is **Free**, with no disk.
4. Enter `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` as secret environment values in Render. Do not commit them or put them in the browser frontend.
5. Deploy. The server creates its tables automatically. Open the assigned HTTPS URL and register. Each account has a separate workspace.
6. Free Render services sleep after inactivity; the first request may take around a minute, including assistant calls. Avoid enabling paid upgrades or overages. Monitor database/storage usage, and back up important data.

The app also supports local SQLite by default for development. If an explicitly configured Turso backend is missing credentials or fails initialization, it fails to start rather than silently saving to temporary storage. Uploaded documents are stored in bounded chunks in Turso (up to 10 MiB per document).

### Alternative free option: Vercel Hobby + Turso

If Render requests billing details even on the free plan, the same project can be hosted on Vercel Hobby for personal, non-commercial use within its free allowances.

1. Import this GitHub repository into [Vercel](https://vercel.com/new). Select the **Hobby** plan, not a paid plan.
2. Keep Vite as the framework preset, `npm run build` as the build command and `dist` as the output directory. The committed `vercel.json` configures the serverless API and MCP routes.
3. Add `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` and `STORAGE_BACKEND=turso` as server-side environment variables for Production in the project settings. Never prefix the token with VITE_. Set Node.js to 24.x. Do not share the token.
4. Deploy. Use your Vercel URL for login and `/mcp`. Files on Vercel are limited to 4 MiB each due to function request limits. Local and Render deployments retain the 10 MiB limit.

The serverless handler has been exercised locally with a simulated Turso service. The initial live Turso/Vercel deployment was also verified on 2026-12-30 for health, registration, login, persistence and separate user workspaces. Repeat relevant checks after code or environment changes. See AGENTS.md for token rotation and deployment notes.

### Optional paid persistent-disk deployment

`render.paid.yaml` is retained as an alternative for a paid Render service with a persistent disk. Use it only if you intentionally choose the paid plan. Keep `/var/data` mounted, back up your data, and run one instance. Changing the storage backend does not migrate existing data automatically.

For a custom domain, set `PUBLIC_URL` to the exact public HTTPS origin (no path). For other hosts, the Dockerfile runs the same app: attach a writable persistent volume at `/data`, set `PUBLIC_URL`, expose port 3000 behind HTTPS, and configure your host's reverse proxy. The container runs as the non-root `node` user. Use `NODE_ENV=production` with HTTPS; HTTP is for local development only.

## Environment variables

| Variable | Default / purpose |
| --- | --- |
| `PORT` | 3000 (Render provides its own) |
| `DATA_DIR` | `./data` locally; persistent disk path for SQLite hosting |
| `STORAGE_BACKEND` | Set to `turso` for the free deployment |
| `TURSO_DATABASE_URL` | Turso database URL (server only) |
| `TURSO_AUTH_TOKEN` | Database-specific read/write token (secret; server only) |
| `PUBLIC_URL` | Exact origin; defaults to `RENDER_EXTERNAL_URL` on Render or `http://localhost:3000` locally |
| `NODE_ENV` | Set to `production` for hosting; requires HTTPS URL |
| `ALLOW_SIGNUP` | `true`; set `false` to disable new registrations |

## Assistant integration

Open **Assistant** (also linked from My profile), generate an assistant token if you do not already have one, and configure a compatible MCP client to use `https://your-host/mcp` with an `Authorization: Bearer <token>` header. Tokens expire after one year; creating a new one revokes the previous one. Do not share them. The tools are `get_next_role_profile`, `list_next_role_jobs`, `add_next_role_jobs`, and `set_next_role_cover_letters`. New imports accept an optional `coverLetter` (plain text, up to 10,000 characters). To fill existing jobs, list them first (all pages), then call `set_next_role_cover_letters` with `{jobs:[{id,revision,coverLetter}]}` in batches up to 20. It only updates this field, uses optimistic revision checks, and skips existing letters unless `replace:true` is explicitly requested. It never sends or applies. New jobs land in To apply, with duplicate detection that preserves prior stages. The standalone endpoint uses bearer auth; the original ChatGPT Sites plugin continues to point at the original Site. It is not automatically registered as a new ChatGPT connector by deploying this repository. Clients must support this endpoint and bearer authentication.

If an assistant cannot connect, copy the prompt from the Assistant page. Paste or upload a JSON object with a `jobs` array of 1–20 items, then preview and select the jobs to import. The browser import uses the same strict schema and deduplication as MCP, checks the signed-in workspace, and does not require an assistant token. New records start in To apply; duplicates remain unchanged. A matched job's existing cover letter and status are preserved. Both methods populate the Assistant inbox. The recent-import view groups saved jobs by their discovery date (in the user's local timezone), so it reflects saved opportunities rather than every attempted run. The account token status is derived from the server and shows expiry; rotating or revoking the token interrupts any assistant using it.

## Verify

```sh
npm run typecheck
npm run build
npm test
```

Tests launch the actual server against a temporary SQLite database and a local mock of the Turso HTTP API, and test sign-up, login, logout, user isolation, file access, persistence across restart, and assistant token access. A live Turso deployment requires a real database; repeat smoke tests after configuration or deployment changes. The initial live deployment passed the checks described above. Production data, CVs, live application records, and Site credentials are excluded. The independent deployment starts with an empty database.

Built with React, TypeScript, Vite, Node.js, SQLite, and Zod. The frontend is a standalone adaptation of the original Next Role Sites application.
