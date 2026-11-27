import { spawn } from "child_process";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const apiRoot = join(__dirname, "..");
const isWin = process.platform === "win32";
const pythonBin = join(apiRoot, ".venv", isWin ? "Scripts" : "bin", isWin ? "python.exe" : "python");

// Extra CLI args pass through, e.g. `npm run lint -- --fix`.
const child = spawn(
  pythonBin,
  ["-m", "ruff", "check", "app", "local_api.py", "tests", ...process.argv.slice(2)],
  { cwd: apiRoot, stdio: "inherit", env: { ...process.env } }
);

child.on("exit", (code) => process.exit(code ?? 0));
