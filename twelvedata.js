const cache = new Map();

export async function fetchTimeSeries(symbol, interval, outputsize, apiKey, ttlMs = 12000) {
  const k = `${symbol}|${interval}|${outputsize}`;
  const hit = cache.get(k);
  if (hit && Date.now() - hit.ts < ttlMs) return hit.candles;

  const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&outputsize=${encodeURIComponent(outputsize)}&apikey=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok || data.status === 'error' || data.code) {
    throw new Error(data.message || `Twelve Data HTTP ${res.status}`);
  }
  if (!Array.isArray(data.values) || data.values.length < 30) {
    throw new Error('Historial insuficiente en Twelve Data');
  }
  const candles = [...data.values].reverse().map((v) => ({
    time: v.datetime,
    open: Number(v.open),
    high: Number(v.high),
    low: Number(v.low),
    close: Number(v.close),
    volume: v.volume !== undefined && v.volume !== null && Number(v.volume) > 0 ? Number(v.volume) : null
  })).filter((c) => Number.isFinite(c.close) && c.close > 0);

  cache.set(k, { ts: Date.now(), candles });
  return candles;
}
