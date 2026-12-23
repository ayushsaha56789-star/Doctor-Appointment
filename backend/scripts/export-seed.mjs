#!/usr/bin/env node
/**
 * Exports the Angular prototype's DEMO DATA for the backend, so both show the same doctors,
 * patients and history.
 *
 *   node backend/scripts/export-seed.mjs        (from the repository root, after `npm install`)
 *
 * It bundles src/app/mock-data/index.ts with esbuild, runs createSeed() on a fixed clock and writes
 *   backend/src/main/resources/demo/seed.json      (collections, loaded by DemoDataSeeder)
 *   backend/src/main/resources/content/*.json      (FAQs, health tips and testimonials)
 *
 * The clock is fixed (ANCHOR, 06:00 in India) so the output only changes when the mock data
 * does. The backend moves every date by whole days to "today" when it loads the seed.
 * Seeded passwords are not exported: every demo account uses the one demo password, which the
 * backend stores as a BCrypt hash.
 */
import { build } from 'esbuild';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TIME_ZONE = 'Asia/Kolkata';
const ANCHOR = '2026-12-21T06:00:00+05:30';

// The mock data uses the local time zone for dates; the demo is set in India.
process.env.TZ = TIME_ZONE;

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const resources = join(root, 'backend/src/main/resources');

const entry = `
  export { createSeed, FAQS, HEALTH_TIPS, TESTIMONIALS, DEMO_ACCOUNTS, DEMO_PASSWORD } from './src/app/mock-data/index';
`;

const result = await build({
  stdin: { contents: entry, resolveDir: root, sourcefile: 'seed-entry.ts', loader: 'ts' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  tsconfig: join(root, 'tsconfig.app.json'),
  write: false,
  logLevel: 'warning',
});

const work = mkdtempSync(join(tmpdir(), 'mediease-seed-'));
const bundle = join(work, 'seed.mjs');
writeFileSync(bundle, result.outputFiles[0].contents);

// A fixed clock: new Date() and Date.now() return the anchor; other Date uses are unchanged.
const anchorMs = Date.parse(ANCHOR);
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(anchorMs);
    else super(...args);
  }
  static now() {
    return anchorMs;
  }
}
globalThis.Date = FixedDate;

let mod;
let db;
try {
  mod = await import(pathToFileURL(bundle).href);
  db = mod.createSeed();
} finally {
  globalThis.Date = RealDate;
  rmSync(work, { recursive: true, force: true });
}

// ---- Checks: the backend relies on these ---------------------------------------------------

const problems = [];
for (const user of db.users) {
  if (user.password !== mod.DEMO_PASSWORD) problems.push(`user ${user.id} does not use the demo password`);
  delete user.password;
}
for (const record of db.records) {
  if (record.file?.dataUrl) problems.push(`record ${record.id} has file content; only metadata is exported`);
}
const instants = [
  ...db.users.flatMap((u) => [u.createdAt, u.lastLoginAt]),
  ...db.patients.map((p) => p.createdAt),
  ...db.family.map((f) => f.createdAt),
  ...db.appointments.flatMap((a) => [a.createdAt, a.updatedAt, ...a.history.map((h) => h.at)]),
  ...db.payments.flatMap((p) => [p.createdAt, p.refundedAt]),
  ...db.consultationNotes.map((n) => n.createdAt),
  ...db.records.map((r) => r.createdAt),
  ...db.notifications.map((n) => n.createdAt),
  ...db.reminders.map((r) => r.createdAt),
  ...db.medicines.flatMap((m) => [m.createdAt, ...m.log.map((l) => l.at)]),
  ...db.activity.map((a) => a.at),
  ...db.tickets.flatMap((t) => [t.createdAt, t.updatedAt]),
].filter(Boolean);
const late = instants.filter((iso) => RealDate.parse(iso) > anchorMs);
if (late.length) problems.push(`${late.length} timestamps are after the anchor, e.g. ${late[0]}`);
if (problems.length) {
  console.error('Seed export failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}

// ---- Write ----------------------------------------------------------------------------------

const seed = {
  note: 'DEMO DATA exported from src/app/mock-data by backend/scripts/export-seed.mjs. Do not edit by hand.',
  anchor: new RealDate(anchorMs).toISOString(),
  timeZone: TIME_ZONE,
  demoPassword: mod.DEMO_PASSWORD,
  demoAccounts: mod.DEMO_ACCOUNTS.map(({ role, userId, email }) => ({ role, userId, email })),
  db,
};

const write = (path, value) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 1) + '\n');
};
write(join(resources, 'demo/seed.json'), seed);
write(join(resources, 'content/faqs.json'), mod.FAQS);
write(join(resources, 'content/tips.json'), mod.HEALTH_TIPS);
write(join(resources, 'content/testimonials.json'), mod.TESTIMONIALS);

const counts = Object.entries(db).map(([name, rows]) => `${name} ${rows.length}`).join(', ');
console.log(`Exported the demo data (anchor ${ANCHOR}): ${counts}`);
