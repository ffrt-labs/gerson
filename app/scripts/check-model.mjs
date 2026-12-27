import { existsSync } from 'node:fs';
import { expectedSha256, MODEL_PATH, MODEL_RELATIVE_PATH } from './model.ts';
import { MODEL_FILENAME } from '../src/separation/modelFile.ts';

if (existsSync(MODEL_PATH)) {
  process.exit(0);
}

const sha256 = expectedSha256() ?? '<see wasm/dist/model-sha256.ts>';

console.warn(`
Warning: separation model not found at app/${MODEL_RELATIVE_PATH}

The in-app download popup will fail with a hash-mismatch error until this file
is in place (see wasm/README.md, "Producing the model weights").

Quickest fix - download the pre-converted copy and verify it:

  curl -L -o ${MODEL_FILENAME} \\
    https://huggingface.co/datasets/Retrobear/demucs.cpp/resolve/main/ggml-model-htdemucs-4s-f16.bin
  sha256sum ${MODEL_FILENAME}
  # must equal: ${sha256}
  mv ${MODEL_FILENAME} app/public/model/
`);
