# H2 TimeBlock Planner

Personal time-blocking web app inspired by a paper daily planner. Plan any day with variable-duration blocks, drag-to-reschedule, MITs, capture inbox, shutdown ritual and redraw-from-now; reuse a typical day as a template, review the week, print the day on one A4 page, and install it on a phone.

## Stack

- **Frontend**: React, Vite, TypeScript, Tailwind CSS
- **Backend**: FastAPI, SQLModel, SQLite
- **Deploy**: Docker Compose on Hetzner VPS (`<vps-host>`), behind existing reverse proxy

## Local development (Windows / Cursor)

```bash
git clone <your-repo-url>
cd H2_TimeBlock_Planner
npm install
cp apps/api/.env.example apps/api/.env   # optional; defaults work for local
npm run dev
```

- API: http://127.0.0.1:8000
- Web: http://localhost:5173 (proxies `/api/*` to the API)
- First `npm run dev` creates `apps/api/.venv` and installs Python deps automatically

The local npm launcher opens the planner without signing in. It uses the configured local
admin account so existing planner data stays accessible. Production requires sign-in.

## Tests

```bash
npm test
npm run lint
```

- Backend: pytest, ≥70% coverage; lint with ruff
- Frontend: Vitest + Testing Library, ≥60% coverage; lint with ESLint plus a TypeScript type check
- `npm run build` also type-checks, so a type error fails the Docker image build

## Ship to production

**Prod URL (no domain):** `http://<vps-host>:8090`

The web container in `docker-compose.behind-proxy.yml` publishes host port `8090` → container `:8080` on `0.0.0.0`, so the dashboard is reachable directly via the VPS IP. Port 8080 on the host was already in use by another tool. This is HTTP without TLS — fine for a single-user personal app on a private IP/quick smoke test. Add a reverse proxy (Caddy/Nginx) + domain before sharing the URL with anyone or using it on untrusted networks.

From the repository on local `main`, run:

```bash
bash deploy.sh
```

Commit and push to GitHub before deploying. The local script checks that your clean
`main` matches GitHub. The VPS fetches that commit from GitHub, backs up the database,
rebuilds TimeBlock and checks the API and web endpoints.

Set the SSH destination once with `git config tb.deployHost user@your.vps.ip`, or
pass `VPS_HOST` in the environment. `VPS_DIR` defaults to `/opt/tb`.
Run `bash deploy.sh --dry-run` to check both machines' access to the GitHub revision
before deploying. On Windows, use Git Bash or Git for Windows from PowerShell.

### One-time VPS setup

1. Install Docker, grant the VPS read access to GitHub, and clone the GitHub repo
   to `/opt/tb` with `main` checked out.
2. `cp .env.example .env` and set `ADMIN_USERNAME`, `ADMIN_PASSWORD` (≥16 chars)
3. Configure `/etc/tb/deploy.env`:

   ```bash
   COMPOSE_FILE=docker-compose.behind-proxy.yml
   BACKUP_DIR=/var/backups/tb
   ```

4. Open port `8090/tcp` on the VPS firewall (Hetzner often has an external firewall in the cloud console in addition to `ufw` on the host):

   ```bash
   sudo ufw allow 8090/tcp && sudo ufw reload
   ```

5. `docker compose -f deploy/docker-compose.behind-proxy.yml up -d --build`
6. Cron backup: `0 3 * * * /opt/tb/deploy/backups/backup.sh`

### Sanity checks

```bash
# inside api container (via deploy.sh healthcheck loop)
docker compose -f deploy/docker-compose.behind-proxy.yml exec api curl -fsS http://localhost:8000/api/healthz

# on host / from your laptop — should both work
curl -fsS http://127.0.0.1:8090/healthz
curl -fsS http://<vps-host>:8090/healthz
```

Then open `http://<vps-host>:8090` in a browser.

### Restore

```bash
bash deploy/backups/restore.sh /var/backups/tb/2026-07-01.sql
```

## Features

- Daily schedule on a 15-minute grid: click to add, drag to create/move/resize with a mouse; on phones the grid scrolls and a tap adds or opens a block
- Hours shown: "Fit" follows the plan and the current time, "Custom" pins a fixed window
- Now line, Add block in the next free slot, Undo after deleting a block
- Categories: deep, shallow, break, meeting, buffer
- Block statuses: planned, in_progress, done, partial, skipped (an outcome is final)
- Per-day MITs (max 3, editable), capture inbox (drag onto the grid or schedule in the next free slot), notes and grateful list that save as you type
- Shutdown ritual: warnings first, recorded only once confirmed
- Redraw from now: closes out planned blocks that have already started
- Day templates: save a day under a name, apply it to any date (overlapping blocks are skipped)
- Week view: Monday–Sunday with blocks, deep-work progress and shutdowns
- Print: one A4 page, schedule plus priorities, inbox and notes
- Installable web app with the last loaded days readable offline (needs HTTPS in production, see below)
- Header metrics: deep hours planned/done, shutdown streak
- Single-user auth with bcrypt, httpOnly session cookie, login rate limit (5 / 15 min per IP)

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `T` | Today |
| `←` `→` | Previous / next day (week in week view) |
| `D` / `W` | Day view / week view |
| `N` | New block in the next free slot |
| `C` | Capture to the inbox |
| `P` | Print |
| `?` | List of shortcuts |

In the block editor `Enter` saves (`Ctrl`/`Cmd`+`Enter` from the notes box) and `Esc` closes.

## Install on a phone

Browsers only allow installing a web app, and keeping data for offline use, on an HTTPS address (or `localhost`). The production URL above is plain HTTP on an IP address, so until the app is served over HTTPS on a domain the install option will not appear and nothing is cached offline. Everything else works as before.

## Timezone

Display: `Europe/London`. Storage: UTC. The API returns every timestamp with an explicit UTC offset (`Z`); without it browsers read the time as local and blocks showed an hour early during British Summer Time.

## Reference

Visual inspiration: [docs/reference-template.png](docs/reference-template.png)

## License

Private / personal use.
