import { existsSync, mkdirSync, writeFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const apiRoot = join(__dirname, "..");
const venvDir = join(apiRoot, ".venv");
const isWin = process.platform === "win32";
const pythonBin = join(venvDir, isWin ? "Scripts" : "bin", isWin ? "python.exe" : "python");
const pipBin = join(venvDir, isWin ? "Scripts" : "bin", isWin ? "pip.exe" : "pip");

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: apiRoot, ...opts });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

if (!existsSync(venvDir)) {
  console.log("Creating Python venv...");
  run("python", ["-m", "venv", venvDir]);
}

const marker = join(venvDir, ".deps-installed");
if (!existsSync(marker)) {
  console.log("Installing Python dependencies...");
  run(pipBin, ["install", "-r", "requirements.txt"]);
  writeFileSync(marker, new Date().toISOString());
}

export { pythonBin, apiRoot };
