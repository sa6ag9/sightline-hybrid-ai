/**
 * make-bundle.mjs — build the deployable bundle and record it
 * reproducibly (Wave 3, finding #86).
 *
 * TEST-LOG §4b cited a deploy bundle (`sightline-hosting.zip`) that
 * was produced by the hosted copy and never existed in this repo.
 * This script produces the bundle FROM THIS TREE:
 *
 *   node scripts/make-bundle.mjs
 *
 * It runs the production build (`vite build` → dist/) and writes
 * `dist/bundle-manifest.json`: a sorted, content-addressed manifest
 * (SHA-256 per file, byte sizes, and a bundle hash over the sorted
 * entries). Re-running it on the same tree reproduces the same
 * manifest — the bundle is verifiable by hash, not by assertion.
 * Deploying the bundle (`firebase deploy --only hosting`) remains
 * the owner's step and needs the owner's live config (SETUP.md).
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const dist = join(root, "dist");

execFileSync("npm", ["run", "build"], { cwd: root, stdio: "inherit" });

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else if (entry.name !== "bundle-manifest.json") out.push(path);
  }
  return out;
}

const files = (await walk(dist)).sort();
const entries = [];
for (const path of files) {
  const bytes = await readFile(path);
  entries.push({
    path: relative(dist, path),
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
}
const bundleHash = createHash("sha256")
  .update(entries.map((e) => `${e.path}:${e.sha256}`).join("\n"))
  .digest("hex");
const manifest = {
  bundle: "sightline-hosting",
  fileCount: entries.length,
  totalBytes: entries.reduce((sum, e) => sum + e.bytes, 0),
  bundleSha256: bundleHash,
  files: entries,
};
await writeFile(join(dist, "bundle-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(
  `BUNDLE: ${manifest.fileCount} files, ${manifest.totalBytes} bytes, sha256 ${bundleHash}`
);
console.log("Manifest written to dist/bundle-manifest.json");
