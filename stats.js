export function evaluateStatsLayer(candles, auditHistory = [], pair = '', tf = '') {
  let bull = 0, bear = 0, doji = 0;
  const bodyRatios = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const r = Math.max(1e-9, c.high - c.low);
    const b = Math.abs(c.close - c.open);
    bodyRatios.push(b / r);
    if (b / r <= 0.08) doji++;
    else if (c.close > c.open) bull++;
    else bear++;
  }
  const total = Math.max(1, bull + bear + doji);
  const continuationBias = ((bull - bear) / total) * 60;
  const avgBody = bodyRatios.reduce((a, b) => a + b, 0) / Math.max(1, bodyRatios.length);

  // Rendimiento histórico previo del par/temporalidad en auditoría
  const scoped = auditHistory.filter((x) => x.status !== 'PENDIENTE' && x.pair === pair && x.tf === tf);
  const wins = scoped.filter((x) => x.status === 'ACIERTO').length;
  const losses = scoped.filter((x) => x.status === 'FALLO').length;
  const perfBonus = wins + losses >= 5 ? ((wins / (wins + losses)) - 0.5) * 40 : 0;

  const unfavorable = doji / total > 0.35 || avgBody < 0.25;
  return {
    score: Math.max(-100, Math.min(100, continuationBias + perfBonus)),
    dojiRatio: doji / total,
    avgBody,
    unfavorable
  };
}
