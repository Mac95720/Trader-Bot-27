import { runMultiStrategyEngine } from './consensus.js';

self.onmessage = (event) => {
  const { id, payload } = event.data;
  try {
    const result = runMultiStrategyEngine(payload);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err.message });
  }
};
