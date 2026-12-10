// Builds the .hf-space/ folder to upload to a Hugging Face Docker Space (free demo; see deploy/hf-space/README.md).
// Copies only what the demo image needs. Never copies .env files, node_modules or saved emulator data.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, ".hf-space");
const paths = [
  "requirements.txt", "contracts", "engine", "api", "web", "firestore.rules", "storage.rules",
  "scripts/seed.py", "scripts/dev_emulator_setup.py", "deploy/hf-space",
];
const skip = (p) => {
  const rel = relative(root, p).split(sep).join("/");
  const name = rel.split("/").pop();
  return name.startsWith(".env") || rel.includes("node_modules") || rel.includes("__pycache__")
    || rel === "web/dist" || rel.startsWith("engine/eval/videos") || name === "tsconfig.tsbuildinfo";
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const p of paths) {
  const src = join(root, p);
  if (!existsSync(src)) continue;
  cpSync(src, join(out, p), { recursive: true, filter: (s) => !skip(s) });
}
cpSync(join(root, "deploy/hf-space/Dockerfile"), join(out, "Dockerfile"));
cpSync(join(root, "deploy/hf-space/Dockerfile.dockerignore"), join(out, ".dockerignore"));
writeFileSync(join(out, "README.md"), readFileSync(join(root, "deploy/hf-space/SPACE_README.md"), "utf8"));
console.log(`Ready: ${out}\nUpload everything inside this folder to your Hugging Face Space (see deploy/hf-space/README.md).`);
