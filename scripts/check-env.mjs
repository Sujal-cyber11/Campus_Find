import fs from "node:fs";
import path from "node:path";

const REQUIRED_VARS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SITE_URL",
  "SUPABASE_SECRET_KEY",
];

const OPTIONAL_VARS = ["GEMINI_API_KEY", "GEMINI_MODEL", "GEMINI_FALLBACK_MODEL"];

function readLocalEnvKeys() {
  const keys = new Set();
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    return keys;
  }

  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const name = line.slice(0, eqIndex).trim();
    const rawVal = line.slice(eqIndex + 1).trim();
    if (name && rawVal.length > 0) {
      keys.add(name);
    }
  }
  return keys;
}

const localKeys = readLocalEnvKeys();
let hasMissingRequired = false;

for (const name of REQUIRED_VARS) {
  const present =
    localKeys.has(name) ||
    (typeof process.env[name] === "string" && process.env[name].trim().length > 0);
  process.stdout.write(`${name}: ${present ? "OK" : "MISSING"}\n`);
  if (!present) {
    hasMissingRequired = true;
  }
}

for (const name of OPTIONAL_VARS) {
  const present =
    localKeys.has(name) ||
    (typeof process.env[name] === "string" && process.env[name].trim().length > 0);
  process.stdout.write(`${name}: ${present ? "OK" : "MISSING (optional)"}\n`);
}

if (hasMissingRequired) {
  process.exitCode = 1;
}
