#!/usr/bin/env node
/**
 * imot-bg-snapshot CLI
 *
 * Usage:
 *   npx imot-bg-snapshot [options]
 *
 * Options:
 *   --output, -o   Output file path (default: imot-bg-snapshot.json)
 *   --limit,  -l   Max adverts to fetch, 0 = all (default: 0)
 *   --delay,  -d   Delay between requests in ms (default: 250)
 *   --pretty       Pretty-print JSON output
 *   --help,   -h   Show this help
 *
 * Environment variables (can also use a .env file):
 *   IMOT_BG_USERNAME      Your imot.bg import API username
 *   IMOT_BG_PASSWORD      Your imot.bg import API password
 *   IMOT_BG_PROXY_URL     Optional proxy (e.g. http://host:8000)
 *   IMOT_BG_PROXY_AUTH    Optional proxy credentials (user:pass)
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as readline from "node:readline";
import { fetchImotBgSnapshot } from "./index.js";

// ---------------------------------------------------------------------------
// Minimal .env loader (no dotenv dependency)
// ---------------------------------------------------------------------------

function loadEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, "utf-8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx < 1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.resolve(process.cwd(), ".env.local"));
loadEnvFile(path.resolve(process.cwd(), ".env"));

// ---------------------------------------------------------------------------
// Arg parsing
// ---------------------------------------------------------------------------

function parseArgs(argv: string[]): {
  output: string;
  limit: number;
  delay: number;
  pretty: boolean;
  help: boolean;
} {
  const args = argv.slice(2);
  const result = { output: "imot-bg-snapshot.json", limit: 0, delay: 250, pretty: false, help: false };

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--help" || a === "-h") { result.help = true; }
    else if (a === "--pretty") { result.pretty = true; }
    else if ((a === "--output" || a === "-o") && args[i + 1]) { result.output = args[++i]; }
    else if ((a === "--limit" || a === "-l") && args[i + 1]) { result.limit = parseInt(args[++i], 10); }
    else if ((a === "--delay" || a === "-d") && args[i + 1]) { result.delay = parseInt(args[++i], 10); }
  }

  return result;
}

function showHelp(): void {
  console.log(`
imot-bg-snapshot — fetch all adverts from your imot.bg account

Usage:
  npx imot-bg-snapshot [options]

Options:
  --output, -o <file>   Output JSON file (default: imot-bg-snapshot.json)
  --limit,  -l <n>      Fetch only the first N adverts, 0 = all (default: 0)
  --delay,  -d <ms>     Delay between requests in ms (default: 250)
  --pretty              Pretty-print output JSON
  --help,   -h          Show this help

Required environment variables:
  IMOT_BG_USERNAME      imot.bg import API username
  IMOT_BG_PASSWORD      imot.bg import API password

Optional environment variables:
  IMOT_BG_PROXY_URL     Proxy URL if your server can't reach api.imot.bg
  IMOT_BG_PROXY_AUTH    Proxy credentials (user:pass)

Example:
  IMOT_BG_USERNAME=me IMOT_BG_PASSWORD=secret npx imot-bg-snapshot --pretty
`);
}

// ---------------------------------------------------------------------------
// Progress rendering
// ---------------------------------------------------------------------------

function clearLine(): void {
  if (process.stdout.isTTY) readline.clearLine(process.stdout, 0);
  if (process.stdout.isTTY) readline.cursorTo(process.stdout, 0);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const args = parseArgs(process.argv);

  if (args.help) {
    showHelp();
    process.exit(0);
  }

  const username = process.env.IMOT_BG_USERNAME;
  const password = process.env.IMOT_BG_PASSWORD;

  if (!username || !password) {
    console.error("Error: IMOT_BG_USERNAME and IMOT_BG_PASSWORD environment variables are required.");
    console.error("       Create a .env file or export them before running.");
    process.exit(1);
  }

  let proxyUrl = process.env.IMOT_BG_PROXY_URL?.trim() || undefined;
  const proxyAuth = process.env.IMOT_BG_PROXY_AUTH?.trim() || undefined;
  if (proxyUrl && proxyAuth) {
    proxyUrl = proxyUrl.replace(/^(https?:\/\/)/, `$1${proxyAuth}@`);
  }

  console.log("imot-bg-snapshot\n");
  console.log(`Account : ${username}`);
  if (proxyUrl) console.log(`Proxy   : ${proxyUrl.replace(/:\/\/[^@]+@/, "://***@")}`);
  if (args.limit) console.log(`Limit   : ${args.limit} adverts`);
  console.log(`Output  : ${path.resolve(args.output)}\n`);

  let currentCategory = 0;
  let lastDetailLine = "";

  const snapshot = await fetchImotBgSnapshot(
    {
      username,
      password,
      proxyUrl,
      limit: args.limit,
      delay: args.delay,
    },
    {
      onPage(pn, page, count) {
        if (pn !== currentCategory) {
          if (currentCategory) console.log();
          const labels: Record<number, string> = {
          1: "Продажба (Sale)",
          2: "Наем (Rent)",
          3: "Купува (Buy)",
          4: "Търси да наеме (Looking to rent)",
          5: "Заменя (Exchange)",
          6: "Съквартиранти (Roommates)",
        };
          console.log(`Category: ${labels[pn] ?? `pn=${pn}`}`);
          currentCategory = pn;
        }
        if (count === 0) {
          console.log(`  Page ${page}: end of results`);
        } else {
          console.log(`  Page ${page}: ${count} adverts`);
        }
      },
      onDetail(index, total, ida) {
        clearLine();
        lastDetailLine = `  Loading details [${index}/${total}] ${ida}`;
        process.stdout.write(lastDetailLine);
      },
    }
  );

  if (lastDetailLine) {
    clearLine();
    console.log(`  Loaded details for ${snapshot.totalAdverts} adverts`);
  }

  console.log(`\nTotal: ${snapshot.totalAdverts} adverts`);

  // Ensure output directory exists
  const outDir = path.dirname(path.resolve(args.output));
  fs.mkdirSync(outDir, { recursive: true });

  const json = args.pretty
    ? JSON.stringify(snapshot, null, 2)
    : JSON.stringify(snapshot);
  fs.writeFileSync(args.output, json, "utf-8");

  console.log(`Saved → ${path.resolve(args.output)}`);
}

main().catch((err) => {
  console.error("\nFATAL:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
