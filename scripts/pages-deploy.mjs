#!/usr/bin/env bun
/**
 * Deploy web/out (and web/functions) to Cloudflare Pages with Wrangler.
 *
 * When Cloudflare credentials (CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID) or
 * CLOUDFLARE_NEWS_KV_ID are set, this ensures the `staatsgraaf-news` KV namespace
 * exists and injects its `NEWS_KV` binding into web/wrangler.toml for the duration
 * of the deploy (restoring web/wrangler.toml afterwards so the working tree stays
 * clean). Deploying from web/ makes Wrangler bundle web/functions/ alongside web/out.
 *
 * On a GitHub-hosted runner this is a plain `bunx wrangler pages deploy`. The
 * upload throttle below exists only for a deploy from a home connection
 * (`WRANGLER_UPLOAD_CONCURRENCY=1 bun scripts/pages-deploy.mjs`): Wrangler
 * hardcodes 3 bulk upload streams and up to 50 for Edge KV, with no flag, so
 * with the variable set this patches the cached CLI for this process and puts
 * the file back afterwards. The workflows do not set it.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureNewsKvNamespace, KvPermissionError } from "./news-kv.mjs";

// Pinned, so a deploy never runs a Wrangler release nobody has looked at.
const WRANGLER = "wrangler@4.154.0";
const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
const WEB_DIR = join(REPO_ROOT, "web");
const WRANGLER_TOML = join(WEB_DIR, "wrangler.toml");

const extra = process.argv.slice(2);

async function resolveNewsKvId() {
  const explicitId = (process.env.CLOUDFLARE_NEWS_KV_ID ?? "").trim();
  if (explicitId) return explicitId;
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID ?? "").trim();
  const token = (process.env.CLOUDFLARE_API_TOKEN ?? "").trim();
  if (!accountId || !token) return null;
  try {
    const ns = await ensureNewsKvNamespace({
      accountId,
      token,
      title: process.env.CLOUDFLARE_NEWS_KV_TITLE || "staatsgraaf-news",
    });
    if (ns.created) {
      process.stderr.write(`pages-deploy: created KV namespace "${ns.title}" (${ns.id})\n`);
    }
    return ns.id;
  } catch (error) {
    if (error instanceof KvPermissionError) {
      process.stderr.write(
        `pages-deploy: skipping automatic NEWS_KV binding (${error.message})\n`,
      );
      return null;
    }
    throw error;
  }
}

function runDeploy(kvId) {
  if (!kvId) {
    // Deploy from repo root without web/wrangler.toml so Wrangler does not wipe
    // any KV bindings configured manually in the Cloudflare dashboard.
    return spawnSync(
      "bunx",
      [WRANGLER, "pages", "deploy", "web/out", "--project-name=staatsgraaf", "--branch=main", ...extra],
      {
        cwd: REPO_ROOT,
        stdio: "inherit",
        env: process.env,
      },
    );
  }

  const origToml = readFileSync(WRANGLER_TOML, "utf8");
  const injected = `${origToml.trimEnd()}\n\n[[kv_namespaces]]\nbinding = "NEWS_KV"\nid = "${kvId}"\n\n[env.preview]\n[[env.preview.kv_namespaces]]\nbinding = "NEWS_KV"\nid = "${kvId}"\n`;
  writeFileSync(WRANGLER_TOML, injected, "utf8");
  try {
    return spawnSync(
      "bunx",
      [WRANGLER, "pages", "deploy", "out", "--project-name=staatsgraaf", "--branch=main", ...extra],
      {
        cwd: WEB_DIR,
        stdio: "inherit",
        env: process.env,
      },
    );
  } finally {
    writeFileSync(WRANGLER_TOML, origToml, "utf8");
  }
}

const kvId = await resolveNewsKvId();

if (!process.env.WRANGLER_UPLOAD_CONCURRENCY) {
  process.exit(runDeploy(kvId).status ?? 1);
}

const cap = Math.max(1, Number.parseInt(process.env.WRANGLER_UPLOAD_CONCURRENCY, 10) || 1);

const version = spawnSync("bunx", [WRANGLER, "--version"], { encoding: "utf8" });
if (version.status !== 0) {
  process.stderr.write(version.stderr || `bunx ${WRANGLER} --version failed\n`);
  process.exit(version.status || 1);
}

const cache = join(process.env.HOME || "", ".bun/install/cache");
const dirs = readdirSync(cache)
  .filter((name) => name.startsWith("wrangler@"))
  .map((name) => join(cache, name))
  .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
if (dirs.length === 0) {
  process.stderr.write("wrangler is not in the bun cache\n");
  process.exit(1);
}

const cli = join(dirs[0], "wrangler-dist/cli.js");
const orig = readFileSync(cli, "utf8");
let src = orig;
src = src.replaceAll("BULK_UPLOAD_CONCURRENCY = 3", `BULK_UPLOAD_CONCURRENCY = ${cap}`);
src = src.replaceAll("BULK_UPLOAD_CONCURRENCY2 = 3", `BULK_UPLOAD_CONCURRENCY2 = ${cap}`);
src = src.replaceAll("EDGE_KV_UPLOAD_CONCURRENCY = 50", `EDGE_KV_UPLOAD_CONCURRENCY = ${cap}`);
src = src.replace(
  "return value > 0 ? Math.floor(value) : EDGE_KV_UPLOAD_CONCURRENCY;",
  `return ${cap};`,
);
if (src === orig) {
  process.stderr.write(`could not patch wrangler upload concurrency in ${cli}\n`);
  process.exit(1);
}

writeFileSync(cli, src);
process.stderr.write(`wrangler upload concurrency ${cap}\n`);
let status = 1;
try {
  status = runDeploy(kvId).status ?? 1;
} finally {
  writeFileSync(cli, orig);
}
process.exit(status);
