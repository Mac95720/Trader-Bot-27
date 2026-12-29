const KEY_TD = 'bt27_td_key_v1';
const KEY_PAIR = 'bt27_pair_v1';
const KEY_TF = 'bt27_tf_v1';
const KEY_PREC = 'bt27_prec_v1';
const KEY_PARAMS = 'bt27_params_v1';
const KEY_TRADES = 'bt27_trades_v1';
const APP_VERSION = 'v1.3.0';

const DEFAULT_PARAMS = {
    rsiPeriod: 14,
    rsiOversold: 30,
    rsiOverbought: 70,
    candlesCount: 60,
    rsiWeight: 26,
    autoIntervalMs: 60000,
    soundEnabled: true
};

const PRECISION_THRESHOLDS = {
    rapido: 15,
    balanceado: 26,
    pro: 38,
    quirurgico: 52
};

let audioCtx = null;
let autoTimer = null;
let autoActive = false;
let clockTimer = null;
let isAnalyzing = false;
let deferredInstallPrompt = null;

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

function loadParams() {
    try {
        const raw = localStorage.getItem(KEY_PARAMS);
        if (!raw) return { ...DEFAULT_PARAMS };
        return { ...DEFAULT_PARAMS, ...JSON.parse(raw) };
    } catch (e) {
        return { ...DEFAULT_PARAMS };
    }
}

function saveParams(p) {
    try { localStorage.setItem(KEY_PARAMS, JSON.stringify(p)); } catch (e) {}
}

function loadTrades() {
    try { return JSON.parse(localStorage.getItem(KEY_TRADES) || '[]'); } catch (e) { return []; }
}

function saveTrades(list) {
    try { localStorage.setItem(KEY_TRADES, JSON.stringify(list.slice(0, 100))); } catch (e) {}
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

function playSignalTone(signal) {
    const params = loadParams();
    if (!params.soundEnabled) return;
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!audioCtx) audioCtx = new AC();
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        const freq = signal === 'COMPRA' ? 880 : (signal === 'VENTA' ? 440 : 620);
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.16, audioCtx.currentTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.25);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.26);
    } catch (e) {}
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
        const candles = await fetchCandles(pair, tf, 20, key);
        saveKey(key);
        const last = candles[candles.length - 1];
        setConnStatus(true, `Conectado • ${pair} ${last.close}`);
        renderBanner('connBanner', `✅ Conexión verificada con Twelve Data (${pair} @ ${last.close}).`, 'ok');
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

function renderHistory() {
    const trades = loadTrades();
    const countEl = document.getElementById('histCount');
    const listEl = document.getElementById('histList');
    if (countEl) countEl.textContent = `${trades.length} registros`;
    if (!listEl) return;
    if (!trades.length) {
        listEl.innerHTML = '<div class="brand-sub">Sin análisis registrados.</div>';
        return;
    }
    listEl.innerHTML = trades.slice(0, 15).map(t =>
        `<div class="hist-item"><span><strong>${t.signal}</strong> • ${t.pair} (${t.tf}, RSI ${t.rsiPeriod})</span><span>${t.conf}% • ${t.candleTime}</span></div>`
    ).join('');
}

async function analyzeNow() {
    if (isAnalyzing) return;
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
    const btn = document.getElementById('btnAnalyze');
    if (btn) btn.disabled = true;

    try {
        const candles = await fetchCandles(pair, tf, params.candlesCount, key);
        saveKey(key);
        const closes = candles.map(c => c.close);
        const last = candles[candles.length - 1];
        const rsiVal = calcRsi(closes, params.rsiPeriod);
        const pa = window.FXPriceAction
            ? window.FXPriceAction.detectPriceActionPatterns(candles)
            : { score: 0, summary: 'N/A' };

        let score = pa.score;
        if (rsiVal <= params.rsiOversold) score += params.rsiWeight;
        else if (rsiVal >= params.rsiOverbought) score -= params.rsiWeight;

        const threshold = PRECISION_THRESHOLDS[prec] || 38;
        const confidence = Math.min(98, Math.max(15, Math.round((Math.abs(score) / Math.max(1, threshold)) * 65)));

        let signal = 'ESPERAR';
        let note = '';
        if (score >= threshold) {
            signal = 'COMPRA';
        } else if (score <= -threshold) {
            signal = 'VENTA';
        } else if (confidence >= 50 && Math.abs(score) >= 12) {
            signal = score > 0 ? 'COMPRA' : 'VENTA';
            note = ' (señal moderada ≥50%)';
        }

        const hero = document.getElementById('signalHero');
        hero.className = 'signal-hero ' + (signal === 'COMPRA' ? 'state-buy' : (signal === 'VENTA' ? 'state-sell' : 'state-wait'));
        document.getElementById('heroAction').textContent = signal;
        document.getElementById('heroPrice').textContent = last.close.toFixed(last.close < 10 ? 5 : 2);
        document.getElementById('heroScore').textContent = `${confidence}%`;
        document.getElementById('heroBar').style.width = `${confidence}%`;
        document.getElementById('heroDetail').textContent = `Score ${score >= 0 ? '+' : ''}${score} (umbral ${threshold}) • RSI(${params.rsiPeriod}) ${rsiVal.toFixed(1)}${note}`;
        document.getElementById('stRsi').textContent = rsiVal.toFixed(1);
        document.getElementById('stPa').textContent = pa.summary;

        setConnStatus(true, `Conectado • ${pair} ${last.close}`);
        renderBanner('connBanner', `✅ Última lectura OK (${last.time} UTC).`, 'ok');

        const trades = loadTrades();
        trades.unshift({
            pair,
            tf,
            signal,
            rsiPeriod: params.rsiPeriod,
            rsi: rsiVal.toFixed(1),
            conf: confidence,
            candleTime: last.time
        });
        saveTrades(trades);
        renderHistory();
        playSignalTone(signal);
    } catch (err) {
        setConnStatus(false, 'Error API');
        renderBanner('connBanner', `❌ Error al consultar Twelve Data: ${err.message}`, 'err');
        document.getElementById('heroDetail').textContent = `Error: ${err.message}`;
    } finally {
        isAnalyzing = false;
        if (btn) btn.disabled = false;
    }
}

function syncParamsToUI() {
    const p = loadParams();
    document.getElementById('rsiPeriodSelect').value = String(p.rsiPeriod);
    document.getElementById('rsiOversoldInput').value = p.rsiOversold;
    document.getElementById('rsiOverboughtInput').value = p.rsiOverbought;
    document.getElementById('candlesCountInput').value = p.candlesCount;
    document.getElementById('rsiWeightInput').value = p.rsiWeight;
    document.getElementById('autoIntervalSelect').value = String(p.autoIntervalMs);
    document.getElementById('stRsiLabel').textContent = `RSI (${p.rsiPeriod})`;
    const sndBtn = document.getElementById('btnSoundToggle');
    if (sndBtn) {
        sndBtn.classList.toggle('on', !!p.soundEnabled);
        sndBtn.textContent = p.soundEnabled ? '🔊 Sonido: ON' : '🔇 Sonido: OFF';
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
    };
    tick();
    clockTimer = setInterval(tick, 1000);
}

function restartAutoTimer() {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
    if (!autoActive) return;
    const ms = loadParams().autoIntervalMs || 60000;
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
    renderHistory();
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

    const savedKey = loadKey();
    if (savedKey) {
        document.getElementById('apiKeyInput').value = savedKey;
        setConnStatus(null, 'Clave guardada • Toca Conectar y probar');
    }

    document.getElementById('pairSelect').addEventListener('change', (e) => {
        localStorage.setItem(KEY_PAIR, e.target.value);
        document.getElementById('heroPair').textContent = e.target.value;
    });
    document.getElementById('tfSelect').addEventListener('change', (e) => {
        localStorage.setItem(KEY_TF, e.target.value);
        document.getElementById('heroTf').textContent = e.target.value;
        startClock();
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

    document.getElementById('btnSaveParams').addEventListener('click', () => {
        const current = loadParams();
        const next = {
            ...current,
            rsiPeriod: Math.max(2, Math.min(50, parseInt(document.getElementById('rsiPeriodSelect').value, 10) || 14)),
            rsiOversold: Math.max(5, Math.min(45, parseInt(document.getElementById('rsiOversoldInput').value, 10) || 30)),
            rsiOverbought: Math.max(55, Math.min(95, parseInt(document.getElementById('rsiOverboughtInput').value, 10) || 70)),
            candlesCount: Math.max(25, Math.min(200, parseInt(document.getElementById('candlesCountInput').value, 10) || 60)),
            rsiWeight: Math.max(0, Math.min(60, parseInt(document.getElementById('rsiWeightInput').value, 10) || 26)),
            autoIntervalMs: parseInt(document.getElementById('autoIntervalSelect').value, 10) || 60000
        };
        saveParams(next);
        syncParamsToUI();
        restartAutoTimer();
        renderBanner('paramsBanner', `Guardado: RSI(${next.rsiPeriod}) ${next.rsiOversold}/${next.rsiOverbought}, peso ${next.rsiWeight}, ${next.candlesCount} velas.`, 'ok');
    });

    document.getElementById('btnResetParams').addEventListener('click', () => {
        saveParams({ ...DEFAULT_PARAMS });
        syncParamsToUI();
        restartAutoTimer();
        renderBanner('paramsBanner', 'Parámetros restaurados a valores por defecto.', 'ok');
    });

    document.getElementById('btnSoundToggle').addEventListener('click', () => {
        const p = loadParams();
        p.soundEnabled = !p.soundEnabled;
        saveParams(p);
        syncParamsToUI();
    });

    document.getElementById('btnConnect').addEventListener('click', connectAndTestKey);
    document.getElementById('btnClearKey').addEventListener('click', clearApiKey);
    document.getElementById('btnAnalyze').addEventListener('click', analyzeNow);
    document.getElementById('btnResetStats').addEventListener('click', () => {
        saveTrades([]);
        renderHistory();
    });

    document.getElementById('btnAuto').addEventListener('click', (e) => {
        autoActive = !autoActive;
        e.currentTarget.classList.toggle('on', autoActive);
        e.currentTarget.textContent = autoActive ? 'Auto: ON' : 'Auto: OFF';
        restartAutoTimer();
    });

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
});
