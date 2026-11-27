// Screenshot config for the time-block planner.
//
// Notes for the next run:
//  * `npm run dev` boots the FastAPI backend (:8000, venv created on first run)
//    and Vite (:5173, or the next free port — check the log before assuming).
//  * The app is single-user and behind a login. `setup` signs in once with the
//    local dev credentials from `apps/api/.env.example`; the session cookie then
//    carries across every shot.
//  * The database starts EMPTY, which screenshots as a blank grid. Run
//    `node scripts/seed-demo-day.mjs` first — it fills today with an invented
//    day (blocks, MITs, capture inbox) so no real personal planning is in frame.

const USER = process.env.ADMIN_USERNAME || "admin";
const PASS = process.env.ADMIN_PASSWORD || "local-dev-password16";

export default {
  baseUrl: "http://localhost:5173",
  viewport: { width: 1440, height: 900 },
  colorScheme: "light",

  async setup(page) {
    await page.goto("http://localhost:5173/", { waitUntil: "load" });
    // React mounts after `load`, so counting the button immediately finds zero
    // and the whole run screenshots the login card.
    const signIn = page.getByRole("button", { name: /sign in/i });
    await signIn.waitFor({ state: "visible", timeout: 30_000 });
    await page.getByLabel("Username").fill(USER);
    await page.getByLabel("Password").fill(PASS);
    await signIn.click();
    await signIn.waitFor({ state: "detached", timeout: 30_000 });
    await page.waitForTimeout(1500);
  },

  shots: [
    {
      name: "01-day-grid",
      shows: "A planned day on the grid: deep, shallow, meeting and break blocks, with today's MITs beside it",
      path: "/",
      waitUntil: "load",
      settleMs: 2000,
    },
    {
      name: "02-capture-inbox",
      shows: "The capture inbox and the day's notes, below the grid",
      path: "/",
      waitUntil: "load",
      async prepare(page) {
        await page.waitForTimeout(1500);
        await page.mouse.wheel(0, 900);
        await page.waitForTimeout(800);
      },
      settleMs: 1000,
    },
  ],
};
