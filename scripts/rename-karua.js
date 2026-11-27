const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const SKIP_DIRS = new Set(["node_modules", ".git", "storage", "uploads", "vto", "karua-areum-mysql-BACKUP"]);
const SKIP_FILES = new Set(["package-lock.json", "rename-karua.js"]);
const REPLACEMENTS = [
  [/Karua Areum/g, "Karua Barbershop"],
  [/KARUA AREUM/g, "KARUA BARBERSHOP"],
  [/karua areum/g, "karua barbershop"],
  [/karua-areum/gi, "karua-barbershop"],
  [/karua_areum/gi, "karua_barbershop"],
];
let changed = 0, renamed = 0;
function processFile(filePath) {
  const name = path.basename(filePath);
  if (SKIP_FILES.has(name)) return;
  let content;
  try { content = fs.readFileSync(filePath, "utf8"); } catch { return; }
  const original = content;
  let updated = content;
  for (const [re, rep] of REPLACEMENTS) updated = updated.replace(re, rep);
  if (updated !== original) {
    fs.writeFileSync(filePath, updated, "utf8");
    console.log("✏️  Diubah:", path.relative(ROOT, filePath));
    changed++;
  }
  if (/karua[-_]areum/i.test(name)) {
    const newName = name.replace(/karua[-_]areum/gi, (m) => m.includes("-") ? "karua-barbershop" : "karua_barbershop");
    fs.renameSync(filePath, path.join(path.dirname(filePath), newName));
    console.log("📛 Rename:", name, "→", newName);
    renamed++;
  }
}
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full); else processFile(full);
  }
}
console.log("🔍 Memindai:", ROOT);
walk(ROOT);
console.log(`\n✅ Selesai. ${changed} file diubah, ${renamed} file di-rename.`);
