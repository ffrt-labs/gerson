// Prints the model's pinned SHA-256 and its path under app/ as key=value
// lines, for CI to append to $GITHUB_OUTPUT. Fails if the SHA can't be read.
// Usage (from app/): node scripts/model-info.ts
import { expectedSha256, MODEL_RELATIVE_PATH } from './model.ts';

const sha256 = expectedSha256();
if (!sha256) {
  console.error('model-info: no SHA-256 found in wasm/dist/model-sha256.ts');
  process.exit(1);
}
console.log(`sha256=${sha256}`);
console.log(`path=${MODEL_RELATIVE_PATH}`);
