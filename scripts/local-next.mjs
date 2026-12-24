import { spawnSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const mode = process.argv[2];
if (!["dev", "build"].includes(mode)) throw new Error("Expected dev or build");
// Existing env files cannot override these explicitly provided process values.
const env = { ...process.env, DATABASE_URL: "", VERCEL: "" };
for (const script of ["scripts/build-flags.mjs", "scripts/scan-photos.mjs"]) {
  const result = spawnSync(process.execPath, [script], { env, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log("Local mode: DATABASE_URL is empty; database access uses PGlite only.");
const args = [require.resolve("next/dist/bin/next"), mode];
if (mode === "dev") args.push("-H", "127.0.0.1", ...process.argv.slice(3));
const child = spawn(process.execPath, args, { env, stdio: "inherit" });
child.on("exit", code => process.exit(code ?? 1));
