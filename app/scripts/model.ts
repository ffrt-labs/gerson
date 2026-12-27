// The separation model as Node scripts see it: where it lives under public/
// and the SHA-256 it must have. Shared by check-model.mjs (the predev
// warning) and model-info.ts (CI's cache key and checksum).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MODEL_FILENAME } from '../src/separation/modelFile.ts';

/** Path relative to app/, as CI and the docs write it. */
export const MODEL_RELATIVE_PATH = `public/model/${MODEL_FILENAME}`;

export const MODEL_PATH = fileURLToPath(new URL(`../${MODEL_RELATIVE_PATH}`, import.meta.url));

const SHA_SOURCE_PATH = fileURLToPath(new URL('../../wasm/dist/model-sha256.ts', import.meta.url));

/** The pinned SHA-256 from wasm/dist/model-sha256.ts, or null if it can't be found there. */
export function expectedSha256(): string | null {
  return readFileSync(SHA_SOURCE_PATH, 'utf8').match(/"([0-9a-f]{64})"/)?.[1] ?? null;
}
