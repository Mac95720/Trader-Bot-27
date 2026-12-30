import { evaluateTechnicalLayer } from './indicators.js';
import { evaluatePriceActionLayer } from './priceAction.js';
import { evaluateCandlesLayer } from './candles.js';
import { evaluateStatsLayer } from './stats.js';

export function runMultiStrategyEngine({ candles, pair, tf, auditHistory = [] }) {
  const tech = evaluateTechnicalLayer(candles);
  const pa = evaluatePriceActionLayer(candles);
  const cdl = evaluateCandlesLayer(candles);
  const st = evaluateStatsLayer(candles, auditHistory, pair, tf);

  // Pesos adaptativos según régimen
  const weights = st.unfavorable
    ? { tech: 0.25, pa: 0.25, cdl: 0.15, st: 0.35 }
    : { tech: 0.30, pa: 0.30, cdl: 0.15, st: 0.25 };

  const weightedScore =
    tech.score * weights.tech +
    pa.score * weights.pa +
    cdl.score * weights.cdl +
    st.score * weights.st;

  const dirty = cdl.recentDojis >= 5 || st.unfavorable;
  let decision = 'ESPERAR';
  if (!dirty && weightedScore >= 18) decision = 'COMPRAR';
  else if (!dirty && weightedScore <= -18) decision = 'VENDER';

  const confidence = Math.min(95, Math.max(35, Math.round(50 + Math.abs(weightedScore) * 0.65)));
  const attractiveness = (dirty ? 0 : confidence) + Math.abs(pa.score) * 0.2;

  const reasons = [
    `Estructura: ${pa.structure}`,
    `Velas: ${cdl.pattern}`,
    `Técnico: ${tech.score.toFixed(0)} (${tech.vwapStatus})`,
    dirty ? 'Filtro activo: mercado sucio / Dojis / baja ventaja' : `Consenso: ${weightedScore.toFixed(1)}`
  ];

  return {
    decision,
    confidence,
    attractiveness,
    regime: dirty ? 'Mercado desfavorable' : weightedScore > 0 ? 'Sesgo alcista' : 'Sesgo bajista',
    layers: { tech, pa, cdl, st },
    explanation: reasons.join(' • ')
  };
}
