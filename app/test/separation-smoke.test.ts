/**
 * Separation smoke test (#100): runs the real demucs WASM build and model
 * weights on the committed 3 s fixture clip and checks that all four stems
 * come out non-silent. The vitest form of wasm/smoke-test/smoke.mjs, which
 * stays as the standalone manual tool.
 *
 * Opt-in: it takes far longer than the rest of `pnpm test`, so it skips
 * unless GERSON_SEPARATION_SMOKE=1, keeping `make check` (the Stop gate)
 * fast even where the model is present. Run it with `pnpm test:smoke`; CI
 * does, in the e2e job after fetching the model. Opted in, a missing model
 * (public/model/, see scripts/check-model.mjs) is a failure, not a skip.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decodeWav } from '../src/codec/wav.ts';
import { rms } from '../src/dev/rmsProbe.ts';
import { MODEL_FILENAME } from '../src/separation/modelFile.ts';

const MODEL_PATH = fileURLToPath(new URL(`../public/model/${MODEL_FILENAME}`, import.meta.url));
const CLIP_PATH = fileURLToPath(new URL('../public/fixtures/clip.wav', import.meta.url));
const WASM_DIR = fileURLToPath(new URL('../../wasm/dist/', import.meta.url));

const optedIn = process.env.GERSON_SEPARATION_SMOKE === '1';

interface DemucsModule {
  _malloc(size: number): number;
  _free(ptr: number): void;
  _modelInit(modelPtr: number, modelSize: number): void;
  _modelDemixSegment(...args: [...number[], boolean]): void;
  HEAPU8: Uint8Array;
  HEAPF32: Float32Array;
}

// Output slot order, as in separation/worker.ts and wasm/README.md.
const STEM_SLOTS = { drums: 0, bass: 1, other: 2, vocals: 3 } as const;

describe('demucs separation smoke test', () => {
  it.skipIf(!optedIn)(
    'splits the fixture clip into four non-silent stems',
    async () => {
      // The emscripten build reports progress through a global postMessage
      // (it normally runs in a Worker). Node has none, so stub it here.
      const g = globalThis as { postMessage?: unknown };
      const previousPostMessage = g.postMessage;
      const progress: number[] = [];
      g.postMessage = (msg: { msg?: string; data?: number }) => {
        if (msg?.msg === 'PROGRESS_UPDATE' && typeof msg.data === 'number') progress.push(msg.data);
      };

      try {
        // demucs.js is a UMD/CommonJS bundle: load it with Node's own require,
        // not through Vite's module graph.
        const require = createRequire(import.meta.url);
        const createModule = require(`${WASM_DIR}demucs.js`) as (opts: {
          locateFile: (file: string) => string;
        }) => Promise<DemucsModule>;
        const mod = await createModule({ locateFile: (file) => `${WASM_DIR}${file}` });

        const model = readFileSync(MODEL_PATH);
        const modelPtr = mod._malloc(model.length);
        mod.HEAPU8.set(model, modelPtr);
        mod._modelInit(modelPtr, model.length);
        mod._free(modelPtr);

        const { channels } = decodeWav(readFileSync(CLIP_PATH));
        const mono = channels[0];
        const n = mono.length;
        const f32 = (ptr: number) => ptr >>> 2;

        const ptrL = mod._malloc(n * 4);
        const ptrR = mod._malloc(n * 4);
        mod.HEAPF32.set(mono, f32(ptrL));
        mod.HEAPF32.set(mono, f32(ptrR));
        // 7 output pairs; the 4-source model only writes the first 4.
        const outPtrs = Array.from({ length: 14 }, () => {
          const ptr = mod._malloc(n * 4);
          mod.HEAPF32.fill(0, f32(ptr), f32(ptr) + n);
          return ptr;
        });

        mod._modelDemixSegment(ptrL, ptrR, n, ...outPtrs, false);

        for (const [role, slot] of Object.entries(STEM_SLOTS)) {
          const left = mod.HEAPF32.slice(f32(outPtrs[slot * 2]), f32(outPtrs[slot * 2]) + n);
          const right = mod.HEAPF32.slice(f32(outPtrs[slot * 2 + 1]), f32(outPtrs[slot * 2 + 1]) + n);
          expect(Math.max(rms(left), rms(right)), `${role} RMS`).toBeGreaterThan(1e-6);
        }
        expect(progress.length).toBeGreaterThan(0);
      } finally {
        g.postMessage = previousPostMessage;
      }
    },
    // CPU inference in WASM: slow, hence opt-in.
    600_000,
  );
});
