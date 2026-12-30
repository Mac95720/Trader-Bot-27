const cache = new Map();
const REQ_LOG_KEY = 'tb27_td_req_log_v1';
const COOLDOWN_KEY = 'tb27_td_cooldown_until_v1';

const MAX_PER_MIN = 8;
const MAX_PER_DAY = 800;

function loadReqLog() {
  try { return JSON.parse(localStorage.getItem(REQ_LOG_KEY) || '[]'); } catch { return []; }
}

function saveReqLog(arr) {
  try { localStorage.setItem(REQ_LOG_KEY, JSON.stringify(arr.slice(-1200))); } catch {}
}

export function getQuotaStatus(now = Date.now()) {
  const dayAgo = now - 24 * 60 * 60 * 1000;
  const minAgo = now - 60 * 1000;
  const log = loadReqLog().filter((ts) => ts >= dayAgo);
  const usedDay = log.length;
  const usedMin = log.filter((ts) => ts >= minAgo).length;
  const cooldownUntil = Number(localStorage.getItem(COOLDOWN_KEY) || '0');
  const cooldownSec = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
  return {
    usedMin,
    maxMin: MAX_PER_MIN,
    usedDay,
    maxDay: MAX_PER_DAY,
    cooldownSec,
    canRequest: cooldownSec === 0 && usedMin < MAX_PER_MIN && usedDay < MAX_PER_DAY
  };
}

function recordRequest(now = Date.now()) {
  const dayAgo = now - 24 * 60 * 60 * 1000;
  const log = loadReqLog().filter((ts) => ts >= dayAgo);
  log.push(now);
  saveReqLog(log);
}

export function setCooldown(seconds = 65) {
  const until = Date.now() + seconds * 1000;
  try { localStorage.setItem(COOLDOWN_KEY, String(until)); } catch {}
}

export function normalizeSymbol(symbol) {
  return String(symbol || '').trim().toUpperCase();
}

export async function fetchTimeSeries(
  symbol,
  interval,
  outputsize,
  apiKey,
  { ttlMs = 60000, timeoutMs = 10000, priority = 'normal' } = {}
) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) {
    throw new Error('API Key vacía: ingresa tu clave de Twelve Data');
  }

  const normSymbol = normalizeSymbol(symbol);
  const cacheKey = `${normSymbol}|${interval}|${outputsize}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.ts < ttlMs) {
    return hit.candles;
  }

  const quota = getQuotaStatus();
  if (quota.cooldownSec > 0) {
    throw new Error(`Pausa por límite Twelve Data (${quota.cooldownSec}s restantes)`);
  }
  if (quota.usedDay >= MAX_PER_DAY) {
    throw new Error('Cupo diario de Twelve Data agotado (800/día)');
  }
  if (quota.usedMin >= MAX_PER_MIN) {
    const msg = priority === 'radar'
      ? 'Radar en espera por cuota (8/min)'
      : 'Límite de 8 req/min alcanzado; reintentando con caché';
    if (hit) return hit.candles;
    throw new Error(msg);
  }

  const params = new URLSearchParams({
    symbol: normSymbol,
    interval: String(interval),
    outputsize: String(outputsize),
    apikey: cleanKey
  });
  const url = `https://api.twelvedata.com/time_series?${params.toString()}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  recordRequest();

  let res;
  let data;
  try {
    res = await fetch(url, { method: 'GET', cache: 'no-store', signal: controller.signal });
    const text = await res.text();
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`Respuesta no-JSON de Twelve Data (HTTP ${res.status})`);
    }
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('Tiempo de espera agotado al conectar con Twelve Data');
    }
    throw new Error(`Fallo de red/CORS hacia Twelve Data: ${err.message || err}`);
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 429 || String(data?.code) === '429' || String(data?.message || '').toLowerCase().includes('api credits')) {
    setCooldown(65);
    throw new Error('Límite 429 de Twelve Data (8/min): pausa automática de 65s');
  }

  if (!res.ok || data.status === 'error' || data.code) {
    const code = data.code ? ` [${data.code}]` : '';
    const msg = data.message || `HTTP ${res.status}`;
    throw new Error(`Twelve Data${code}: ${msg}`);
  }

  if (!Array.isArray(data.values) || data.values.length < 30) {
    const got = Array.isArray(data.values) ? data.values.length : 0;
    throw new Error(`Historial insuficiente para ${normSymbol} (${got} velas recibidas)`);
  }

  const candles = [...data.values]
    .reverse()
    .map((v) => ({
      time: String(v.datetime),
      open: Number(v.open),
      high: Number(v.high),
      low: Number(v.low),
      close: Number(v.close),
      volume:
        v.volume !== undefined && v.volume !== null && Number.isFinite(Number(v.volume)) && Number(v.volume) > 0
          ? Number(v.volume)
          : null
    }))
    .filter((c) => Number.isFinite(c.close) && c.close > 0);

  if (candles.length < 30) {
    throw new Error(`Velas válidas insuficientes para ${normSymbol}`);
  }

  cache.set(cacheKey, { ts: Date.now(), candles });
  return candles;
}

export async function testTwelveDataConnection(apiKey) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) {
    return { ok: false, message: 'Ingresa una API Key válida.' };
  }
  try {
    const candles = await fetchTimeSeries('EUR/USD', '5min', 35, cleanKey, {
      ttlMs: 15000,
      timeoutMs: 10000,
      priority: 'live'
    });
    const last = candles[candles.length - 1];
    return {
      ok: true,
      message: `Conexión OK • EUR/USD ${last.close.toFixed(5)} (${last.time})`
    };
  } catch (err) {
    return { ok: false, message: err.message || 'No se pudo conectar con Twelve Data' };
  }
}
