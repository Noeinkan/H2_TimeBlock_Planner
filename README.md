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

**Production URL:** https://planner.noeinsolutions.com

The shared Hetzner nginx proxy terminates HTTPS and reaches the web container
over the Docker `edge` network. Only the web service joins that network. The
API and its existing SQLite volume stay on the private Compose network.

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

4. Prepare the shared edge with the `hetzner-site` setup and point the DNS-only
   `planner.noeinsolutions.com` A record at the VPS. The deploy uses the shared
   nginx vhost directory, Certbot webroot and certificate renewal hook.
5. Run `bash deploy.sh` from local `main`.
6. Cron backup: `0 3 * * * /opt/tb/deploy/backups/backup.sh`

### Password recovery

Production sends reset links and password-change alerts only to the owner email
configured in `deploy/docker-compose.behind-proxy.yml`. Set `SMTP_HOST`, `SMTP_PORT`,
`SMTP_USER`, `SMTP_PASS` and `EMAIL_FROM` in the VPS `.env` with an authenticated
sender. Use port 587 with STARTTLS or 465 for implicit TLS. Without these settings
the sign-in page hides password recovery. The first successful installation still
uses `ADMIN_PASSWORD` to seed an empty database. An existing database uses its
stored password hash and does not need the bootstrap password.

### Sanity checks

```bash
curl -fsS https://planner.noeinsolutions.com/healthz
curl -fsS https://planner.noeinsolutions.com/api/healthz
```

Then open https://planner.noeinsolutions.com and sign in.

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

Open https://planner.noeinsolutions.com on your phone and use the browser's
install or Add to Home Screen option. The last loaded days are readable offline.

## Timezone

Display: `Europe/London`. Storage: UTC. The API returns every timestamp with an explicit UTC offset (`Z`); without it browsers read the time as local and blocks showed an hour early during British Summer Time.

## Reference

Visual inspiration: [docs/reference-template.png](docs/reference-template.png)

## License

Private / personal use.
