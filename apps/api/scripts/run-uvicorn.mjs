import { spawn } from "child_process";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { existsSync } from "fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const apiRoot = join(__dirname, "..");
const isWin = process.platform === "win32";
const pythonBin = join(apiRoot, ".venv", isWin ? "Scripts" : "bin", isWin ? "python.exe" : "python");

const reload = process.argv.includes("--reload");
const args = ["-m", "uvicorn", "local_api:app", "--host", "127.0.0.1", "--port", "8000"];
if (reload) args.push("--reload");

const child = spawn(pythonBin, args, {
  cwd: apiRoot,
  stdio: "inherit",
  env: { ...process.env },
});

child.on("exit", (code) => process.exit(code ?? 0));
