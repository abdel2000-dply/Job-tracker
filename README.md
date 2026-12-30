# Next Role — Job Tracker

A responsive, multi-user job search workspace with a dashboard, Kanban pipeline, follow-ups, compensation and sponsorship notes, reusable application materials, fit tags, and opportunity comparison. Includes a tool endpoint for a compatible GPT/MCP assistant to import jobs as **To apply**.

## Run locally

Node.js 24 or later is required (built-in SQLite and TypeScript stripping).

```sh
npm ci
npm run build
npm start
```

Open http://localhost:3000 and create an account. Each user has their own workspace, application records, profile and documents. Passwords are salted and hashed with scrypt; session and integration tokens are randomly generated and stored only as hashes. Create accounts with real unique email addresses and use strong passwords (12 or more characters). Email verification and password reset are not implemented yet; the email is a login identifier, not verified ownership. Do not use a shared password.

## Hosting on Render

Deploy the GitHub repository using [Render Blueprints](https://dashboard.render.com/blueprints) or create a Node web service. The included `render.yaml` configures the build, start, health check, and a persistent disk. The default blueprint uses a paid Starter service and 5 GB disk; review the cost before deploying. A free ephemeral filesystem is not appropriate for this app's saved accounts, jobs or uploaded files.

1. Connect the repository and choose `main`.
2. Create a Blueprint using `render.yaml` and review the service plan and storage allocation.
3. Once deployed, open the assigned HTTPS URL. Render supplies `RENDER_EXTERNAL_URL` automatically. Sign up with your own account, and have another user register with a different email to check isolation.
4. Keep `/var/data` mounted to preserve SQLite and uploads. Back up the database and files regularly. Use one instance; this storage design is not intended for horizontal scaling. Set `ALLOW_SIGNUP=false` to close registration when desired.

For a custom domain, set `PUBLIC_URL` to the exact public HTTPS origin (no path). For other hosts, the Dockerfile runs the same app: attach a writable persistent volume at `/data`, set `PUBLIC_URL`, expose port 3000 behind HTTPS, and configure your host's reverse proxy. The container runs as the non-root `node` user. Use `NODE_ENV=production` with HTTPS; HTTP is for local development only.

## Environment variables

| Variable | Default / purpose |
| --- | --- |
| `PORT` | 3000 (Render provides its own) |
| `DATA_DIR` | `./data` locally; persistent disk path in production |
| `PUBLIC_URL` | Exact origin; defaults to `RENDER_EXTERNAL_URL` on Render or `http://localhost:3000` locally |
| `NODE_ENV` | Set to `production` for hosting; requires HTTPS URL |
| `ALLOW_SIGNUP` | `true`; set `false` to disable new registrations |

## Assistant integration

Open **My profile**, generate an assistant token, and configure a compatible MCP client to use `https://your-host/mcp` with an `Authorization: Bearer <token>` header. Tokens expire after one year; creating a new one revokes the previous one. Do not share them. The tools are `get_next_role_profile`, `list_next_role_jobs`, `add_next_role_jobs`. New jobs land in To apply, with duplicate detection that preserves prior stages. The standalone endpoint uses bearer auth; the original ChatGPT Sites plugin continues to point at the original Site. It is not automatically registered as a new ChatGPT connector by deploying this repository. Clients must support this endpoint and bearer authentication.

## Verify

```sh
npm run typecheck
npm run build
npm test
```

Tests launch the actual server against a temporary SQLite database and test sign-up, login, logout, user isolation, file access, persistence across restart, and assistant token access. Production data, CVs, live application records, and Site credentials are excluded. The independent deployment starts with an empty database.

Built with React, TypeScript, Vite, Node.js, SQLite, and Zod. The frontend is a standalone adaptation of the original Next Role Sites application.
