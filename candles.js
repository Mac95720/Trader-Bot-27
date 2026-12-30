export function candleKind(c) {
  const range = Math.max(1e-9, c.high - c.low);
  const body = Math.abs(c.close - c.open);
  const upper = c.high - Math.max(c.open, c.close);
  const lower = Math.min(c.open, c.close) - c.low;
  const isBull = c.close > c.open;
  const isBear = c.close < c.open;

  if (body / range <= 0.08) {
    if (lower > range * 0.6) return { name: 'Dragonfly Doji', bias: 12, isDoji: true };
    if (upper > range * 0.6) return { name: 'Gravestone Doji', bias: -12, isDoji: true };
    return { name: 'Doji', bias: 0, isDoji: true };
  }
  if (body / range >= 0.82) {
    return { name: isBull ? 'Marubozu Alcista' : 'Marubozu Bajista', bias: isBull ? 24 : -24, isDoji: false };
  }
  if (lower >= body * 2.2 && upper <= body * 0.4) {
    return { name: isBull ? 'Hammer / Pin Bar' : 'Pin Bar Alcista', bias: 22, isDoji: false };
  }
  if (upper >= body * 2.2 && lower <= body * 0.4) {
    return { name: isBear ? 'Shooting Star / Pin Bar' : 'Pin Bar Bajista', bias: -22, isDoji: false };
  }
  return { name: isBull ? 'Vela Alcista' : 'Vela Bajista', bias: isBull ? 10 : -10, isDoji: false };
}

export function evaluateCandlesLayer(candles) {
  const n = candles.length;
  const c0 = candles[n - 1];
  const c1 = candles[n - 2] || c0;
  const c2 = candles[n - 3] || c1;

  const k0 = candleKind(c0);
  const k1 = candleKind(c1);
  let score = k0.bias;
  const patterns = [k0.name];

  // Engulfing
  if (c0.close > c0.open && c1.close < c1.open && c0.close >= c1.open && c0.open <= c1.close) {
    score += 26; patterns.push('Engulfing Alcista');
  } else if (c0.close < c0.open && c1.close > c1.open && c0.close <= c1.open && c0.open >= c1.close) {
    score -= 26; patterns.push('Engulfing Bajista');
  }

  // Harami
  if (c1.close > c1.open && c0.close < c0.open && c0.high < c1.high && c0.low > c1.low) {
    score -= 12; patterns.push('Harami Bajista');
  } else if (c1.close < c1.open && c0.close > c0.open && c0.high < c1.high && c0.low > c1.low) {
    score += 12; patterns.push('Harami Alcista');
  }

  // Three White Soldiers / Three Black Crows
  if (c2.close > c2.open && c1.close > c1.open && c0.close > c0.open) {
    score += 18; patterns.push('Three White Soldiers');
  } else if (c2.close < c2.open && c1.close < c1.open && c0.close < c0.open) {
    score -= 18; patterns.push('Three Black Crows');
  }

  // Tweezer Tops / Bottoms
  const tol = Math.max(1e-9, c0.close * 0.0002);
  if (Math.abs(c0.high - c1.high) <= tol && c0.close < c0.open) { score -= 12; patterns.push('Tweezer Top'); }
  if (Math.abs(c0.low - c1.low) <= tol && c0.close > c0.open) { score += 12; patterns.push('Tweezer Bottom'); }

  const recentDojis = candles.slice(-12).filter((c) => candleKind(c).isDoji).length;
  return {
    score: Math.max(-100, Math.min(100, score)),
    pattern: patterns.slice(0, 2).join(' + '),
    isDoji: k0.isDoji,
    recentDojis
  };
}
