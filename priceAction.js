export function evaluatePriceActionLayer(candles) {
  const n = candles.length;
  const win = candles.slice(-Math.min(120, n));
  const last = win[win.length - 1];
  const prev = win[win.length - 2] || last;

  const hi = Math.max(...win.map((c) => c.high));
  const lo = Math.min(...win.map((c) => c.low));
  const pos = (last.close - lo) / Math.max(1e-9, hi - lo);

  const swingHighs = [];
  const swingLows = [];
  for (let i = 2; i < win.length - 2; i++) {
    if (win[i].high > win[i - 1].high && win[i].high > win[i + 1].high) swingHighs.push(win[i].high);
    if (win[i].low < win[i - 1].low && win[i].low < win[i + 1].low) swingLows.push(win[i].low);
  }

  let score = 0;
  const notes = [];
  let structure = 'Consolidación';

  if (swingHighs.length >= 2 && swingLows.length >= 2) {
    const hh = swingHighs.at(-1) > swingHighs.at(-2);
    const hl = swingLows.at(-1) > swingLows.at(-2);
    const lh = swingHighs.at(-1) < swingHighs.at(-2);
    const ll = swingLows.at(-1) < swingLows.at(-2);
    if (hh && hl) { structure = 'BOS Alcista (HH/HL)'; score += 26; }
    else if (lh && ll) { structure = 'BOS Bajista (LH/LL)'; score -= 26; }
    else if (hh && !hl) { structure = 'CHoCH / Expansión'; score += 10; }
    else if (ll && !hh) { structure = 'CHoCH / Debilidad'; score -= 10; }
  }

  const range = Math.max(1e-9, last.high - last.low);
  const upperWick = last.high - Math.max(last.open, last.close);
  const lowerWick = Math.min(last.open, last.close) - last.low;

  if (pos >= 0.92 && upperWick > lowerWick * 1.6) {
    score -= 24;
    notes.push('Barrido liquidez / rechazo techo');
  } else if (pos <= 0.08 && lowerWick > upperWick * 1.6) {
    score += 24;
    notes.push('Barrido liquidez / rechazo piso');
  }

  // Ruptura / retesteo simple
  if (last.close > prev.high && last.close > last.open) { score += 12; notes.push('Ruptura alcista'); }
  else if (last.close < prev.low && last.close < last.open) { score -= 12; notes.push('Ruptura bajista'); }

  return {
    score: Math.max(-100, Math.min(100, score)),
    structure,
    notes: notes.slice(0, 3)
  };
}
