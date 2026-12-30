// Fails if dev-only code from src/dev/ (the /dev/playback harness, its RMS
// probe, its e2e handle; the /dev/recording prototype) made it into the
// production build (#103). Run after `pnpm build`.
// Usage (from app/): pnpm check:dist
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIST = new URL('../dist/', import.meta.url).pathname;
const MARKERS = ['__gersonPlaybackHarness', 'rmsProbe', 'PlaybackHarness', 'RecordingPrototype', 'gerson-take-recorder'];

const files = readdirSync(DIST, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.(js|html|map)$/.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name));

if (files.length === 0) {
  console.error('check-no-dev-code: no built files in dist/; run `pnpm build` first.');
  process.exit(1);
}

const hits = files.flatMap((file) => {
  const text = readFileSync(file, 'utf8');
  return MARKERS.filter((marker) => text.includes(marker)).map((marker) => `${file}: ${marker}`);
});

if (hits.length > 0) {
  console.error('check-no-dev-code: dev-only code found in the production build:');
  for (const hit of hits) console.error(`  ${hit}`);
  process.exit(1);
}
console.log(`check-no-dev-code: ${files.length} built files, no dev-only code.`);
