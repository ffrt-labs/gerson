// Writes the committed audio fixtures (#100) into public/fixtures/.
// Usage (from app/): pnpm fixtures
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { encodeWav } from '../src/codec/wav.ts';
import { FIXTURE_SAMPLE_RATE, synthesizeClip, synthesizeStems } from '../src/dev/fixtures.ts';

const outDir = new URL('../public/fixtures/', import.meta.url);
mkdirSync(new URL('stems/', outDir), { recursive: true });

function write(relative: string, channels: Float32Array[]): void {
  const url = new URL(relative, outDir);
  const bytes = encodeWav(channels, FIXTURE_SAMPLE_RATE);
  writeFileSync(url, bytes);
  console.log(`${fileURLToPath(url)}  ${bytes.length} bytes`);
}

write('clip.wav', synthesizeClip());
for (const [role, channels] of Object.entries(synthesizeStems())) {
  write(`stems/${role}.wav`, channels);
}
