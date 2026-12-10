// Runs tests/emulator on fresh Firebase emulators (project demo-bassai-test).
// Usage: npm run test:emulators   — stop `npm run emulators` first (same ports).
// Uses the repo .venv Python when present, so it works on Windows and in CI.
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const venvPython = process.platform === "win32" ? ".venv\\Scripts\\python.exe" : ".venv/bin/python";
const python = existsSync(venvPython) ? venvPython : "python";
const tests = `${python} -m pytest -q tests/emulator`;
const command = "npx --yes firebase-tools@latest emulators:exec --only auth,firestore,storage "
  + `--project demo-bassai-test "${tests}"`;
const result = spawnSync(command, { stdio: "inherit", shell: true });
process.exit(result.status ?? 1);
