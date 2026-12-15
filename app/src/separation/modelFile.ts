// Where the separation model's weights are served from. Its own module, free
// of browser APIs, so Node scripts and tests can import the name too.

/** The pinned weights file; see wasm/README.md and wasm/dist/model-sha256.ts. */
export const MODEL_FILENAME = 'ggml-model-htdemucs-4s-f16.bin';

/** Same-origin URL of the weights: app/public/model/ in dev and preview. */
export const MODEL_URL = `/model/${MODEL_FILENAME}`;
