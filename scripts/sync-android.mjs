#!/usr/bin/env node
/**
 * Syncs frontend source code from `anjaneyadecorationsvkm` into
 * `anjaneyadecorations-android-app`, builds the static Next.js export,
 * runs `npx cap sync android`, and (with `--deploy`) commits & pushes to
 * GitHub so the "Build Android APK" GitHub Actions workflow runs automatically.
 *
 * Usage:
 *   node scripts/sync-android.mjs
 *   node scripts/sync-android.mjs --deploy
 *   node scripts/sync-android.mjs --deploy --message "custom commit message"
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execSync } from "node:child_process";

const WEB_ROOT = path.resolve(import.meta.dirname, "..");
const DEFAULT_ANDROID_ROOT = fs.existsSync("D:\\Anjaneya decorations Online\\anjaneyadecorations-android-app")
  ? "D:\\Anjaneya decorations Online\\anjaneyadecorations-android-app"
  : path.resolve(WEB_ROOT, "../../anjaneyadecorations-android-app");

const args = process.argv.slice(2);
const shouldDeploy = args.includes("--deploy");
const skipBuild = args.includes("--no-build");

function getArgValue(flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  return null;
}

const ANDROID_ROOT = path.resolve(
  getArgValue("--target") || process.env.ANDROID_APP_DIR || DEFAULT_ANDROID_ROOT
);
const customMessage = getArgValue("--message");

const SYNC_DIRS = ["app", "components", "lib", "public"];
const SYNC_ROOT_FILES = ["next.config.mjs", "postcss.config.js", "heroui.plugin.js", "tsconfig.json"];

function run(cmd, cwd) {
  console.log(`\n> [${path.basename(cwd)}] ${cmd}`);
  execSync(cmd, { cwd, stdio: "inherit" });
}

function md5File(filePath) {
  return crypto.createHash("md5").update(fs.readFileSync(filePath)).digest("hex");
}

function listFiles(dir, base = dir) {
  const map = new Map();
  if (!fs.existsSync(dir)) return map;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      for (const [k, v] of listFiles(full, base)) map.set(k, v);
    } else {
      map.set(path.relative(base, full), full);
    }
  }
  return map;
}

function removeEmptyDirs(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const sub = path.join(dir, entry.name);
      removeEmptyDirs(sub);
      if (fs.readdirSync(sub).length === 0) fs.rmdirSync(sub);
    }
  }
}

function mirrorDir(srcDir, dstDir) {
  const srcFiles = listFiles(srcDir);
  const dstFiles = listFiles(dstDir);
  let copied = 0;
  let removed = 0;

  for (const [rel, srcFull] of srcFiles) {
    const dstFull = path.join(dstDir, rel);
    if (!fs.existsSync(dstFull) || md5File(srcFull) !== md5File(dstFull)) {
      fs.mkdirSync(path.dirname(dstFull), { recursive: true });
      fs.copyFileSync(srcFull, dstFull);
      copied++;
    }
  }

  for (const [rel, dstFull] of dstFiles) {
    if (!srcFiles.has(rel)) {
      fs.unlinkSync(dstFull);
      removed++;
    }
  }

  removeEmptyDirs(dstDir);
  return { copied, removed };
}

function syncPackageDeps() {
  const webPkgPath = path.join(WEB_ROOT, "package.json");
  const androidPkgPath = path.join(ANDROID_ROOT, "package.json");
  if (!fs.existsSync(webPkgPath) || !fs.existsSync(androidPkgPath)) return false;

  const webPkg = JSON.parse(fs.readFileSync(webPkgPath, "utf8"));
  const androidPkg = JSON.parse(fs.readFileSync(androidPkgPath, "utf8"));

  let changed = false;
  for (const section of ["dependencies", "devDependencies"]) {
    const webDeps = webPkg[section] || {};
    const androidDeps = androidPkg[section] || {};
    for (const [name, ver] of Object.entries(webDeps)) {
      if (androidDeps[name] !== ver) {
        androidDeps[name] = ver;
        changed = true;
      }
    }
    // Sort keys alphabetically like npm
    androidPkg[section] = Object.fromEntries(
      Object.entries(androidDeps).sort(([a], [b]) => a.localeCompare(b))
    );
  }

  if (changed) {
    fs.writeFileSync(androidPkgPath, JSON.stringify(androidPkg, null, 2) + "\n", "utf8");
    console.log("Updated dependencies in Android package.json");
  }
  return changed;
}

function main() {
  if (!fs.existsSync(ANDROID_ROOT)) {
    console.error(`Android app folder not found: ${ANDROID_ROOT}`);
    process.exit(1);
  }
  if (!fs.existsSync(path.join(ANDROID_ROOT, "capacitor.config.ts"))) {
    console.error(`Expected Capacitor project at: ${ANDROID_ROOT}`);
    process.exit(1);
  }

  console.log(`Syncing web app -> Android app`);
  console.log(`  Source: ${WEB_ROOT}`);
  console.log(`  Target: ${ANDROID_ROOT}`);

  let totalCopied = 0;
  let totalRemoved = 0;
  for (const dir of SYNC_DIRS) {
    const { copied, removed } = mirrorDir(path.join(WEB_ROOT, dir), path.join(ANDROID_ROOT, dir));
    totalCopied += copied;
    totalRemoved += removed;
    console.log(`  [${dir}] copied: ${copied}, removed: ${removed}`);
  }

  for (const file of SYNC_ROOT_FILES) {
    const src = path.join(WEB_ROOT, file);
    const dst = path.join(ANDROID_ROOT, file);
    if (fs.existsSync(src) && (!fs.existsSync(dst) || md5File(src) !== md5File(dst))) {
      fs.copyFileSync(src, dst);
      totalCopied++;
      console.log(`  [${file}] updated`);
    }
  }

  const pkgChanged = syncPackageDeps();
  console.log(`File sync complete (${totalCopied} copied/updated, ${totalRemoved} removed).`);

  if (pkgChanged) {
    run("npm install", ANDROID_ROOT);
  }

  if (!skipBuild) {
    const nextCache = path.join(ANDROID_ROOT, ".next");
    if (fs.existsSync(nextCache)) {
      fs.rmSync(nextCache, { recursive: true, force: true });
    }
    run("npx tsc --noEmit", ANDROID_ROOT);
    run("npm run build", ANDROID_ROOT);
    run("npx cap sync android", ANDROID_ROOT);
  }

  if (shouldDeploy) {
    const status = execSync("git status --porcelain", { cwd: ANDROID_ROOT, encoding: "utf8" }).trim();
    if (status) {
      let commitMsg = customMessage;
      if (!commitMsg) {
        try {
          const latestWeb = execSync("git log -1 --pretty=%s", { cwd: WEB_ROOT, encoding: "utf8" }).trim();
          commitMsg = `sync web: ${latestWeb}`;
        } catch {
          commitMsg = `sync web updates (${new Date().toISOString().slice(0, 10)})`;
        }
      }
      run("git add -A", ANDROID_ROOT);
      run(`git commit -m "${commitMsg.replace(/"/g, '\\"')}"`, ANDROID_ROOT);
    } else {
      console.log("\nNo git changes to commit in Android repo.");
    }
    run("git push origin main", ANDROID_ROOT);
    console.log("\nPushed to origin/main! GitHub Actions 'Build Android APK' will now build the updated APK.");
  }
}

main();
