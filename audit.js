const AUDIT_KEY = 'tb27_audit_log_v1';

export function loadAuditLog() {
  try { return JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]'); } catch { return []; }
}

export function recordPrediction({ sessionId, pair, tf, decision, confidence, refTime, refClose, targetTime }) {
  if (decision === 'ESPERAR') return null;
  const log = loadAuditLog();
  const dup = log.some((x) => x.pair === pair && x.tf === tf && x.refTime === refTime);
  if (dup) return log;

  const entry = Object.freeze({
    id: `${pair}|${tf}|${refTime}`,
    sessionId,
    createdAt: new Date().toISOString(),
    pair,
    tf,
    decision,
    confidence,
    refTime,
    refClose,
    targetTime,
    status: 'PENDIENTE',
    evalClose: null
  });
  const next = [entry, ...log].slice(0, 300);
  localStorage.setItem(AUDIT_KEY, JSON.stringify(next));
  return next;
}

export function settlePredictions(pair, tf, closedCandle) {
  if (!closedCandle) return loadAuditLog();
  const log = loadAuditLog();
  let changed = false;
  const updated = log.map((item) => {
    if (item.status !== 'PENDIENTE') return item; // Inmutable una vez evaluado
    if (item.pair !== pair || item.tf !== tf) return item;
    if (item.targetTime && item.targetTime !== closedCandle.time) return item;

    const entry = Number(item.refClose);
    const close = Number(closedCandle.close);
    const diffPct = Math.abs((close - entry) / Math.max(1e-9, entry)) * 100;
    const dojiThreshold = ({ '1min': 0.0025, '5min': 0.0045, '15min': 0.007, '1h': 0.012 })[tf] || 0.0045;

    let status = 'FALLO';
    if (diffPct < dojiThreshold) status = 'DOJI';
    else if (item.decision === 'COMPRAR' && close > entry) status = 'ACIERTO';
    else if (item.decision === 'VENDER' && close < entry) status = 'ACIERTO';

    changed = true;
    return Object.freeze({ ...item, status, evalClose: close, settledAt: new Date().toISOString() });
  });
  if (changed) localStorage.setItem(AUDIT_KEY, JSON.stringify(updated));
  return updated;
}
