/** Runs the networks in the browser with ONNX Runtime Web. It is loaded only when a page needs it. */
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import type { InferenceSession } from "onnxruntime-web/wasm";
import type { Run } from "./score";

const sessions = new Map<string, Promise<InferenceSession>>();
let runtime: Promise<typeof import("onnxruntime-web/wasm")> | undefined;

function loadRuntime() {
  runtime ??= import("onnxruntime-web/wasm").then((ort) => {
    ort.env.wasm.numThreads = 1; // more threads need special server settings that GitHub Pages does not have
    ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, location.href).href };
    return ort;
  });
  runtime.catch(() => (runtime = undefined));
  return runtime;
}

async function open(model: string) {
  const ort = await loadRuntime();
  if (!sessions.has(model)) {
    const promise = ort.InferenceSession.create(`${import.meta.env.BASE_URL}data/models/${model}.onnx`);
    promise.catch(() => sessions.delete(model));
    sessions.set(model, promise);
  }
  const session = await sessions.get(model)!;
  downloaded = true;
  return { ort, session };
}

let downloaded = false;
/** Is the program that runs the networks here already? The first download can take several seconds. */
export const isDownloaded = () => downloaded;

// One network at a time: a session cannot answer two questions at once.
let line: Promise<unknown> = Promise.resolve();

export const run: Run = (model, data, dims) => {
  const job = line.catch(() => undefined).then(async () => {
    const { ort, session } = await open(model);
    const out = await session.run({ x: new ort.Tensor("float32", data, dims) });
    return Object.fromEntries(Object.entries(out).map(([name, tensor]) => [name, tensor.data as Float32Array]));
  });
  line = job;
  return job;
};

/** Downloads a network before it is needed. */
export const prepare = (model: string): Promise<unknown> => (line = line.catch(() => undefined).then(() => open(model)));
