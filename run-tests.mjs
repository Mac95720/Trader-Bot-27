import assert from 'node:assert/strict';
import { runMultiStrategyEngine } from '../src/engine/consensus.js';

const candles = Array.from({ length: 120 }, (_, i) => {
  const base = 1.08 + i * 0.0004;
  return {
    time: `2026-12-30 10:${String(i % 60).padStart(2, '0')}:00`,
    open: base,
    high: base + 0.0009,
    low: base - 0.0003,
    close: base + 0.0006,
    volume: null
  };
});

const out = runMultiStrategyEngine({ candles, pair: 'EUR/USD', tf: '5min', auditHistory: [] });
assert.ok(['COMPRAR', 'VENDER', 'ESPERAR'].includes(out.decision));
assert.equal(out.layers.tech.vwapStatus, 'N/D (sin volumen)');
console.log('TEST OK:', out.decision, out.confidence, out.regime);
