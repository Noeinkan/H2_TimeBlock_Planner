# H2 TimeBlock Planner

Personal time-blocking web app inspired by a paper daily planner. Plan today or tomorrow with variable-duration blocks, drag-to-reschedule, MITs, capture inbox, shutdown ritual, and redraw-from-now.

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

Default local login (from `apps/api/.env.example`):

- Username: `admin`
- Password: `local-dev-password16`

## Tests

```bash
npm test
```

- Backend: pytest, ≥70% coverage
- Frontend: Vitest + Testing Library, ≥60% coverage

## Ship to production

**Prod URL (no domain):** `http://<vps-host>:8090`

The web container in `docker-compose.behind-proxy.yml` publishes host port `8090` → container `:8080` on `0.0.0.0`, so the dashboard is reachable directly via the VPS IP. Port 8080 on the host was already in use by another tool. This is HTTP without TLS — fine for a single-user personal app on a private IP/quick smoke test. Add a reverse proxy (Caddy/Nginx) + domain before sharing the URL with anyone or using it on untrusted networks.

The VPS host is deliberately **not** stored in this repo. Set it in your shell before
using any deploy script (`deploy.sh`, `deploy/set-prod-admin.ps1`, `deploy/rotate-prod-admin.ps1`):

```bash
export VPS_HOST=root@your.vps.ip     # bash
$env:VPS_HOST = 'root@your.vps.ip'   # PowerShell
```

**Local:**

```bash
git add -A && git commit -m "feat: …" && git push origin main
```

**On VPS (`<vps-host>`):**

```bash
ssh root@<vps-host>   # or your deploy user
cd /opt/tb
bash deploy/deploy.sh
```

### One-time VPS setup

1. Install Docker and clone the repo to `/opt/tb`
2. `cp .env.example .env` and set `ADMIN_USERNAME`, `ADMIN_PASSWORD` (≥16 chars)
3. Configure `/etc/tb/deploy.env`:

   ```bash
   GIT_REMOTE=git@github.com:youruser/h2-timeblock-planner.git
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

- Daily schedule with 15-minute grid, drag create/move/resize (pointer events, touch-friendly)
- Categories: deep, shallow, break, meeting, buffer
- Block statuses: planned, in_progress, done, partial, skipped
- Per-day MITs (max 3), capture inbox, notes, grateful list
- Shutdown ritual with warnings (non-blocking)
- Redraw from now
- Header metrics: deep hours planned/done, shutdown streak
- Single-user auth with bcrypt, httpOnly session cookie, login rate limit (5 / 15 min per IP)

## Timezone

Display: `Europe/London`. Storage: UTC ISO strings.

## Reference

Visual inspiration: [docs/reference-template.png](docs/reference-template.png)

## License

Private / personal use.
