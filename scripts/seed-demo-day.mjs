// Seed one plausible day into the local dev database, for screenshots and demos.
//
// The planner is single-user and starts empty, which screenshots as a blank
// grid. This fills today with a realistic mix of block categories and statuses,
// three MITs (one already done), and a capture inbox — all invented, so nothing
// personal ends up in a published capture.
//
//   node scripts/seed-demo-day.mjs            # today, API on :8000
//   API=http://127.0.0.1:8000 node scripts/seed-demo-day.mjs 2026-08-22
//
// Re-running deletes the blocks it created before re-adding them, so the day
// does not accumulate duplicates.

const API = process.env.API || "http://127.0.0.1:8000";
const USER = process.env.ADMIN_USERNAME || "admin";
const PASS = process.env.ADMIN_PASSWORD || "local-dev-password16";

// The hours below are London wall-clock times, as the grid shows them; `at`
// converts them to the UTC instants the API stores (an hour earlier in summer).
const date = process.argv[2] || new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const londonMinutes = (iso) => {
  const [h, m] = new Date(iso)
    .toLocaleTimeString("en-GB", { timeZone: "Europe/London", hourCycle: "h23" })
    .split(":")
    .map(Number);
  return h * 60 + m;
};
const at = (h, m = 0) => {
  const [y, mo, d] = date.split("-").map(Number);
  for (const offset of [0, 1]) {
    const iso = new Date(Date.UTC(y, mo - 1, d, h - offset, m)).toISOString();
    if (londonMinutes(iso) === h * 60 + m) return iso;
  }
  throw new Error(`no UTC instant for ${date} ${h}:${m} London`);
};

const BLOCKS = [
  { h: [7, 0], to: [7, 30], title: "Morning review + plan the day", category: "buffer", status: "done" },
  { h: [7, 30], to: [9, 30], title: "Deep work — EIR clarity engine", category: "deep", status: "done" },
  { h: [9, 30], to: [9, 45], title: "Break", category: "break", status: "done" },
  { h: [9, 45], to: [11, 15], title: "Deep work — BEP validation rules", category: "deep", status: "in_progress" },
  { h: [11, 15], to: [12, 0], title: "Client call — information requirements", category: "meeting", status: "planned" },
  { h: [12, 0], to: [12, 45], title: "Lunch", category: "break", status: "planned" },
  { h: [12, 45], to: [13, 30], title: "Inbox + document control queue", category: "shallow", status: "planned" },
  { h: [13, 30], to: [15, 0], title: "Deep work — model federation audit", category: "deep", status: "planned" },
  { h: [15, 0], to: [15, 30], title: "Buffer", category: "buffer", status: "planned" },
  { h: [15, 30], to: [16, 30], title: "Supplier onboarding walkthrough", category: "meeting", status: "planned" },
  { h: [16, 30], to: [17, 15], title: "Write-up and handover notes", category: "shallow", status: "planned" },
  { h: [17, 15], to: [17, 45], title: "Shutdown ritual", category: "buffer", status: "planned" },
];

const PRIORITIES = [
  { text: "Ship the EIR clarity scoring pass", done: true },
  { text: "Close out the BEP validation rules", done: false },
  { text: "Draft the federation audit findings", done: false },
];

const INBOX = [
  "Ask about the CDE suitability codes on stage 4",
  "Chase the missing TIDP from the MEP supplier",
  "Book the quarterly information-manager review",
  "Read the updated ISO 19650-3 guidance note",
];

let cookie = "";

async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

await call("POST", "/api/auth/login", { username: USER, password: PASS });

// Clear anything a previous run left behind, so the day is idempotent.
const existing = await call("GET", `/api/day/${date}`);
for (const b of existing.blocks) await call("DELETE", `/api/blocks/${b.id}`);

for (const b of BLOCKS) {
  const created = await call("POST", "/api/blocks", {
    date,
    start_utc: at(b.h[0], b.h[1]),
    end_utc: at(b.to[0], b.to[1]),
    title: b.title,
    category: b.category,
  });
  if (b.status !== "planned") {
    await call("PATCH", `/api/blocks/${created.id}`, { status: b.status });
  }
}

if (existing.top_priorities.length === 0) {
  for (const p of PRIORITIES) {
    const created = await call("POST", `/api/day/${date}/priorities`, { text: p.text });
    if (p.done) await call("PATCH", `/api/day/${date}/priorities/${created.id}`, { done: true });
  }
}

if (existing.inbox.length === 0) {
  for (const text of INBOX) await call("POST", `/api/day/${date}/inbox`, { text });
}

await call("PUT", `/api/day/${date}`, {
  notes: "Federation audit needs the supplier's revised TIDP before the findings can be closed.",
  grateful: "The clarity engine finally scored a real EIR end to end.",
});

console.log(`seeded ${date}: ${BLOCKS.length} blocks, ${PRIORITIES.length} priorities, ${INBOX.length} inbox items`);
