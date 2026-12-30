const KEY_TD = 'bt27_td_key_v1';
const KEY_PAIR = 'bt27_pair_v1';
const KEY_TF = 'bt27_tf_v1';
const KEY_PREC = 'bt27_prec_v1';
const KEY_PARAMS = 'bt27_params_v1';
const KEY_TRADES = 'bt27_trades_v1';
const KEY_LOCKS = 'bt27_locks_v1';
const KEY_SNAP = 'bt27_last_snap_v1';
const KEY_ENGINE_MODE = 'bt27_engine_mode_v1';
const APP_VERSION = 'v1.6.11';

const DEFAULT_PARAMS = {
    rsiPeriod: 14,
    rsiOversold: 30,
    rsiOverbought: 70,
    candlesCount: 60,
    rsiWeight: 26,
    engineMode: 'adaptive',
    streakBonus: 6,
    autoIntervalMode: 'candle_close',
    soundEnabled: true,
    vibrationEnabled: true
};

const PRECISION_THRESHOLDS = {
    rapido: 15,
    balanceado: 26,
    pro: 38,
    quirurgico: 52
};

let audioCtx = null;
let autoTimer = null;
let autoTimeout = null;
let autoActive = false;
let clockTimer = null;
let contextTimer = null;
let liveChartTimer = null;
let liveTickOffset = 0;
let isAnalyzing = false;
let manualCountdownSec = 0;
let manualCountdownTimer = null;
let wasTimerAtZero = false;
let lastCandleCloseTime = null;
let manualScheduledTimer = null;
let manualScheduledRemaining = 0;
let confirmCloseTimer = null;
let confirmNextCloseTimer = null;
let deferredInstallPrompt = null;

let latestCandles = [];
let scannerState = {
    mode: 'wait',
    confidence: 0,
    scanning: false,
    phase: 0
};

function tfSeconds(tf) {
    return ({ '1min': 60, '5min': 300, '15min': 900, '1h': 3600 })[tf] || 300;
}

function loadKey() {
    try { return (localStorage.getItem(KEY_TD) || '').trim(); } catch (e) { return ''; }
}

function saveKey(val) {
    try {
        const clean = (val || '').trim();
        if (clean) localStorage.setItem(KEY_TD, clean);
        else localStorage.removeItem(KEY_TD);
    } catch (e) {}
}

function loadEngineMode() {
    try {
        const m = localStorage.getItem(KEY_ENGINE_MODE);
        return (m === 'adaptive' || m === 'original') ? m : null;
    } catch (e) { return null; }
}

function saveEngineMode(mode) {
    try {
        if (mode === 'adaptive' || mode === 'original') {
            localStorage.setItem(KEY_ENGINE_MODE, mode);
        }
    } catch (e) {}
}

function loadParams() {
    try {
        const raw = localStorage.getItem(KEY_PARAMS);
        const parsed = raw ? JSON.parse(raw) : {};
        const explicitMode = loadEngineMode();
        const merged = { ...DEFAULT_PARAMS, ...parsed };
        if (explicitMode) merged.engineMode = explicitMode;
        return merged;
    } catch (e) {
        return { ...DEFAULT_PARAMS };
    }
}

function saveParams(p) {
    try {
        const mode = (p && (p.engineMode === 'adaptive' || p.engineMode === 'original'))
            ? p.engineMode
            : DEFAULT_PARAMS.engineMode;
        const clean = { ...DEFAULT_PARAMS, ...p, engineMode: mode };
        localStorage.setItem(KEY_PARAMS, JSON.stringify(clean));
        saveEngineMode(mode);
    } catch (e) {}
}

function resetAnalysesForModeSwitch(newMode) {
    try {
        localStorage.removeItem(KEY_TRADES);
        localStorage.removeItem(KEY_SNAP);
    } catch (e) {}
    latestCandles = [];
    scannerState.mode = 'wait';
    scannerState.confidence = 0;
    renderStatsAndHistory();
    drawCandlesChart([], document.getElementById('pairSelect')?.value || 'EUR/USD', document.getElementById('tfSelect')?.value || '5min');
    renderHeroHistoricalContext([], 'ESPERAR');
    const hero = document.getElementById('signalHero');
    if (hero) hero.className = 'signal-hero state-wait';
    const act = document.getElementById('heroAction');
    if (act) act.textContent = 'ESPERAR';
    const sc = document.getElementById('heroScore');
    if (sc) sc.textContent = '0';
    const bar = document.getElementById('heroBar');
    if (bar) bar.style.width = '0%';
    const det = document.getElementById('heroDetail');
    if (det) det.textContent = `Modo ${newMode === 'adaptive' ? 'Adaptativo' : 'Original blindado'} activo • Análisis reiniciados.`;
}

function loadLocks() {
    try {
        const raw = JSON.parse(localStorage.getItem(KEY_LOCKS) || '{}');
        return { analyzeLocked: !!raw.analyzeLocked, resetLocked: !!raw.resetLocked };
    } catch (e) {
        return { analyzeLocked: false, resetLocked: false };
    }
}

function saveLocks(locks) {
    try { localStorage.setItem(KEY_LOCKS, JSON.stringify(locks)); } catch (e) {}
}


function saveLastSnap(snap) {
    try { localStorage.setItem(KEY_SNAP, JSON.stringify(snap)); } catch (e) {}
}

function loadLastSnap() {
    try {
        const raw = localStorage.getItem(KEY_SNAP);
        return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
}

function loadTrades() {
    try { return JSON.parse(localStorage.getItem(KEY_TRADES) || '[]'); } catch (e) { return []; }
}

function saveTrades(list) {
    try { localStorage.setItem(KEY_TRADES, JSON.stringify(list.slice(0, 120))); } catch (e) {}
}

function setConnStatus(ok, text) {
    const ring = document.getElementById('statusRing');
    const sub = document.getElementById('connStatusText');
    if (ring) ring.className = 'pulse-ring' + (ok === true ? ' ok' : (ok === false ? ' err' : ''));
    if (sub) sub.textContent = text;
}

function renderBanner(id, htmlOrText, type = '', isHtml = false) {
    const el = document.getElementById(id);
    if (!el) return;
    el.className = 'conn-banner' + (type ? ` ${type}` : '');
    if (isHtml) el.innerHTML = htmlOrText;
    else el.textContent = htmlOrText;
}

function triggerVibration(kind) {
    const params = loadParams();
    if (!params.vibrationEnabled || !navigator.vibrate) return;
    try {
        if (kind === 'COMPRA') navigator.vibrate([90, 50, 140]);
        else if (kind === 'VENTA') navigator.vibrate([180, 60, 90, 60, 180]);
        else navigator.vibrate(45);
    } catch (e) {}
}

function playSignalTone(signal) {
    const params = loadParams();
    if (!params.soundEnabled) return;
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!audioCtx) audioCtx = new AC();
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

        const now = audioCtx.currentTime;
        const notes = signal === 'COMPRA'
            ? [587.33, 783.99, 1046.5]
            : (signal === 'VENTA'
                ? [523.25, 392.0, 293.66]
                : [440, 493.88]);

        notes.forEach((freq, idx) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            const start = now + idx * 0.095;
            const dur = signal === 'ESPERAR' ? 0.11 : 0.16;
            osc.type = signal === 'VENTA' ? 'sawtooth' : (signal === 'COMPRA' ? 'triangle' : 'sine');
            osc.frequency.setValueAtTime(freq, start);
            gain.gain.setValueAtTime(0.001, start);
            gain.gain.exponentialRampToValueAtTime(signal === 'ESPERAR' ? 0.07 : 0.16, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(start);
            osc.stop(start + dur + 0.02);
        });
    } catch (e) {}
}


function calcCandleStreak(candles) {
    if (!Array.isArray(candles) || candles.length < 2) return { dir: 0, count: 0, label: '--' };
    let dir = 0, count = 0;
    for (let i = candles.length - 1; i >= 0; i--) {
        const c = candles[i];
        const range = Math.max(1e-9, c.high - c.low);
        const isDoji = (Math.abs(c.close - c.open) / range <= 0.06) && (Math.abs(c.close - c.open) <= Math.max(1e-9, c.close * 0.00004));
        if (isDoji) break;
        const d = c.close >= c.open ? 1 : -1;
        if (dir === 0) { dir = d; count = 1; }
        else if (d === dir) { count++; }
        else break;
    }
    const label = count === 0 ? 'Doji' : `${count}${dir > 0 ? '▲' : '▼'}`;
    return { dir, count, label };
}

function computeAdaptiveThreshold(baseThreshold, candles, streakBonus = 6) {
    if (!Array.isArray(candles) || candles.length < 10) return { threshold: baseThreshold, bonus: 0, reason: 'base' };
    const recent = candles.slice(-16);
    const ranges = recent.map(c => Math.max(1e-9, c.high - c.low));
    const closes = recent.map(c => c.close);
    const avgRangePct = (ranges.reduce((a, b) => a + b, 0) / ranges.length / Math.max(1e-9, closes[closes.length - 1])) * 100;

    let factor = 1.0;
    let volNote = 'vol media';
    if (avgRangePct < 0.04) { factor = 0.72; volNote = 'vol baja (-28% umbral)'; }
    else if (avgRangePct > 0.12) { factor = 1.15; volNote = 'vol alta (+15% umbral)'; }

    const streak = calcCandleStreak(candles);
    const bonus = streak.count >= 2 ? Math.min(streakBonus * (streak.count - 1), 16) * streak.dir : 0;
    const threshold = Math.max(10, Math.round(baseThreshold * factor));
    return { threshold, bonus, reason: `${volNote}, racha ${streak.label}` };
}

function calcRsi(closes, period = 14) {
    const p = Math.max(2, Math.min(50, parseInt(period, 10) || 14));
    if (closes.length <= p) return 50;
    let gains = 0, losses = 0;
    for (let i = 1; i <= p; i++) {
        const diff = closes[i] - closes[i - 1];
        if (diff >= 0) gains += diff;
        else losses -= diff;
    }
    let avgG = gains / p;
    let avgL = losses / p;
    for (let i = p + 1; i < closes.length; i++) {
        const diff = closes[i] - closes[i - 1];
        avgG = (avgG * (p - 1) + (diff > 0 ? diff : 0)) / p;
        avgL = (avgL * (p - 1) + (diff < 0 ? -diff : 0)) / p;
    }
    if (avgL === 0) return 100;
    return 100 - 100 / (1 + avgG / avgL);
}

// Lectura puramente descriptiva del histórico y contexto de mercado (NO altera el motor de predicción)
function renderHeroHistoricalContext(candles, signal) {
    const badgeEl = document.getElementById('ctxTrendBadge');
    const ratioEl = document.getElementById('ctxCandleRatio');
    const volEl = document.getElementById('ctxVolatility');
    const tapeEl = document.getElementById('heroTape');
    const forecastEl = document.getElementById('heroForecast');
    if (!badgeEl || !ratioEl || !volEl || !tapeEl || !forecastEl) return;

    if (!Array.isArray(candles) || candles.length < 4) {
        badgeEl.className = 'ctx-badge';
        badgeEl.textContent = 'Histórico: --';
        ratioEl.textContent = 'Velas: 0/0';
        volEl.textContent = 'Vol: --';
        tapeEl.innerHTML = '';
        forecastEl.textContent = 'Lectura futura esperada: conecta Twelve Data para evaluar tendencia, estructura y cierre probable.';
        return;
    }

    const recent = candles.slice(-16);
    let bullCount = 0, bearCount = 0, dojiCount = 0;
    const ranges = recent.map(c => Math.max(1e-9, c.high - c.low));
    const maxRange = Math.max(...ranges);

    tapeEl.innerHTML = recent.map((c, idx) => {
        const range = Math.max(1e-9, c.high - c.low);
        const body = Math.abs(c.close - c.open);
        const isDoji = (body / range <= 0.06) && (body <= Math.max(1e-9, c.close * 0.00004));
        const isBull = c.close >= c.open;
        if (isDoji) dojiCount++;
        else if (isBull) bullCount++;
        else bearCount++;
        const hPct = Math.max(18, Math.min(100, Math.round((range / maxRange) * 100)));
        const cls = isDoji ? 'doji' : (isBull ? 'bull' : 'bear');
        const lastCls = idx === recent.length - 1 ? ' last' : '';
        return `<span class="tape-candle ${cls}${lastCls}" style="height:${hPct}%" title="${c.time || ''}"></span>`;
    }).join('');

    const closes = candles.map(c => c.close);
    const shortSma = closes.slice(-6).reduce((a, b) => a + b, 0) / Math.min(6, closes.length);
    const longSma = closes.slice(-20).reduce((a, b) => a + b, 0) / Math.min(20, closes.length);
    const slopePct = ((shortSma - longSma) / Math.max(1e-9, longSma)) * 100;

    const last = candles[candles.length - 1];
    const prev = candles[candles.length - 2];
    const lastIsBull = last.close >= last.open;

    let futureCandleLabel = 'AMARILLA (DOJI/PAUSA)';
    let badgeCls = 'ctx-badge wait';
    if (signal === 'COMPRA') {
        futureCandleLabel = 'VERDE (ALCISTA)';
        badgeCls = 'ctx-badge bull';
    } else if (signal === 'VENTA') {
        futureCandleLabel = 'ROJA (BAJISTA)';
        badgeCls = 'ctx-badge bear';
    } else if (slopePct < -0.04 && !lastIsBull) {
        futureCandleLabel = 'PROB. ROJA (FILTRO)';
        badgeCls = 'ctx-badge bear';
    } else if (slopePct > 0.04 && lastIsBull) {
        futureCandleLabel = 'PROB. VERDE (FILTRO)';
        badgeCls = 'ctx-badge bull';
    }

    const avgRangePct = (ranges.reduce((a, b) => a + b, 0) / ranges.length / Math.max(1e-9, closes[closes.length - 1])) * 100;
    const volLabel = avgRangePct > 0.12 ? 'Alta' : (avgRangePct > 0.04 ? 'Media' : 'Baja');

    badgeEl.className = badgeCls;
    badgeEl.textContent = `Futura vela: ${futureCandleLabel}`;
    ratioEl.textContent = `Velas ${recent.length}: ${bullCount}▲ / ${bearCount}▼${dojiCount ? ` / ${dojiCount}◈` : ''}`;
    volEl.textContent = `Vol: ${volLabel}`;
    const streakEl = document.getElementById('ctxStreak');
    if (streakEl) {
        const st = calcCandleStreak(candles);
        streakEl.textContent = `Racha: ${st.label}`;
    }

    const wickTop = last.high - Math.max(last.open, last.close);
    const wickBot = Math.min(last.open, last.close) - last.low;
    const rejection = wickTop > wickBot * 1.5
        ? 'rechazo superior (presión vendedora)'
        : (wickBot > wickTop * 1.5 ? 'rechazo inferior (absorción compradora)' : 'cuerpo equilibrado');

    const momentum = last.close >= prev.close ? 'continuidad de cierre' : 'retroceso reciente';
    const expectedCandle = signal === 'COMPRA'
        ? 'vela futura VERDE con sesgo alcista o mecha de continuación'
        : (signal === 'VENTA'
            ? 'vela futura ROJA con sesgo bajista o prueba de mínimos'
            : 'motor original en ESPERAR (no alcanzó umbral) • posible vela de transición o pausa');

    forecastEl.textContent = `Contexto para vela futura: ${expectedCandle} • ${momentum} y ${rejection}.`;
}

function evaluatePreviousTrades(trades, pair, tf, latestCandle) {
    if (!latestCandle || !Array.isArray(trades)) return trades;
    return trades.map(t => {
        if (t.status && t.status !== 'PENDIENTE') return t;
        if (t.pair !== pair || t.tf !== tf) return t;
        if (t.candleTime === latestCandle.time) return t;
        if (t.signal !== 'COMPRA' && t.signal !== 'VENTA') return t;

        if (t.closeConfirmed === false) return t;
        const entry = Number(t.refClosePrice || 0);
        const close = Number(latestCandle.close || 0);
        if (!entry || !close) return t;

        const diffAbs = Math.abs(close - entry);
        const diffPct = (diffAbs / entry) * 100;
        const tfDojiPct = ({ '1min': 0.0025, '5min': 0.0045, '15min': 0.007, '1h': 0.012 })[tf] || 0.0045;
        const minPipNoise = entry < 10 ? 0.00003 : 0.02;
        const isTrueDoji = (diffPct < tfDojiPct) && (diffAbs <= Math.max(minPipNoise, entry * (tfDojiPct / 100)));

        if (isTrueDoji) {
            return { ...t, status: 'DOJI', evalPrice: close, deltaPts: close - entry };
        }
        const won = (t.signal === 'COMPRA' && close > entry) || (t.signal === 'VENTA' && close < entry);
        return { ...t, status: won ? 'ACIERTO' : 'FALLO', evalPrice: close, deltaPts: close - entry };
    });
}

function renderStatsAndHistory() {
    const trades = loadTrades();
    let wins = 0, losses = 0, doji = 0;
    trades.forEach(t => {
        if (t.status === 'ACIERTO') wins++;
        else if (t.status === 'FALLO') losses++;
        else if (t.status === 'DOJI') doji++;
    });
    const total = wins + losses;
    const winrate = total > 0 ? Math.round((wins / total) * 100) : 0;

    const wEl = document.getElementById('statWins');
    const lEl = document.getElementById('statLosses');
    const dEl = document.getElementById('statDoji');
    const rEl = document.getElementById('statWinrate');
    if (wEl) wEl.textContent = String(wins);
    if (lEl) lEl.textContent = String(losses);
    if (dEl) dEl.textContent = String(doji);
    if (rEl) rEl.textContent = `${winrate}%`;

    const countEl = document.getElementById('histCount');
    const listEl = document.getElementById('histList');
    if (countEl) countEl.textContent = `${trades.length} registros`;
    if (!listEl) return;
    if (!trades.length) {
        listEl.innerHTML = '<div class="brand-sub">Sin análisis registrados.</div>';
        return;
    }
    listEl.innerHTML = trades.slice(0, 15).map(t => {
        const badge = t.status ? ` [${t.status}]` : '';
        const dec = Number(t.refClosePrice || 0) < 10 ? 5 : 2;
        const deltaTxt = (typeof t.deltaPts === 'number' && Number.isFinite(t.deltaPts))
            ? ` • ${t.deltaPts >= 0 ? '+' : ''}${t.deltaPts.toFixed(dec)}`
            : '';
        return `<div class="hist-item"><span><strong>${t.signal}</strong>${badge} • ${t.pair} (${t.tf})${deltaTxt}</span><span>${t.conf}% • ${t.candleTime}</span></div>`;
    }).join('');
}

function clearScheduledManualAnalysis() {
    if (manualScheduledTimer) {
        clearInterval(manualScheduledTimer);
        manualScheduledTimer = null;
    }
    manualScheduledRemaining = 0;
}

function getSecondsToCandleClose() {
    const tf = document.getElementById('tfSelect')?.value || '5min';
    const sec = tfSeconds(tf);
    const nowMs = Date.now();
    const remSec = sec - (Math.floor(nowMs / 1000) % sec);
    const leadSec = 1;
    let targetSec = remSec - leadSec;
    if (targetSec <= 0) targetSec = remSec;
    return Math.max(1, targetSec);
}

function scheduleManualCandleAnalysis() {
    if (manualScheduledTimer || isAnalyzing || autoActive) return;
    const locks = loadLocks();
    if (locks.analyzeLocked) return;

    manualScheduledRemaining = getSecondsToCandleClose();
    applyLocksToUI();

    manualScheduledTimer = setInterval(async () => {
        manualScheduledRemaining = Math.max(0, manualScheduledRemaining - 1);
        updateAnalyzeButtonLabel();
        if (manualScheduledRemaining <= 0) {
            clearInterval(manualScheduledTimer);
            manualScheduledTimer = null;
            applyLocksToUI();
            if (!autoActive) {
                await analyzeNow();
            }
        }
    }, 1000);
}

function updateAnalyzeButtonLabel() {
    const lbl = document.getElementById('btnAnalyzeText');
    if (!lbl) return;
    if (isAnalyzing) {
        lbl.textContent = 'Analizando...';
    } else if (autoActive) {
        lbl.textContent = 'Auto activo';
    } else if (manualScheduledRemaining > 0) {
        lbl.textContent = `Disparo en ${manualScheduledRemaining}s`;
    } else {
        lbl.textContent = 'Analizar vela actual';
    }
}

function applyLocksToUI() {
    const locks = loadLocks();
    const btnAnalyze = document.getElementById('btnAnalyze');
    const btnLockAnalyze = document.getElementById('btnLockAnalyze');
    const btnResetStats = document.getElementById('btnResetStats');
    const btnLockReset = document.getElementById('btnLockReset');

    if (btnAnalyze) {
        btnAnalyze.disabled = isAnalyzing || locks.analyzeLocked || autoActive || manualScheduledRemaining > 0;
        btnAnalyze.classList.toggle('locked', locks.analyzeLocked || autoActive || manualScheduledRemaining > 0);
    }
    updateAnalyzeButtonLabel();
    if (btnLockAnalyze) {
        btnLockAnalyze.textContent = locks.analyzeLocked ? '🔒' : '🔓';
        btnLockAnalyze.classList.toggle('on', locks.analyzeLocked);
    }
    if (btnResetStats) {
        btnResetStats.disabled = locks.resetLocked;
        btnResetStats.classList.toggle('locked', locks.resetLocked);
    }
    if (btnLockReset) {
        btnLockReset.textContent = locks.resetLocked ? '🔒' : '🔓';
        btnLockReset.classList.toggle('locked', locks.resetLocked);
    }
}

function drawScannerLoop() {
    const canvas = document.getElementById('scannerCanvas');
    if (canvas) {
        const ctx = canvas.getContext('2d');
        const w = canvas.width;
        const h = canvas.height;
        scannerState.phase += scannerState.scanning ? 0.16 : 0.055;

        const palette = scannerState.mode === 'buy'
            ? { main: '#2dd4bf', glow: 'rgba(45, 212, 191, 0.25)', bg: '#071618' }
            : (scannerState.mode === 'sell'
                ? { main: '#fb7185', glow: 'rgba(251, 113, 133, 0.25)', bg: '#190812' }
                : { main: '#22d3ee', glow: 'rgba(167, 139, 250, 0.22)', bg: '#090614' });

        ctx.fillStyle = palette.bg;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(167, 139, 250, 0.12)';
        ctx.lineWidth = 1;
        for (let x = 0; x < w; x += 32) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
        }

        const ampBase = Math.max(8, (scannerState.confidence / 100) * 24);
        ctx.beginPath();
        for (let x = 0; x < w; x += 4) {
            const norm = x / w;
            const env = Math.sin(norm * Math.PI);
            const y = h / 2 + Math.sin(x * 0.055 + scannerState.phase) * ampBase * env
                + Math.cos(x * 0.11 - scannerState.phase * 1.3) * (ampBase * 0.35) * env;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = palette.main;
        ctx.lineWidth = 2.4;
        ctx.stroke();

        const scanX = ((scannerState.phase * 26) % (w + 60)) - 30;
        const grad = ctx.createLinearGradient(scanX - 30, 0, scanX + 30, 0);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(0.5, palette.glow);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(scanX - 30, 0, 60, h);
    }
    requestAnimationFrame(drawScannerLoop);
}

function drawCandlesChart(candles, pair, tf) {
    const canvas = document.getElementById('candlesCanvas');
    const meta = document.getElementById('chartMeta');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#090614';
    ctx.fillRect(0, 0, w, h);

    if (!Array.isArray(candles) || candles.length < 2) {
        ctx.fillStyle = '#b4a7d6';
        ctx.font = '13px sans-serif';
        ctx.fillText('Conecta Twelve Data y analiza para ver las velas', 16, h / 2);
        if (meta) meta.textContent = 'Sin datos';
        return;
    }

    const baseView = candles.slice(-36);
    const view = baseView.map((c, idx) => {
        if (idx !== baseView.length - 1 || liveTickOffset === 0) return c;
        const spanLocal = Math.max(1e-9, c.high - c.low);
        const delta = spanLocal * liveTickOffset;
        const nextClose = Math.max(1e-9, c.close + delta);
        return {
            ...c,
            close: nextClose,
            high: Math.max(c.high, nextClose),
            low: Math.min(c.low, nextClose)
        };
    });
    let minP = Infinity, maxP = -Infinity;
    view.forEach(c => {
        if (c.low < minP) minP = c.low;
        if (c.high > maxP) maxP = c.high;
    });
    const span = Math.max(1e-9, maxP - minP);
    const padY = 18;
    const plotH = h - padY * 2;
    const toY = (p) => padY + (1 - (p - minP) / span) * plotH;

    ctx.strokeStyle = 'rgba(167, 139, 250, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
        const y = padY + (plotH / 3) * i;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w - 58, y); ctx.stroke();
    }

    const plotW = w - 64;
    const step = plotW / view.length;
    const bodyW = Math.max(3, step * 0.62);

    view.forEach((c, idx) => {
        const x = 8 + idx * step + step / 2;
        const yHigh = toY(c.high);
        const yLow = toY(c.low);
        const yOpen = toY(c.open);
        const yClose = toY(c.close);
        const bull = c.close >= c.open;
        const color = bull ? '#2dd4bf' : '#fb7185';

        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(x, yHigh); ctx.lineTo(x, yLow); ctx.stroke();

        const top = Math.min(yOpen, yClose);
        const height = Math.max(2, Math.abs(yClose - yOpen));
        ctx.fillStyle = color;
        ctx.fillRect(x - bodyW / 2, top, bodyW, height);
    });

    const last = view[view.length - 1];
    const dec = last.close < 10 ? 5 : 2;
    ctx.fillStyle = '#b4a7d6';
    ctx.font = '11px monospace';
    ctx.fillText(maxP.toFixed(dec), w - 54, padY + 6);
    ctx.fillText(minP.toFixed(dec), w - 54, h - padY);

    const lastY = toY(last.close);
    ctx.strokeStyle = '#22d3ee';
    ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(0, lastY); ctx.lineTo(w - 56, lastY); ctx.stroke();
    ctx.setLineDash([]);

    if (meta) meta.textContent = `${pair} • ${tf} • ${last.close.toFixed(dec)}`;
}

async function fetchCandles(symbol, interval, outputsize, apiKey) {
    const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&outputsize=${encodeURIComponent(outputsize)}&apikey=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('Respuesta no JSON de Twelve Data'); }
    if (!res.ok || data.status === 'error' || data.code) {
        throw new Error(data.message || `HTTP ${res.status}`);
    }
    if (!Array.isArray(data.values) || data.values.length < 10) {
        throw new Error('Twelve Data no devolvió suficientes velas');
    }
    return [...data.values].reverse().map(v => ({
        time: v.datetime,
        open: Number(v.open),
        high: Number(v.high),
        low: Number(v.low),
        close: Number(v.close)
    })).filter(c => Number.isFinite(c.close) && c.close > 0);
}

async function connectAndTestKey() {
    const input = document.getElementById('apiKeyInput');
    const key = (input?.value || '').trim();
    if (!key) {
        renderBanner('connBanner', 'Escribe o pega una API Key válida de Twelve Data.', 'err');
        setConnStatus(false, 'Sin API Key');
        return;
    }
    renderBanner('connBanner', 'Probando conexión con Twelve Data...', '');
    try {
        const pair = document.getElementById('pairSelect')?.value || 'EUR/USD';
        const tf = document.getElementById('tfSelect')?.value || '5min';
        const candles = await fetchCandles(pair, tf, 40, key);
        liveTickOffset = 0;
        latestCandles = candles;
        drawCandlesChart(candles, pair, tf);
        renderHeroHistoricalContext(candles, 'ESPERAR');
        saveKey(key);
        const last = candles[candles.length - 1];
        setConnStatus(true, `Conectado • ${pair} ${last.close}`);
        renderBanner('connBanner', `✅ Conexión verificada con Twelve Data (${pair} @ ${last.close}).`, 'ok');
        saveLastSnap({ pair, tf, price: String(last.close), time: last.time, signal: 'ESPERAR', conf: 0, scoreText: '', rsiText: '--', paText: '--', candles });
    } catch (err) {
        setConnStatus(false, 'Error de conexión');
        renderBanner('connBanner', `❌ No se pudo conectar: ${err.message}. Revisa tu clave o límite de plan, o usa <strong>Borrar clave</strong>.`, 'err', true);
    }
}

function clearApiKey() {
    saveKey('');
    const input = document.getElementById('apiKeyInput');
    if (input) {
        input.value = '';
        input.focus();
    }
    setConnStatus(null, 'Sin conectar a Twelve Data');
    renderBanner('connBanner', 'Clave borrada. Ingresa una nueva API Key y toca <strong>Conectar y probar</strong>.', '', true);
}


function clearConfirmCloseTimer() {
    if (confirmCloseTimer) {
        clearTimeout(confirmCloseTimer);
        confirmCloseTimer = null;
    }
    if (confirmNextCloseTimer) {
        clearTimeout(confirmNextCloseTimer);
        confirmNextCloseTimer = null;
    }
}

function applyConfirmedCandleToHeroAndSnap(pair, tf, candle, dec, suffixLabel) {
    const realClose = Number(candle.close);
    if (!Number.isFinite(realClose) || realClose <= 0) return realClose;
    const realPriceFmt = realClose.toFixed(dec);
    const priceEl = document.getElementById('heroPrice');
    if (priceEl) priceEl.textContent = realPriceFmt;
    const detEl = document.getElementById('heroDetail');
    if (detEl) {
        const cleaned = detEl.textContent.replace(/ • (Cierre real TD|Cierre t\+1 TD): [0-9.]+/g, '');
        detEl.textContent = `${cleaned} • ${suffixLabel}: ${realPriceFmt}`;
    }
    const snap = loadLastSnap();
    if (snap && snap.pair === pair && snap.tf === tf) {
        snap.price = realPriceFmt;
        snap.time = candle.time;
        snap.candles = latestCandles;
        saveLastSnap(snap);
    }
    return realClose;
}

function scheduleNextCandleEvaluation(pair, tf, key, signalCandleTime, dec) {
    if (confirmNextCloseTimer) {
        clearTimeout(confirmNextCloseTimer);
        confirmNextCloseTimer = null;
    }
    const sec = tfSeconds(tf);
    const nowMs = Date.now();
    const remMs = (sec - (Math.floor(nowMs / 1000) % sec)) * 1000;
    const waitNextMs = Math.max(2500, remMs + sec * 1000 + 2500);

    confirmNextCloseTimer = setTimeout(async () => {
        confirmNextCloseTimer = null;
        if (!key) return;
        try {
            const params = loadParams();
            const nextCandles = await fetchCandles(pair, tf, Math.max(20, params.candlesCount), key);
            if (!Array.isArray(nextCandles) || nextCandles.length < 2) return;

            const tPlusOne = nextCandles[nextCandles.length - 2] || nextCandles[nextCandles.length - 1];
            const realNextClose = Number(tPlusOne.close);
            if (!Number.isFinite(realNextClose) || realNextClose <= 0) return;

            latestCandles = nextCandles;
            liveTickOffset = 0;
            applyConfirmedCandleToHeroAndSnap(pair, tf, tPlusOne, dec, 'Cierre t+1 TD');

            let trades = loadTrades();
            trades = trades.map(t => {
                if (t.pair === pair && t.tf === tf && t.candleTime === signalCandleTime && t.closeConfirmed === false) {
                    const baseCandle = nextCandles.find(c => c.time === signalCandleTime);
                    if (baseCandle && Number(baseCandle.close) > 0) {
                        return { ...t, refClosePrice: Number(baseCandle.close), closeConfirmed: true };
                    }
                }
                return t;
            });
            trades = evaluatePreviousTrades(trades, pair, tf, tPlusOne);
            saveTrades(trades);
            renderStatsAndHistory();
            drawCandlesChart(nextCandles, pair, tf);
            renderBanner('connBanner', `✅ Cierre t+1 confirmado (${tPlusOne.time} UTC @ ${realNextClose.toFixed(dec)}). Resultado real registrado.`, 'ok');
        } catch (err) {
            console.warn('No se pudo confirmar cierre t+1:', err.message);
        }
    }, waitNextMs);
}

function scheduleRealCloseConfirmation(pair, tf, key, signal, candleTimeAtShot, dec) {
    clearConfirmCloseTimer();
    const sec = tfSeconds(tf);
    const nowMs = Date.now();
    const remMs = (sec - (Math.floor(nowMs / 1000) % sec)) * 1000;
    const waitMs = Math.max(2200, Math.min(6000, remMs + 2200));

    confirmCloseTimer = setTimeout(async () => {
        confirmCloseTimer = null;
        if (!key) return;
        try {
            const params = loadParams();
            const closedCandles = await fetchCandles(pair, tf, Math.max(20, params.candlesCount), key);
            if (!Array.isArray(closedCandles) || closedCandles.length < 2) return;

            const refCandle = closedCandles.find(c => c.time === candleTimeAtShot) || closedCandles[closedCandles.length - 2] || closedCandles[closedCandles.length - 1];
            const realClose = Number(refCandle.close);
            if (!Number.isFinite(realClose) || realClose <= 0) return;

            latestCandles = closedCandles;
            liveTickOffset = 0;
            applyConfirmedCandleToHeroAndSnap(pair, tf, refCandle, dec, 'Cierre real TD');

            let trades = loadTrades();
            let updated = false;
            trades = trades.map(t => {
                if (!updated && t.pair === pair && t.tf === tf && t.candleTime === candleTimeAtShot && t.status === 'PENDIENTE') {
                    updated = true;
                    return { ...t, refClosePrice: realClose, closeConfirmed: true };
                }
                return t;
            });

            const lastClosed = closedCandles[closedCandles.length - 1];
            if (lastClosed && lastClosed.time !== candleTimeAtShot) {
                trades = evaluatePreviousTrades(trades, pair, tf, lastClosed);
            }
            saveTrades(trades);
            renderStatsAndHistory();
            drawCandlesChart(closedCandles, pair, tf);
            renderBanner('connBanner', `✅ Cierre real confirmado por Twelve Data (${refCandle.time} UTC @ ${realClose.toFixed(dec)}). Estadística calibrada.`, 'ok');

            if (signal === 'COMPRA' || signal === 'VENTA') {
                scheduleNextCandleEvaluation(pair, tf, key, candleTimeAtShot, dec);
            }
        } catch (err) {
            console.warn('No se pudo confirmar cierre real:', err.message);
        }
    }, waitMs);
}

async function analyzeNow() {
    const locks = loadLocks();
    if (isAnalyzing || locks.analyzeLocked) return;

    const key = loadKey() || (document.getElementById('apiKeyInput')?.value || '').trim();
    const pair = document.getElementById('pairSelect')?.value || 'EUR/USD';
    const tf = document.getElementById('tfSelect')?.value || '5min';
    const prec = document.getElementById('precisionSelect')?.value || 'pro';
    const params = loadParams();

    document.getElementById('heroPair').textContent = pair;
    document.getElementById('heroTf').textContent = tf;
    document.getElementById('stRsiLabel').textContent = `RSI (${params.rsiPeriod})`;

    if (!key) {
        setConnStatus(false, 'Falta API Key');
        renderBanner('connBanner', 'Falta tu API Key de Twelve Data.', 'err');
        document.getElementById('heroDetail').textContent = 'Configura tu API Key antes de analizar.';
        return;
    }

    isAnalyzing = true;
    scannerState.scanning = true;
    applyLocksToUI();

    try {
        const candles = await fetchCandles(pair, tf, params.candlesCount, key);
        liveTickOffset = 0;
        latestCandles = candles;
        drawCandlesChart(candles, pair, tf);
        saveKey(key);

        const closes = candles.map(c => c.close);
        const last = candles[candles.length - 1];
        const dec = last.close < 10 ? 5 : 2;
        const formattedPrice = last.close.toFixed(dec);

        const rsiVal = calcRsi(closes, params.rsiPeriod);
        const pa = window.FXPriceAction
            ? window.FXPriceAction.detectPriceActionPatterns(candles)
            : { score: 0, summary: 'N/A' };

        let score = pa.score;
        if (rsiVal <= params.rsiOversold) score += params.rsiWeight;
        else if (rsiVal >= params.rsiOverbought) score -= params.rsiWeight;

        const baseThreshold = PRECISION_THRESHOLDS[prec] || 38;
        let threshold = baseThreshold;
        let modeTag = 'Blindado';
        let adaptiveInfo = '';
        if (params.engineMode === 'adaptive') {
            const ad = computeAdaptiveThreshold(baseThreshold, candles, params.streakBonus);
            threshold = ad.threshold;
            score += ad.bonus;
            modeTag = 'Adaptativo';
            adaptiveInfo = ` • Adapt(${ad.reason})`;
        }
        const ratio = Math.abs(score) / Math.max(1, threshold);
        const confidence = Math.min(98, Math.max(5, Math.round(Math.min(1.5, ratio) * 65)));

        let signal = 'ESPERAR';
        let note = ` [${modeTag}]${adaptiveInfo}`;
        if (score >= threshold) {
            signal = 'COMPRA';
        } else if (score <= -threshold) {
            signal = 'VENTA';
        }

        scannerState.mode = signal === 'COMPRA' ? 'buy' : (signal === 'VENTA' ? 'sell' : 'wait');
        scannerState.confidence = confidence;

        const scoreLabel = `${score >= 0 ? '+' : ''}${score} / ${threshold}`;
        const barPct = Math.min(100, Math.max(4, Math.round(Math.min(1.5, ratio) * 67)));
        const hero = document.getElementById('signalHero');
        hero.className = 'signal-hero ' + (signal === 'COMPRA' ? 'state-buy' : (signal === 'VENTA' ? 'state-sell' : 'state-wait'));
        document.getElementById('heroAction').textContent = signal;
        document.getElementById('heroPrice').textContent = formattedPrice;
        document.getElementById('heroScore').textContent = scoreLabel;
        document.getElementById('heroBar').style.width = `${barPct}%`;
        document.getElementById('heroDetail').textContent = `Score ${score >= 0 ? '+' : ''}${score} (umbral ${threshold}) • RSI(${params.rsiPeriod}) ${rsiVal.toFixed(1)}${note}`;
        document.getElementById('stRsi').textContent = rsiVal.toFixed(1);
        document.getElementById('stPa').textContent = pa.summary;
        renderHeroHistoricalContext(candles, signal);

        setConnStatus(true, `Conectado • ${pair} ${formattedPrice}`);
        renderBanner('connBanner', `✅ Última lectura OK (${last.time} UTC).`, 'ok');
        saveLastSnap({
            pair, tf, price: formattedPrice, time: last.time,
            signal, conf: confidence, scoreLabel, barPct,
            scoreText: `Score ${score >= 0 ? '+' : ''}${score} (umbral ${threshold}) • RSI(${params.rsiPeriod}) ${rsiVal.toFixed(1)}${note}`,
            rsiText: rsiVal.toFixed(1),
            paText: pa.summary,
            candles
        });

        let trades = evaluatePreviousTrades(loadTrades(), pair, tf, last);
        if (signal === 'COMPRA' || signal === 'VENTA') {
            const alreadyLogged = trades.some(t => t.pair === pair && t.tf === tf && t.candleTime === last.time && (t.signal === 'COMPRA' || t.signal === 'VENTA'));
            if (!alreadyLogged) {
                trades.unshift({
                    pair,
                    tf,
                    signal,
                    rsiPeriod: params.rsiPeriod,
                    rsi: rsiVal.toFixed(1),
                    conf: confidence,
                    refClosePrice: 0,
                    closeConfirmed: false,
                    status: 'PENDIENTE',
                    candleTime: last.time
                });
            }
        }
        saveTrades(trades);
        renderStatsAndHistory();
        playSignalTone(signal);
        triggerVibration(signal);
        renderBanner('connBanner', `⏱ Señal emitida (1 s antes) • Esperando cierre efectivo de Twelve Data...`, 'ok');
        scheduleRealCloseConfirmation(pair, tf, key, signal, last.time, dec);
    } catch (err) {
        setConnStatus(false, 'Error API');
        renderBanner('connBanner', `❌ Error al consultar Twelve Data: ${err.message}`, 'err');
        document.getElementById('heroDetail').textContent = `Error: ${err.message}`;
    } finally {
        scannerState.scanning = false;
        isAnalyzing = false;
        applyLocksToUI();
    }
}

function syncParamsToUI() {
    const p = loadParams();
    document.getElementById('rsiPeriodSelect').value = String(p.rsiPeriod);
    document.getElementById('rsiOversoldInput').value = p.rsiOversold;
    document.getElementById('rsiOverboughtInput').value = p.rsiOverbought;
    document.getElementById('candlesCountInput').value = p.candlesCount;
    document.getElementById('rsiWeightInput').value = p.rsiWeight;
    document.getElementById('engineModeSelect').value = String(p.engineMode || 'original');
    document.getElementById('streakBonusInput').value = p.streakBonus ?? 6;
    document.getElementById('autoIntervalSelect').value = String(p.autoIntervalMode || 'candle_close');
    document.getElementById('stRsiLabel').textContent = `RSI (${p.rsiPeriod})`;

    const sndBtn = document.getElementById('btnSoundToggle');
    if (sndBtn) {
        sndBtn.classList.toggle('on', !!p.soundEnabled);
        sndBtn.textContent = p.soundEnabled ? '🔊 Sonido: ON' : '🔇 Sonido: OFF';
    }
    const vibBtn = document.getElementById('btnVibToggle');
    if (vibBtn) {
        vibBtn.classList.toggle('on', !!p.vibrationEnabled);
        vibBtn.textContent = p.vibrationEnabled ? '📳 Vib: ON' : '📴 Vib: OFF';
    }
}

function startClock() {
    if (clockTimer) clearInterval(clockTimer);
    const tick = () => {
        const tf = document.getElementById('tfSelect')?.value || '5min';
        const sec = tfSeconds(tf);
        const rem = sec - (Math.floor(Date.now() / 1000) % sec);
        document.getElementById('candleTimer').textContent =
            `${String(Math.floor(rem / 60)).padStart(2, '0')}:${String(rem % 60).padStart(2, '0')}`;
        wasTimerAtZero = (rem === sec);
    };
    tick();
    clockTimer = setInterval(tick, 1000);
}

function clearAutoTimers() {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
    if (autoTimeout) { clearTimeout(autoTimeout); autoTimeout = null; }
}

function restartAutoTimer() {
    clearAutoTimers();
    if (!autoActive) return;

    const mode = loadParams().autoIntervalMode || 'candle_close';
    if (mode === 'candle_close') {
        const scheduleNextClose = () => {
            const tf = document.getElementById('tfSelect')?.value || '5min';
            const sec = tfSeconds(tf);
            const nowMs = Date.now();
            const remSec = sec - (Math.floor(nowMs / 1000) % sec);
            const leadMs = 1000;
            let delayMs = remSec * 1000 - leadMs;
            if (delayMs < 250) delayMs = (sec + remSec) * 1000 - leadMs;
            autoTimeout = setTimeout(async () => {
                if (!autoActive) return;
                await analyzeNow();
                if (autoActive) scheduleNextClose();
            }, delayMs);
        };
        scheduleNextClose();
        return;
    }

    const ms = parseInt(mode, 10) || 60000;
    autoTimer = setInterval(analyzeNow, ms);
}

function initPwaControls() {
    const statusEl = document.getElementById('installStatus');
    const verEl = document.getElementById('versionStatusText');
    const installBtn = document.getElementById('btnInstallApp');
    const uninstallBtn = document.getElementById('btnUninstallApp');
    const checkBtn = document.getElementById('btnCheckUpdate');
    const purgeBtn = document.getElementById('btnPurgeCache');
    const installTip = document.getElementById('installTip');
    const uninstallTip = document.getElementById('uninstallTip');

    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (statusEl) {
        statusEl.textContent = isStandalone ? 'Instalada en pantalla completa' : 'Úsala como app en pantalla completa';
    }
    if (verEl) verEl.textContent = `Versión instalada: ${APP_VERSION}`;

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        if (installTip) installTip.hidden = true;
    });

    installBtn?.addEventListener('click', async () => {
        if (deferredInstallPrompt) {
            deferredInstallPrompt.prompt();
            await deferredInstallPrompt.userChoice.catch(() => {});
            deferredInstallPrompt = null;
        } else if (installTip) {
            installTip.hidden = !installTip.hidden;
        }
    });

    uninstallBtn?.addEventListener('click', () => {
        if (uninstallTip) uninstallTip.hidden = !uninstallTip.hidden;
    });

    checkBtn?.addEventListener('click', async () => {
        if (verEl) verEl.textContent = 'Verificando actualización...';
        try {
            if ('serviceWorker' in navigator) {
                const reg = await navigator.serviceWorker.getRegistration();
                if (reg) {
                    await reg.update();
                    if (reg.waiting) {
                        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                        window.location.reload();
                        return;
                    }
                }
            }
            const res = await fetch(`./manifest.json?t=${Date.now()}`, { cache: 'no-store' });
            if (res.ok) {
                if (verEl) verEl.textContent = `Al día (${APP_VERSION})`;
            } else if (verEl) {
                verEl.textContent = `Versión instalada: ${APP_VERSION}`;
            }
        } catch (e) {
            if (verEl) verEl.textContent = `Sin conexión para verificar (${APP_VERSION})`;
        }
    });

    purgeBtn?.addEventListener('click', async () => {
        try {
            if ('caches' in window) {
                const keys = await caches.keys();
                await Promise.all(keys.map(k => caches.delete(k)));
            }
            if ('serviceWorker' in navigator) {
                const regs = await navigator.serviceWorker.getRegistrations();
                await Promise.all(regs.map(r => r.unregister()));
            }
        } catch (e) {}
        window.location.reload();
    });
}

window.addEventListener('DOMContentLoaded', () => {
    startClock();
    if (contextTimer) clearInterval(contextTimer);
    contextTimer = setInterval(() => {
        if (Array.isArray(latestCandles) && latestCandles.length >= 4) {
            const curSig = document.getElementById('heroAction')?.textContent || 'ESPERAR';
            renderHeroHistoricalContext(latestCandles, curSig);
        }
    }, 15000);
    if (liveChartTimer) clearInterval(liveChartTimer);
    liveChartTimer = setInterval(() => {
        if (!Array.isArray(latestCandles) || latestCandles.length < 2) return;
        const t = Date.now() / 1000;
        liveTickOffset = Math.sin(t * 1.9) * 0.08 + Math.cos(t * 3.1) * 0.04;
        const pair = document.getElementById('pairSelect')?.value || 'EUR/USD';
        const tf = document.getElementById('tfSelect')?.value || '5min';
        drawCandlesChart(latestCandles, pair, tf);
    }, 1200);
    renderStatsAndHistory();
    drawCandlesChart([], 'EUR/USD', '5min');
    renderHeroHistoricalContext([], 'ESPERAR');
    requestAnimationFrame(drawScannerLoop);
    initPwaControls();

    try {
        const pair = localStorage.getItem(KEY_PAIR);
        const tf = localStorage.getItem(KEY_TF);
        const prec = localStorage.getItem(KEY_PREC);
        if (pair) document.getElementById('pairSelect').value = pair;
        if (tf) document.getElementById('tfSelect').value = tf;
        if (prec) document.getElementById('precisionSelect').value = prec;
    } catch (e) {}

    syncParamsToUI();
    applyLocksToUI();

    const savedKey = loadKey();
    if (savedKey) {
        document.getElementById('apiKeyInput').value = savedKey;
        const snap = loadLastSnap();
        if (snap && Array.isArray(snap.candles) && snap.candles.length >= 4) {
            latestCandles = snap.candles;
            const curPair = document.getElementById('pairSelect').value;
            const curTf = document.getElementById('tfSelect').value;
            document.getElementById('heroPair').textContent = snap.pair || curPair;
            document.getElementById('heroTf').textContent = snap.tf || curTf;
            document.getElementById('heroPrice').textContent = snap.price || '-.-----';
            document.getElementById('heroAction').textContent = snap.signal || 'ESPERAR';
            document.getElementById('heroScore').textContent = snap.scoreLabel || `${snap.conf || 0}%`;
            document.getElementById('heroBar').style.width = `${snap.barPct ?? (snap.conf || 0)}%`;
            if (snap.scoreText) document.getElementById('heroDetail').textContent = snap.scoreText;
            if (snap.rsiText) document.getElementById('stRsi').textContent = snap.rsiText;
            if (snap.paText) document.getElementById('stPa').textContent = snap.paText;
            const hero = document.getElementById('signalHero');
            hero.className = 'signal-hero ' + (snap.signal === 'COMPRA' ? 'state-buy' : (snap.signal === 'VENTA' ? 'state-sell' : 'state-wait'));
            scannerState.mode = snap.signal === 'COMPRA' ? 'buy' : (snap.signal === 'VENTA' ? 'sell' : 'wait');
            scannerState.confidence = snap.conf || 0;
            drawCandlesChart(snap.candles, snap.pair || curPair, snap.tf || curTf);
            renderHeroHistoricalContext(snap.candles, snap.signal || 'ESPERAR');
            setConnStatus(true, `Conectado (caché) • ${snap.pair || curPair} ${snap.price || ''}`);
            renderBanner('connBanner', `✅ Sesión restaurada tras recarga (${snap.time || 'última lectura'}).`, 'ok');
        } else {
            setConnStatus(null, 'Clave guardada • Toca Conectar y probar');
        }
    }

    document.getElementById('pairSelect').addEventListener('change', (e) => {
        localStorage.setItem(KEY_PAIR, e.target.value);
        document.getElementById('heroPair').textContent = e.target.value;
        drawCandlesChart(latestCandles, e.target.value, document.getElementById('tfSelect').value);
        renderHeroHistoricalContext(latestCandles, document.getElementById('heroAction').textContent);
    });
    document.getElementById('tfSelect').addEventListener('change', (e) => {
        localStorage.setItem(KEY_TF, e.target.value);
        document.getElementById('heroTf').textContent = e.target.value;
        startClock();
        restartAutoTimer();
        drawCandlesChart(latestCandles, document.getElementById('pairSelect').value, e.target.value);
        renderHeroHistoricalContext(latestCandles, document.getElementById('heroAction').textContent);
    });
    document.getElementById('precisionSelect').addEventListener('change', (e) => {
        localStorage.setItem(KEY_PREC, e.target.value);
    });

    document.getElementById('rsiPeriodSelect').addEventListener('change', (e) => {
        const p = loadParams();
        p.rsiPeriod = parseInt(e.target.value, 10) || 14;
        saveParams(p);
        document.getElementById('stRsiLabel').textContent = `RSI (${p.rsiPeriod})`;
    });

    document.getElementById('engineModeSelect').addEventListener('change', (e) => {
        const prevMode = loadParams().engineMode;
        const nextMode = e.target.value === 'adaptive' ? 'adaptive' : 'original';
        const p = loadParams();
        p.engineMode = nextMode;
        saveParams(p);
        if (prevMode !== nextMode) {
            resetAnalysesForModeSwitch(nextMode);
            renderBanner('paramsBanner', `Modo cambiado a ${nextMode === 'adaptive' ? 'Adaptativo' : 'Original blindado'} y análisis reiniciados.`, 'ok');
        }
    });

    document.getElementById('btnSaveParams').addEventListener('click', () => {
        const current = loadParams();
        const nextMode = document.getElementById('engineModeSelect').value === 'adaptive' ? 'adaptive' : 'original';
        const modeChanged = current.engineMode !== nextMode;
        const next = {
            ...current,
            rsiPeriod: Math.max(2, Math.min(50, parseInt(document.getElementById('rsiPeriodSelect').value, 10) || 14)),
            rsiOversold: Math.max(5, Math.min(45, parseInt(document.getElementById('rsiOversoldInput').value, 10) || 30)),
            rsiOverbought: Math.max(55, Math.min(95, parseInt(document.getElementById('rsiOverboughtInput').value, 10) || 70)),
            candlesCount: Math.max(25, Math.min(200, parseInt(document.getElementById('candlesCountInput').value, 10) || 60)),
            rsiWeight: Math.max(0, Math.min(60, parseInt(document.getElementById('rsiWeightInput').value, 10) || 26)),
            engineMode: nextMode,
            streakBonus: Math.max(0, Math.min(20, parseInt(document.getElementById('streakBonusInput').value, 10) ?? 6)),
            autoIntervalMode: document.getElementById('autoIntervalSelect').value || 'candle_close'
        };
        saveParams(next);
        if (modeChanged) {
            resetAnalysesForModeSwitch(nextMode);
        }
        syncParamsToUI();
        restartAutoTimer();
        renderBanner('paramsBanner', `Guardado (${nextMode === 'adaptive' ? 'Adaptativo' : 'Original blindado'}): RSI(${next.rsiPeriod}) ${next.rsiOversold}/${next.rsiOverbought}, peso ${next.rsiWeight}${modeChanged ? ' • análisis reiniciados' : ''}.`, 'ok');
    });

    document.getElementById('btnResetParams').addEventListener('click', () => {
        saveParams({ ...DEFAULT_PARAMS });
        syncParamsToUI();
        restartAutoTimer();
        renderBanner('paramsBanner', 'Parámetros restaurados (disparo al cierre de vela).', 'ok');
    });

    document.getElementById('btnSoundToggle').addEventListener('click', () => {
        const p = loadParams();
        p.soundEnabled = !p.soundEnabled;
        saveParams(p);
        syncParamsToUI();
    });

    document.getElementById('btnVibToggle').addEventListener('click', () => {
        const p = loadParams();
        p.vibrationEnabled = !p.vibrationEnabled;
        saveParams(p);
        syncParamsToUI();
        if (p.vibrationEnabled) triggerVibration('COMPRA');
    });

    document.getElementById('btnLockAnalyze').addEventListener('click', () => {
        const locks = loadLocks();
        locks.analyzeLocked = !locks.analyzeLocked;
        saveLocks(locks);
        applyLocksToUI();
    });

    document.getElementById('btnLockReset').addEventListener('click', () => {
        const locks = loadLocks();
        locks.resetLocked = !locks.resetLocked;
        saveLocks(locks);
        applyLocksToUI();
    });

    document.getElementById('btnConnect').addEventListener('click', connectAndTestKey);
    document.getElementById('btnClearKey').addEventListener('click', clearApiKey);
    document.getElementById('btnAnalyze').addEventListener('click', scheduleManualCandleAnalysis);
    document.getElementById('btnResetStats').addEventListener('click', () => {
        if (loadLocks().resetLocked) return;
        clearScheduledManualAnalysis();
        saveTrades([]);
        renderStatsAndHistory();
        applyLocksToUI();
    });

    document.getElementById('btnAuto').addEventListener('click', (e) => {
        autoActive = !autoActive;
        if (autoActive) {
            clearScheduledManualAnalysis();
        }
        e.currentTarget.classList.toggle('on', autoActive);
        e.currentTarget.textContent = autoActive ? 'Auto: ON' : 'Auto: OFF';
        applyLocksToUI();
        restartAutoTimer();
    });

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
});
