// Screenshot Gerson pages and collect console errors as verify evidence.
// Usage: node .claude/skills/verify/shoot.mjs <path>... (from the repo root,
// with `make dev-safe` running). Output: .verify/<YYYYMMDD-HHMM>/.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const require = createRequire(path.join(root, 'app/package.json'));
const { chromium } = require('@playwright/test');

const base = process.env.VERIFY_BASE ?? 'http://localhost:5173';
const paths = process.argv.slice(2);
if (paths.length === 0) paths.push('/');

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);
const outDir = path.join(root, '.verify', stamp);
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  args: ['--autoplay-policy=no-user-gesture-required'],
});
const log = [];
let failed = false;

for (const p of paths) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const messages = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') messages.push(`${m.type()}: ${m.text()}`);
    if (m.type() === 'error') failed = true;
  });
  page.on('pageerror', (e) => {
    messages.push(`pageerror: ${e.message}`);
    failed = true;
  });
  const slug = p.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'root';
  try {
    const res = await page.goto(base + p, { waitUntil: 'networkidle' });
    if (!res || !res.ok()) {
      messages.push(`load: HTTP ${res?.status() ?? 'no response'}`);
      failed = true;
    }
    await page.screenshot({ path: path.join(outDir, `${slug}.png`), fullPage: true });
  } catch (e) {
    messages.push(`load: ${e.message}`);
    failed = true;
  }
  log.push(`## ${p}\n${messages.join('\n') || '(no errors or warnings)'}\n`);
  await context.close();
}

await browser.close();
writeFileSync(path.join(outDir, 'console.txt'), log.join('\n'));
console.log(`evidence: ${path.relative(root, outDir)}/`);
process.exit(failed ? 1 : 0);
