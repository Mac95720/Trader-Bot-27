import { FOREX_WATCHLIST, getMarketInfo } from './markets.js';
import { fetchTimeSeries } from './twelvedata.js';
import { runMultiStrategyEngine } from './consensus.js';
import { loadAuditLog, recordPrediction, settlePredictions } from './audit.js';

const KEY_API = 'tb27_td_key_v1';
let sessionId = 0;
let runningManual = false;
let runningAuto = false;
let loopTimer = null;
let clockTimer = null;
let switchTimer = null;
let pendingSwitch = null;

function tfSeconds(tf) {
  return ({ '1min': 60, '5min': 300, '15min': 900, '1h': 3600 })[tf] || 300;
}

function getApiKey() {
  return (localStorage.getItem(KEY_API) || '').trim();
}

function populatePairs() {
  const sel = document.getElementById('pairSelect');
  sel.innerHTML = FOREX_WATCHLIST.map((p) => `<option value="${p}">${p}</option>`).join('');
  sel.value = 'EUR/USD';
}

function syncButtons() {
  const btnManual = document.getElementById('btnManual');
  const btnAuto = document.getElementById('btnAuto');
  btnManual.disabled = runningAuto;
  btnAuto.classList.toggle('active', runningAuto);
  btnAuto.textContent = runningAuto ? '⚡ Análisis automático: ON' : '⚡ Análisis automático: OFF';
}

function clearCycleTimers() {
  if (loopTimer) { clearTimeout(loopTimer); loopTimer = null; }
}

function isolateCycle(msg) {
  sessionId += 1;
  runningManual = false;
  clearCycleTimers();
  syncButtons();
  document.getElementById('sessionMsg').textContent = msg;
}

function renderAudit() {
  const log = loadAuditLog();
  const wins = log.filter((x) => x.status === 'ACIERTO').length;
  const losses = log.filter((x) => x.status === 'FALLO').length;
  const doji = log.filter((x) => x.status === 'DOJI').length;
  const denom = wins + losses;
  document.getElementById('stWins').textContent = String(wins);
  document.getElementById('stLosses').textContent = String(losses);
  document.getElementById('stDoji').textContent = String(doji);
  document.getElementById('stRate').textContent = denom ? `${Math.round((wins / denom) * 100)}%` : '0%';

  const list = document.getElementById('auditList');
  list.innerHTML = log.slice(0, 15).map((x) =>
    `<div class="row-item"><span><strong>${x.decision}</strong> • ${x.pair} (${x.tf})</span><span>${x.status} • ${x.refTime}</span></div>`
  ).join('') || '<div class="muted">Sin predicciones registradas aún.</div>';
}

function drawChart(candles, pair, tf) {
  const canvas = document.getElementById('chartCanvas');
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const view = candles.slice(-50);
  const hi = Math.max(...view.map((c) => c.high));
  const lo = Math.min(...view.map((c) => c.low));
  const span = Math.max(1e-9, hi - lo);
  const step = (canvas.width - 24) / view.length;
  view.forEach((c, i) => {
    const x = 12 + i * step + step / 2;
    const toY = (p) => 16 + (1 - (p - lo) / span) * (canvas.height - 32);
    const col = c.close > c.open ? '#34d399' : c.close < c.open ? '#fb7185' : '#fbbf24';
    ctx.strokeStyle = col;
    ctx.beginPath(); ctx.moveTo(x, toY(c.high)); ctx.lineTo(x, toY(c.low)); ctx.stroke();
    ctx.fillStyle = col;
    ctx.fillRect(x - Math.max(2, step * 0.32), Math.min(toY(c.open), toY(c.close)), Math.max(4, step * 0.64), Math.max(2, Math.abs(toY(c.close) - toY(c.open))));
  });
  document.getElementById('chartMeta').textContent = `${pair} • ${tf}`;
}

function offerSwitch(candidate, currentPair) {
  if (pendingSwitch && pendingSwitch.pair === candidate.pair) return;
  pendingSwitch = candidate;
  let rem = 15;
  const banner = document.getElementById('switchBanner');
  banner.hidden = false;
  document.getElementById('switchCountdown').textContent = `${rem}s`;
  document.getElementById('switchText').textContent =
    `El motor sugiere cambiar de ${currentPair} a ${candidate.pair} (${candidate.decision} ${candidate.confidence}% • ${candidate.market.status}).`;

  if (switchTimer) clearInterval(switchTimer);
  switchTimer = setInterval(() => {
    rem -= 1;
    document.getElementById('switchCountdown').textContent = `${Math.max(0, rem)}s`;
    if (rem <= 0) confirmSwitch();
  }, 1000);
}

function cancelSwitch() {
  if (switchTimer) { clearInterval(switchTimer); switchTimer = null; }
  pendingSwitch = null;
  document.getElementById('switchBanner').hidden = true;
}

function confirmSwitch() {
  if (!pendingSwitch) return;
  const target = pendingSwitch.pair;
  cancelSwitch();
  document.getElementById('pairSelect').value = target;
  isolateCycle(`Ciclo previo aislado. Cambiado a ${target}.`);
  runOnce(true);
}

async function scanRadar() {
  const key = getApiKey();
  const tf = document.getElementById('tfSelect').value;
  const list = document.getElementById('radarList');
  if (!key) {
    list.innerHTML = FOREX_WATCHLIST.map((p) => {
      const m = getMarketInfo(p);
      return `<div class="row-item"><strong>${p}</strong><span class="badge ${m.cls}">${m.label}</span></div>`;
    }).join('');
    return;
  }

  const rows = [];
  for (const pair of FOREX_WATCHLIST) {
    const market = getMarketInfo(pair);
    try {
      const candles = await fetchTimeSeries(pair, tf, 120, key, 25000);
      const res = runMultiStrategyEngine({ candles, pair, tf, auditHistory: loadAuditLog() });
      const score = res.attractiveness + (market.status === 'ABIERTO' ? 15 : 0);
      rows.push({ pair, market, score, ...res });
    } catch {
      rows.push({ pair, market, score: -1, decision: '--', confidence: 0 });
    }
  }
  rows.sort((a, b) => b.score - a.score);
  const top = rows[0];
  if (top && top.score >= 0) {
    document.getElementById('suggestedVal').textContent = `${top.pair} (${top.confidence}%)`;
    const curPair = document.getElementById('pairSelect').value;
    if (runningAuto && top.pair !== curPair && top.score >= 70) {
      offerSwitch(top, curPair);
    }
  }
  list.innerHTML = rows.map((r) =>
    `<div class="row-item"><span><strong>${r.pair}</strong> • <span class="badge ${r.market.cls}">${r.market.status}</span></span><span>${r.decision} ${r.confidence ? r.confidence + '%' : ''}</span></div>`
  ).join('');
}

async function runOnce(isAutoTrigger = false) {
  const mySession = sessionId;
  const key = getApiKey();
  const pair = document.getElementById('pairSelect').value;
  const tf = document.getElementById('tfSelect').value;
  const market = getMarketInfo(pair);

  document.getElementById('livePair').textContent = pair;
  const badge = document.getElementById('marketBadge');
  badge.className = `badge ${market.cls}`;
  badge.textContent = market.label;

  if (!key) {
    document.getElementById('connStatus').textContent = 'Ingresa tu API Key de Twelve Data abajo';
    return;
  }

  try {
    const candles = await fetchTimeSeries(pair, tf, 210, key, 8000);
    if (mySession !== sessionId) return;

    const prev = candles[candles.length - 2];
    const cur = candles[candles.length - 1];
    settlePredictions(pair, tf, prev);

    const res = runMultiStrategyEngine({ candles, pair, tf, auditHistory: loadAuditLog() });
    const dec = cur.close < 10 ? 5 : 2;
    document.getElementById('livePrice').textContent = cur.close.toFixed(dec);
    document.getElementById('lastCloseInfo').textContent = `Último cierre real (t-1): ${prev.close.toFixed(dec)} (${prev.time})`;
    document.getElementById('cPrev').textContent = prev.close >= prev.open ? 'ALCISTA' : 'BAJISTA';
    document.getElementById('cPrevMeta').textContent = `C: ${prev.close.toFixed(dec)}`;
    document.getElementById('cCur').textContent = cur.close >= cur.open ? 'ALCISTA' : 'BAJISTA';
    document.getElementById('cCurMeta').textContent = `Δ ${(cur.close - cur.open).toFixed(dec)}`;
    document.getElementById('cNext').textContent = res.decision;
    document.getElementById('cNextMeta').textContent = `${res.confidence}%`;

    const box = document.getElementById('signalBox');
    box.textContent = res.decision;
    box.className = 'signal-box ' + (res.decision === 'COMPRAR' ? 'buy' : res.decision === 'VENDER' ? 'sell' : 'wait');
    document.getElementById('confidenceVal').textContent = `${res.confidence}%`;
    document.getElementById('regimeVal').textContent = res.regime;
    document.getElementById('explainBox').textContent = res.explanation;
    document.getElementById('connStatus').textContent = `Conectado • Sesión #${mySession}`;

    drawChart(candles, pair, tf);
    recordPrediction({
      sessionId: mySession,
      pair,
      tf,
      decision: res.decision,
      confidence: res.confidence,
      refTime: cur.time,
      refClose: cur.close,
      targetTime: null
    });
    renderAudit();

    if (runningAuto || isAutoTrigger) {
      const rem = (tfSeconds(tf) - (Math.floor(Date.now() / 1000) % tfSeconds(tf))) * 1000;
      loopTimer = setTimeout(() => {
        if (mySession === sessionId && runningAuto) {
          scanRadar();
          runOnce(true);
        }
      }, Math.min(25000, Math.max(6000, rem)));
    }
  } catch (err) {
    document.getElementById('connStatus').textContent = `Error: ${err.message}`;
  }
}

function startClock() {
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = setInterval(() => {
    const tf = document.getElementById('tfSelect').value;
    const sec = tfSeconds(tf);
    const rem = sec - (Math.floor(Date.now() / 1000) % sec);
    document.getElementById('candleTimer').textContent =
      `${String(Math.floor(rem / 60)).padStart(2, '0')}:${String(rem % 60).padStart(2, '0')}`;
  }, 1000);
}

window.addEventListener('DOMContentLoaded', () => {
  populatePairs();
  startClock();
  renderAudit();
  scanRadar();

  const savedKey = getApiKey();
  if (savedKey) document.getElementById('apiKeyInput').value = savedKey;

  document.getElementById('btnManual').addEventListener('click', () => {
    if (runningAuto) return;
    isolateCycle('Análisis manual iniciado en ciclo aislado.');
    runningManual = true;
    runOnce(false);
  });

  document.getElementById('btnAuto').addEventListener('click', () => {
    runningAuto = !runningAuto;
    isolateCycle(runningAuto ? 'Modo automático activado (manual deshabilitado).' : 'Modo automático desactivado (manual habilitado).');
    if (runningAuto) {
      scanRadar();
      runOnce(true);
    }
  });

  document.getElementById('btnStop').addEventListener('click', () => {
    runningAuto = false;
    cancelSwitch();
    isolateCycle('Análisis detenido.');
  });

  document.getElementById('pairSelect').addEventListener('change', () => {
    cancelSwitch();
    isolateCycle('Activo cambiado: ciclo previo aislado.');
    if (runningAuto || runningManual) runOnce(runningAuto);
  });

  document.getElementById('tfSelect').addEventListener('change', () => {
    cancelSwitch();
    isolateCycle('Temporalidad cambiada: ciclo previo aislado.');
    if (runningAuto || runningManual) runOnce(runningAuto);
  });

  document.getElementById('btnScan').addEventListener('click', scanRadar);
  document.getElementById('btnConfirmSwitch').addEventListener('click', confirmSwitch);
  document.getElementById('btnCancelSwitch').addEventListener('click', cancelSwitch);

  document.getElementById('btnSaveKey').addEventListener('click', () => {
    const val = document.getElementById('apiKeyInput').value.trim();
    if (!val) return;
    localStorage.setItem(KEY_API, val);
    document.getElementById('apiMsg').textContent = 'API Key guardada localmente.';
    scanRadar();
    runOnce(runningAuto);
  });

  document.getElementById('btnClearKey').addEventListener('click', () => {
    localStorage.removeItem(KEY_API);
    document.getElementById('apiKeyInput').value = '';
    document.getElementById('apiMsg').textContent = 'API Key eliminada.';
  });

  document.getElementById('btnExportAudit').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(loadAuditLog(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'trader-bot-27-audit.json';
    a.click();
  });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
});
