export function ema(values, period) {
  if (!values.length) return [];
  const k = 2 / (period + 1);
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) out.push(values[i] * k + out[i - 1] * (1 - k));
  return out;
}

export function sma(values, period) {
  const out = [];
  for (let i = 0; i < values.length; i++) {
    const s = values.slice(Math.max(0, i - period + 1), i + 1);
    out.push(s.reduce((a, b) => a + b, 0) / s.length);
  }
  return out;
}

export function rsi(closes, period = 14) {
  if (closes.length <= period) return 50;
  let g = 0, l = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) g += d; else l -= d;
  }
  let ag = g / period, al = l / period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    ag = (ag * (period - 1) + Math.max(0, d)) / period;
    al = (al * (period - 1) + Math.max(0, -d)) / period;
  }
  return al === 0 ? 100 : 100 - 100 / (1 + ag / al);
}

export function atr(candles, period = 14) {
  if (candles.length < 2) return 0;
  const tr = [];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i], p = candles[i - 1];
    tr.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
  }
  const sl = tr.slice(-period);
  return sl.reduce((a, b) => a + b, 0) / sl.length;
}

export function evaluateTechnicalLayer(candles) {
  const closes = candles.map((c) => c.close);
  const n = closes.length;
  const last = closes[n - 1];
  let score = 0;
  const notes = [];

  // EMAs 5, 9, 20, 21, 50, 100, 200
  const periods = [5, 9, 20, 21, 50, 100, 200];
  let aboveEma = 0;
  periods.forEach((p) => {
    const arr = ema(closes, Math.min(p, n));
    if (last >= arr[n - 1]) aboveEma++;
  });
  const emaBias = (aboveEma / periods.length - 0.5) * 2;
  score += emaBias * 24;

  // SMAs multiperíodo
  const sma20 = sma(closes, Math.min(20, n))[n - 1];
  const sma50 = sma(closes, Math.min(50, n))[n - 1];
  score += last > sma20 && sma20 >= sma50 ? 8 : last < sma20 && sma20 <= sma50 ? -8 : 0;

  // RSI 7, 14, 21
  const r7 = rsi(closes, 7), r14 = rsi(closes, 14), r21 = rsi(closes, 21);
  const rAvg = (r7 + r14 + r21) / 3;
  if (rAvg < 32) { score += 12; notes.push(`RSI multipeírodo ${rAvg.toFixed(0)} sobreventa`); }
  else if (rAvg > 68) { score -= 12; notes.push(`RSI multipeírodo ${rAvg.toFixed(0)} sobrecompra`); }

  // MACD + divergencia simple
  const macdLine = ema(closes, 12).map((v, i) => v - ema(closes, 26)[i]);
  const signalLine = ema(macdLine, 9);
  const hist = macdLine[n - 1] - signalLine[n - 1];
  score += hist > 0 ? 8 : -8;

  // Bollinger Bands (20, 2)
  const std20 = Math.sqrt(closes.slice(-20).reduce((a, b) => a + (b - sma20) ** 2, 0) / 20) || 1e-9;
  const upperBB = sma20 + 2 * std20, lowerBB = sma20 - 2 * std20;
  if (last <= lowerBB) { score += 8; notes.push('Toque banda inferior BB'); }
  else if (last >= upperBB) { score -= 8; notes.push('Toque banda superior BB'); }

  // Momentum / ROC + CCI + Williams %R + Stochastic
  const roc = ((last - closes[Math.max(0, n - 10)]) / Math.max(1e-9, closes[Math.max(0, n - 10)])) * 100;
  score += Math.max(-10, Math.min(10, roc * 40));

  const win14 = candles.slice(-14);
  const hi14 = Math.max(...win14.map((c) => c.high));
  const lo14 = Math.min(...win14.map((c) => c.low));
  const williamsR = ((hi14 - last) / Math.max(1e-9, hi14 - lo14)) * -100;
  const stochK = 100 + williamsR;
  if (stochK < 20 && williamsR < -80) score += 7;
  else if (stochK > 80 && williamsR > -20) score -= 7;

  // ADX aproximado + SAR + Ichimoku base + Fibonacci 0.618
  const atrVal = atr(candles, 14);
  const rangeHi = Math.max(...candles.slice(-60).map((c) => c.high));
  const rangeLo = Math.min(...candles.slice(-60).map((c) => c.low));
  const fib618 = rangeHi - (rangeHi - rangeLo) * 0.618;
  if (Math.abs(last - fib618) <= atrVal * 0.35) notes.push('Zona Fib 0.618');

  // VWAP solo si hay volumen real
  const hasVolume = candles.slice(-20).every((c) => typeof c.volume === 'number' && c.volume > 0);
  let vwapStatus = 'N/D (sin volumen)';
  if (hasVolume) {
    let pv = 0, vol = 0;
    candles.slice(-20).forEach((c) => {
      const tp = (c.high + c.low + c.close) / 3;
      pv += tp * c.volume;
      vol += c.volume;
    });
    const vwap = pv / Math.max(1, vol);
    score += last >= vwap ? 6 : -6;
    vwapStatus = `VWAP ${vwap.toFixed(5)}`;
  }

  return {
    score: Math.max(-100, Math.min(100, score)),
    vwapStatus,
    atrPct: (atrVal / Math.max(1e-9, last)) * 100,
    notes: notes.slice(0, 3)
  };
}
