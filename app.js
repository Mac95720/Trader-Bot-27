const STORAGE_KEY = 'bt27_td_key_v1';
const PREF_PAIR = 'bt27_pair_v1';
const PREF_TF = 'bt27_tf_v1';
const PREF_PREC = 'bt27_prec_v1';
const TRADES_KEY = 'bt27_trades_v1';

const PRECISION_CONFIG = {
    rapido:     { threshold: 15, label: 'Rápido' },
    balanceado: { threshold: 26, label: 'Balanceado' },
    pro:        { threshold: 38, label: 'Pro' },
    quirurgico: { threshold: 52, label: 'Quirúrgico' }
};

function getPrecisionConfig() {
    const sel = document.getElementById('precisionSelect');
    const val = sel ? sel.value : 'pro';
    return PRECISION_CONFIG[val] || PRECISION_CONFIG.pro;
}

let audioCtx = null;
let analyser = null;
let autoTimer = null;
let autoActive = false;



let postCloseConfirmTimer = null;
const FIXED_PRE_TRIGGER_SEC = 1;

function schedulePostCloseConfirmation(tf) {
    if (postCloseConfirmTimer) {
        clearTimeout(postCloseConfirmTimer);
        postCloseConfirmTimer = null;
    }
    const sec = tfSeconds(tf);
    const nowSec = Math.floor(Date.now() / 1000);
    const rem = sec - (nowSec % sec);
    const confirmDelayMs = (rem + 1.5) * 1000;
    postCloseConfirmTimer = setTimeout(() => {
        postCloseConfirmTimer = null;
        if (isAnalyzing) return;
        if (Date.now() - lastAutoRunTs < 4000) return;
        if (!loadKey()) return;
        lastAutoRunTs = Date.now();
        analyzeNow({ isPostCloseConfirm: true });
    }, confirmDelayMs);
}

function scheduleCandleCloseAuto(callback) {
    const tf = document.getElementById('tfSelect').value;
    const sec = tfSeconds(tf);
    const nowSec = Math.floor(Date.now() / 1000);
    const rem = sec - (nowSec % sec);
    const targetSec = rem - FIXED_PRE_TRIGGER_SEC;
    const delayMs = (targetSec > 0.2 ? targetSec : (sec + rem - FIXED_PRE_TRIGGER_SEC)) * 1000;
    return setTimeout(() => {
        if (!autoTimer || !autoActive) return;
        callback({ isPreTrigger: true, latencyOffset: FIXED_PRE_TRIGGER_SEC });
        schedulePostCloseConfirmation(tf);
        if (autoTimer && autoActive) autoTimer = scheduleCandleCloseAuto(callback);
    }, delayMs);
}
let evalTimer = null;
let clockTimer = null;
let deferredInstallPrompt = null;
let specEnergy = 0.25;
let specColor = '#38bdf8';
let specPhase = 0;

const APP_VERSION = 'v1.0.0';
let swRegistration = null;

async function checkForAppUpdate(manual = false) {
    const btn = document.getElementById('btnCheckUpdate');
    if (!('serviceWorker' in navigator) || !swRegistration) return;
    try {
        await swRegistration.update();
        const res = await fetch(`./sw.js?t=${Date.now()}`, { cache: 'no-store' });
        const txt = await res.text();
        const remoteMatch = txt.match(/CACHE_NAME\s*=\s*['"]([^'"]+)['"]/);
        const remoteVer = remoteMatch ? remoteMatch[1].replace('bot-trading-27-pro-', '') : null;

        if (swRegistration.waiting) {
            swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
            return;
        }
        const statusEl = document.getElementById('versionStatusText');
        if (statusEl) {
            statusEl.textContent = remoteVer && remoteVer !== APP_VERSION
                ? `Nueva versión ${remoteVer} disponible`
                : `Versión instalada: ${APP_VERSION} (al día)`;
        }
        if (btn && manual) {
            btn.textContent = remoteVer && remoteVer !== APP_VERSION
                ? `↻ Actualizando a ${remoteVer}...`
                : `✓ Al día`;
            setTimeout(() => { if (btn) btn.textContent = '↻ Verificar versión'; }, 2500);
        }
    } catch (e) {
        if (btn && manual) {
            btn.textContent = `! ${APP_VERSION}`;
            setTimeout(() => { if (btn) btn.textContent = `↻ ${APP_VERSION}`; }, 2500);
        }
    }
}

if ('serviceWorker' in navigator) {
    window.addEventListener('load', async () => {
        try {
            swRegistration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
            navigator.serviceWorker.addEventListener('controllerchange', () => {
                if (!window.__reloadingForSw) {
                    window.__reloadingForSw = true;
                    window.location.reload();
                }
            });
            checkForAppUpdate(false);
        } catch (e) {}
    });
}

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const st = document.getElementById('installStatus');
    if (st) st.textContent = 'Lista para instalar en este dispositivo';
});

window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    const st = document.getElementById('installStatus');
    const btn = document.getElementById('btnInstallApp');
    if (st) st.textContent = 'App ya instalada';
    if (btn) { btn.textContent = '✓ Instalada'; btn.disabled = true; }
});

function saveKey(val) {
    const clean = (val || '').trim();
    try { localStorage.setItem(STORAGE_KEY, clean); } catch (e) {}
    try {
        const exp = new Date(Date.now() + 365 * 86400000).toUTCString();
        document.cookie = `${STORAGE_KEY}=${encodeURIComponent(clean)};expires=${exp};path=/;SameSite=Lax`;
    } catch (e) {}
}

function loadKey() {
    try {
        const v = localStorage.getItem(STORAGE_KEY);
        if (v) return v.trim();
    } catch (e) {}
    const m = document.cookie.match(new RegExp('(?:^|; )' + STORAGE_KEY + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]).trim() : '';
}

function loadTrades() {
    try {
        const raw = localStorage.getItem(TRADES_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch (e) { return []; }
}

function saveTrades(list) {
    try { localStorage.setItem(TRADES_KEY, JSON.stringify(list.slice(0, 150))); } catch (e) {}
}

// --- DETECCIÓN DE MERCADO REAL CERRADO / SOLO OTC ---

// --- v1.0.0: CLASIFICACIÓN DE ACTIVOS, HORARIOS, VENTANA DE APERTURA Y UMBRALES ---
const CRYPTO_SYMBOLS = ['BTC/USD', 'ETH/USD', 'SOL/USD', 'XRP/USD'];
const COMMODITY_SYMBOLS = ['XAU/USD', 'XAG/USD', 'WTI/USD', 'BRENT/USD', 'NG/USD', 'HG/USD', 'XPT/USD'];
const STOCK_SYMBOLS = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'AMZN', 'GOOGL', 'META'];
const INDEX_SYMBOLS = ['SPX', 'NDX'];

function getAssetClass(symbol) {
    if (CRYPTO_SYMBOLS.includes(symbol)) return 'crypto';
    if (COMMODITY_SYMBOLS.includes(symbol)) return 'commodity';
    if (STOCK_SYMBOLS.includes(symbol)) return 'stock';
    if (INDEX_SYMBOLS.includes(symbol)) return 'index';
    return 'forex';
}

function getAssetThresholdOffset(symbol) {
    const cls = getAssetClass(symbol);
    if (cls === 'crypto') return 6;
    if (cls === 'stock') return 4;
    if (cls === 'commodity') return 3;
    if (cls === 'index') return 4;
    return 0;
}

function formatDurationMinutes(mins) {
    const safe = Math.max(1, Math.round(mins));
    if (safe < 60) return `${safe} min`;
    const h = Math.floor(safe / 60);
    const m = safe % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
}

function formatDurationSeconds(totalSec) {
    const safe = Math.max(1, Math.floor(totalSec));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
    if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
    return `${s}s`;
}

// --- v1.0.0: HORARIOS LOCALES DE MERCADO REAL + CUENTA REGRESIVA POR PAÍS ---
const MARKET_SESSIONS = {
    FX_24_5: {
        label: 'Forex Global (24/5)',
        tz: 'UTC',
        badgeShort: '24/5 FX'
    },
    FX_CLP: {
        label: 'Mercado Cambiario Chile (Santiago)',
        tz: 'America/Santiago',
        days: [1, 2, 3, 4, 5],
        openMin: 8 * 60 + 30,   // 08:30 local
        closeMin: 14 * 60,       // 14:00 local
        badgeShort: 'SCL 08:30-14:00'
    },
    FX_MXN: {
        label: 'Mercado Cambiario México (CDMX)',
        tz: 'America/Mexico_City',
        days: [1, 2, 3, 4, 5],
        openMin: 8 * 60,         // 08:00 local
        closeMin: 14 * 60,       // 14:00 local
        badgeShort: 'CDMX 08:00-14:00'
    },
    US_EQUITY: {
        label: 'EE.UU. (NYSE/NASDAQ)',
        tz: 'America/New_York',
        days: [1, 2, 3, 4, 5],
        openMin: 9 * 60 + 30,
        closeMin: 16 * 60,
        badgeShort: 'NYSE/NASDAQ'
    },
    US_CMD: {
        label: 'EE.UU. (NYMEX/COMEX)',
        tz: 'America/New_York',
        days: [1, 2, 3, 4, 5],
        openMin: 0,
        closeMin: 23 * 60,
        badgeShort: 'COMEX/NYMEX'
    }
};

function getSymbolSessionKey(symbol) {
    if (symbol === 'USD/CLP') return 'FX_CLP';
    if (symbol === 'USD/MXN') return 'FX_MXN';
    if (STOCK_SYMBOLS.includes(symbol) || INDEX_SYMBOLS.includes(symbol)) return 'US_EQUITY';
    if (COMMODITY_SYMBOLS.includes(symbol)) return 'US_CMD';
    return 'FX_24_5';
}

function getZonedTimeParts(tz, dateObj = new Date()) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    }).formatToParts(dateObj);
    const map = {};
    parts.forEach(p => { map[p.type] = p.value; });
    const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const day = dayMap[map.weekday] ?? dateObj.getUTCDay();
    const h = parseInt(map.hour || '0', 10) % 24;
    const m = parseInt(map.minute || '0', 10);
    const s = parseInt(map.second || '0', 10);
    return { day, mins: h * 60 + m, secToday: h * 3600 + m * 60 + s };
}

function formatLocalOpenClock(tz, openMin, daysAhead = 0) {
    const h = String(Math.floor(openMin / 60)).padStart(2, '0');
    const m = String(openMin % 60).padStart(2, '0');
    const refDate = new Date(Date.now() + daysAhead * 86400000);
    const dayLabel = new Intl.DateTimeFormat('es-CL', {
        timeZone: tz,
        weekday: 'short'
    }).format(refDate);
    return `${h}:${m} (${dayLabel}, hora local)`;
}

function getMarketScheduleInfo(symbol) {
    const cls = getAssetClass(symbol);
    if (cls === 'crypto') {
        return {
            state: '24_7',
            isClosed: false,
            isPreOpen: false,
            minutesToOpen: 0,
            secondsToOpen: 0,
            badgeText: '24/7 GLOBAL',
            badgeClass: 'open',
            verdict: 'Mercado cripto 24/7 (sin cierre por país)',
            alertTitle: '',
            alertHtml: '',
            detailHint: 'Cripto 24/7'
        };
    }

    const key = getSymbolSessionKey(symbol);
    const now = new Date();

    // Forex 24/5 (pares mayores/cruzados): abre Domingo 22:00 UTC, cierra Viernes 22:00 UTC
    if (key === 'FX_24_5') {
        const dayUTC = now.getUTCDay();
        const secUTC = now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds();
        const weekSec = dayUTC * 86400 + secUTC;
        const closeWeekSec = 5 * 86400 + 22 * 3600;
        const openWeekSec = 7 * 86400 + 22 * 3600;
        const sunOpenSec = 22 * 3600;
        const isClosed = weekSec >= closeWeekSec || (dayUTC === 0 && secUTC < sunOpenSec);

        if (!isClosed) {
            return {
                state: 'OPEN',
                isClosed: false,
                isPreOpen: false,
                minutesToClose: Math.ceil((closeWeekSec - weekSec) / 60),
                secondsToOpen: 0,
                badgeText: 'ABIERTO • 24/5 FX',
                badgeClass: 'open',
                verdict: 'Mercado Forex abierto 24/5 (puede haber variante OTC en bróker)',
                alertTitle: '',
                alertHtml: '',
                detailHint: 'Forex 24/5'
            };
        }

        const secToOpen = weekSec >= closeWeekSec ? (openWeekSec - weekSec) : (sunOpenSec - secUTC);
        const minsToOpen = Math.ceil(secToOpen / 60);
        const isPreOpen = secToOpen > 0 && secToOpen <= 7200;
        const countdownTxt = formatDurationSeconds(secToOpen);
        return {
            state: isPreOpen ? 'PRE_OPEN' : 'CLOSED',
            isClosed: true,
            isPreOpen,
            minutesToOpen: minsToOpen,
            secondsToOpen: secToOpen,
            badgeText: `CERRADO • ${countdownTxt}`,
            badgeClass: isPreOpen ? 'preopen' : 'closed',
            verdict: `Forex cerrado en fin de semana • Abre en ${countdownTxt}`,
            alertTitle: `⛔ FOREX CERRADO • ABRE EN ${countdownTxt}`,
            alertHtml: `Mercado Forex cerrado por fin de semana. Si el bróker lo muestra, es <strong>OTC</strong>.`
        };
    }

    const sess = MARKET_SESSIONS[key] || MARKET_SESSIONS.US_EQUITY;
    const { day, secToday } = getZonedTimeParts(sess.tz, now);
    const openSec = sess.openMin * 60;
    const closeSec = sess.closeMin * 60;
    const isWeekday = sess.days.includes(day);
    const isExoticFx = key === 'FX_CLP' || key === 'FX_MXN';

    if (isWeekday && secToday >= openSec && secToday < closeSec) {
        const remCloseSec = closeSec - secToday;
        return {
            state: 'OPEN',
            isClosed: false,
            isPreOpen: false,
            minutesToClose: Math.ceil(remCloseSec / 60),
            secondsToOpen: 0,
            badgeText: isExoticFx ? `24/5 FX • ${sess.badgeShort}` : `ABIERTO • ${sess.badgeShort}`,
            badgeClass: 'open',
            verdict: `${sess.label} abierto • Cierra en ${formatDurationSeconds(remCloseSec)}`,
            alertTitle: '',
            alertHtml: '',
            detailHint: `${sess.label} abierto`
        };
    }

    let secToOpen = 0;
    let daysAhead = 0;
    if (isWeekday && secToday < openSec) {
        secToOpen = openSec - secToday;
        daysAhead = 0;
    } else {
        daysAhead = 1;
        while (daysAhead <= 7) {
            const candidateDay = (day + daysAhead) % 7;
            if (sess.days.includes(candidateDay)) break;
            daysAhead++;
        }
        secToOpen = (daysAhead * 86400 - secToday) + openSec;
    }

    const minsToOpen = Math.ceil(secToOpen / 60);
    const isPreOpen = secToOpen > 0 && secToOpen <= 7200;
    const countdownTxt = formatDurationSeconds(secToOpen);
    const localOpenTxt = formatLocalOpenClock(sess.tz, sess.openMin, daysAhead);

    if (isExoticFx) {
        return {
            state: 'REF_OTC',
            isClosed: false,
            isPreOpen: false,
            minutesToOpen: minsToOpen,
            secondsToOpen: secToOpen,
            badgeText: `24/5 FX • OTC/REF • ${localOpenTxt.split(' ')[0]}`,
            badgeClass: 'open',
            verdict: `Fuera de rueda local (${sess.label}). Abre real a las ${localOpenTxt} (en ${countdownTxt}).`,
            alertTitle: `ℹ️ FUERA DE RUEDA LOCAL • ABRE ${localOpenTxt}`,
            alertHtml: `En <strong>${sess.label}</strong> el mercado real abre a las <strong>${localOpenTxt}</strong> (en <strong>${countdownTxt}</strong>). Fuera de ese horario, en bróker suele ser <strong>OTC</strong>.`
        };
    }

    return {
        state: isPreOpen ? 'PRE_OPEN' : 'CLOSED',
        isClosed: true,
        isPreOpen,
        minutesToOpen: minsToOpen,
        secondsToOpen: secToOpen,
        badgeText: `CERRADO • ${countdownTxt}`,
        badgeClass: isPreOpen ? 'preopen' : 'closed',
        verdict: `${sess.label} cerrado • Abre ${localOpenTxt} (en ${countdownTxt})`,
        alertTitle: `⛔ FUERA DE HORARIO (${sess.label}) • ABRE ${localOpenTxt}`,
        alertHtml: `Horario de <strong>${sess.label}</strong> cerrado. Abre a las <strong>${localOpenTxt}</strong> (en <strong>${countdownTxt}</strong>). Si el bróker lo muestra ahora, suele ser OTC.`
    };
}

function isAssetClosedNow(symbol) {
    return getMarketScheduleInfo(symbol).isClosed;
}

function updatePairSelectLabels() {
    const sel = document.getElementById('pairSelect');
    if (!sel) return;
    Array.from(sel.options).forEach(opt => {
        if (!opt.dataset.baseLabel) opt.dataset.baseLabel = opt.textContent;
        opt.textContent = opt.dataset.baseLabel;
    });
}

function isCryptoAsset(symbol) {
    return CRYPTO_SYMBOLS.includes(symbol);
}

function checkMarketStatus(symbol) {
    const sym = symbol || document.getElementById('pairSelect').value;
    const alertBox = document.getElementById('marketAlert');
    const alertTitle = document.getElementById('marketAlertTitle');
    const alertSub = document.getElementById('marketAlertSub');
    const statusBadge = document.getElementById('pairMarketStatus');

    const info = getMarketScheduleInfo(sym);

    if (statusBadge) {
        statusBadge.textContent = info.badgeText;
        statusBadge.className = `pair-status-badge ${info.badgeClass}`;
        statusBadge.title = info.verdict;
    }

    if (info.state === '24_7' || info.state === 'OPEN') {
        if (alertBox) alertBox.hidden = true;
        return false;
    }
    if (info.state === 'REF_OTC') {
        if (alertBox) {
            alertBox.hidden = false;
            alertBox.className = 'market-alert market-preopen';
            if (alertTitle) alertTitle.textContent = info.alertTitle;
            if (alertSub) alertSub.innerHTML = info.alertHtml;
        }
        return false;
    }

    if (alertBox) {
        alertBox.hidden = false;
        alertBox.className = info.isPreOpen ? 'market-alert market-preopen' : 'market-alert market-closed';
        if (alertTitle) alertTitle.textContent = info.alertTitle;
        if (alertSub) alertSub.innerHTML = info.alertHtml;
    }
    return true;
}

// --- AUDIO AUTOMÁTICO ---

function playSignalAlert(signal) {
    try {
        unlockAudio();
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = audioCtx || new AC();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = signal === 'ESPERAR' ? 'triangle' : 'sine';
        const freq = signal === 'COMPRA' ? 880 : (signal === 'VENTA' ? 520 : 660);
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.26);
    } catch (e) {}
}

function unlockAudio() {
    try {
        if (!audioCtx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            audioCtx = new AC();
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 128;
            analyser.connect(audioCtx.destination);
        }
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    } catch (e) {}
}
document.addEventListener('pointerdown', unlockAudio, { passive: true });
document.addEventListener('keydown', unlockAudio, { passive: true });

function playSignalSound(type) {
    unlockAudio();
    specEnergy = 1.0;
    try {
        if (!audioCtx || !analyser) return;
        const seq = type === 'COMPRA'
            ? [523.25, 659.25, 783.99]
            : type === 'VENTA'
                ? [440, 349.23, 293.66]
                : [392];
        const wave = type === 'VENTA' ? 'sawtooth' : 'triangle';
        let t = audioCtx.currentTime;
        seq.forEach(freq => {
            const osc = audioCtx.createOscillator();
            const g = audioCtx.createGain();
            osc.type = wave;
            osc.frequency.setValueAtTime(freq, t);
            g.gain.setValueAtTime(0.001, t);
            g.gain.exponentialRampToValueAtTime(0.32, t + 0.02);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
            osc.connect(g);
            g.connect(analyser);
            osc.start(t);
            osc.stop(t + 0.18);
            t += 0.13;
        });
    } catch (e) {}

    if (navigator.vibrate) {
        if (type === 'COMPRA') navigator.vibrate([100, 50, 100]);
        else if (type === 'VENTA') navigator.vibrate([220]);
    }
}

// --- ESPECTRO ---
function startSpectrum() {
    const canvas = document.getElementById('spectrum');
    const ctx = canvas.getContext('2d');
    const bars = 32;
    const bins = new Uint8Array(64);

    function frame() {
        const dpr = window.devicePixelRatio || 1;
        const w = Math.max(240, Math.floor(canvas.getBoundingClientRect().width || 480));
        const h = 40;
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
            canvas.width = w * dpr;
            canvas.height = h * dpr;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        let hasLive = false;
        if (analyser) {
            analyser.getByteFrequencyData(bins);
            let sum = 0;
            for (let i = 0; i < bars; i++) sum += bins[i] || 0;
            hasLive = sum > 25;
        }

        specPhase += 0.08 + specEnergy * 0.12;
        specEnergy = Math.max(0.24, specEnergy * 0.96);

        const gap = 3;
        const bw = (w - gap * (bars + 1)) / bars;
        for (let i = 0; i < bars; i++) {
            const n = hasLive
                ? (bins[i] || 0) / 255
                : (0.14 + 0.72 * (Math.sin(specPhase + i * 0.35) * 0.5 + 0.5) * (Math.cos(specPhase * 0.65 - i * 0.25) * 0.5 + 0.5)) * specEnergy;
            const bh = Math.max(4, n * (h - 8));
            ctx.fillStyle = specColor;
            ctx.globalAlpha = 0.35 + n * 0.65;
            ctx.fillRect(gap + i * (bw + gap), h - bh - 4, bw, bh);
        }
        ctx.globalAlpha = 1;
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
}

// --- RELOJ DE VELA ---
function tfSeconds(tf) {
    return ({
        '1min': 60, '5min': 300, '15min': 900, '30min': 1800,
        '45min': 2700, '1h': 3600, '2h': 7200, '4h': 14400,
        '8h': 28800, '1day': 86400, '1week': 604800, '1month': 2592000
    })[tf] || 300;
}

function startClock() {
    if (clockTimer) clearInterval(clockTimer);
    const update = () => {
        const tf = document.getElementById('tfSelect').value;
        const sec = tfSeconds(tf);
        const rem = sec - (Math.floor(Date.now() / 1000) % sec);
        const mm = String(Math.floor(rem / 60)).padStart(2, '0');
        const ss = String(rem % 60).padStart(2, '0');
        document.getElementById('candleTimer').textContent = `${mm}:${ss}`;
        refreshPreSignalTimerStyle();
        if (typeof checkMarketStatus === 'function') checkMarketStatus();
    };
    update();
    clockTimer = setInterval(update, 1000);
}

// --- CONEXIÓN ---
function setConnection(state, text) {
    const ring = document.getElementById('statusRing');
    const sub = document.getElementById('connStatusText');
    const banner = document.getElementById('connBanner');
    ring.className = 'pulse-ring';
    banner.className = 'conn-banner';

    if (state === 'ok') { ring.classList.add('ok'); banner.classList.add('ok'); sub.textContent = 'Conectado a Twelve Data'; }
    else if (state === 'work') { ring.classList.add('work'); sub.textContent = 'Consultando mercado...'; }
    else if (state === 'err') { ring.classList.add('err'); banner.classList.add('err'); sub.textContent = 'Sin conexión con Twelve Data'; }
    else { sub.textContent = 'Sin conectar a Twelve Data'; }
    banner.innerHTML = text;
}

async function fetchWithTimeout(url, ms = 12000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
        const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
        return await res.json();
    } finally { clearTimeout(t); }
}

// --- INDICADORES PROFESIONALES ---
function ema(values, period) {
    const k = 2 / (period + 1);
    const out = [values[0]];
    for (let i = 1; i < values.length; i++) out.push(values[i] * k + out[i - 1] * (1 - k));
    return out;
}

function rsi(closes, period = 14) {
    if (closes.length <= period) return 50;
    let g = 0, l = 0;
    for (let i = 1; i <= period; i++) {
        const d = closes[i] - closes[i - 1];
        if (d >= 0) g += d; else l -= d;
    }
    let avgG = g / period, avgL = l / period;
    for (let i = period + 1; i < closes.length; i++) {
        const d = closes[i] - closes[i - 1];
        avgG = (avgG * (period - 1) + (d > 0 ? d : 0)) / period;
        avgL = (avgL * (period - 1) + (d < 0 ? -d : 0)) / period;
    }
    return avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
}

function macd(closes) {
    const e12 = ema(closes, 12);
    const e26 = ema(closes, 26);
    const line = e12.map((v, i) => v - e26[i]);
    const sig = ema(line, 9);
    const i = closes.length - 1;
    return { hist: line[i] - sig[i], prev: line[i - 1] - sig[i - 1] };
}

function bollinger(closes, period = 20) {
    const s = closes.slice(-period);
    const mean = s.reduce((a, b) => a + b, 0) / s.length;
    const sd = Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / s.length);
    return { upper: mean + 2 * sd, mid: mean, lower: mean - 2 * sd };
}

function stochastic(candles, period = 14) {
    const slice = candles.slice(-period);
    const high = Math.max(...slice.map(c => c.high));
    const low = Math.min(...slice.map(c => c.low));
    const close = slice[slice.length - 1].close;
    return ((close - low) / (high - low || 1e-9)) * 100;
}

function adx(candles, period = 14) {
    if (candles.length < period + 2) return { value: 20, plusDI: 0, minusDI: 0 };
    let plusDM = 0, minusDM = 0, trSum = 0;
    for (let i = candles.length - period; i < candles.length; i++) {
        const cur = candles[i], prev = candles[i - 1];
        const upMove = cur.high - prev.high;
        const downMove = prev.low - cur.low;
        if (upMove > downMove && upMove > 0) plusDM += upMove;
        if (downMove > upMove && downMove > 0) minusDM += downMove;
        trSum += Math.max(cur.high - cur.low, Math.abs(cur.high - prev.close), Math.abs(cur.low - prev.close));
    }
    const plusDI = (plusDM / (trSum || 1e-9)) * 100;
    const minusDI = (minusDM / (trSum || 1e-9)) * 100;
    const dx = (Math.abs(plusDI - minusDI) / (plusDI + minusDI || 1e-9)) * 100;
    return { value: dx, plusDI, minusDI };
}


// --- PRE-SEÑAL INFORMATIVA EN CURSO (NO AFECTA ESTADÍSTICAS) ---
let lastPrePreview = null;


// --- v7.0: MOTOR HISTÓRICO INDEPENDIENTE (T+1) + AUTO-ACTUALIZACIÓN ---
let latestCandlesCache = [];
let histAutoInterval = null;
let spectrumState = { signal: 'ESPERAR', confidence: 0, phase: 0 };

function evaluateHistoricalBias(candles) {
    if (!Array.isArray(candles) || candles.length < 35) {
        return { greenPct: 50, redPct: 50, samples: 0 };
    }
    const last = candles[candles.length - 1];
    const lastGreen = last.close >= last.open;
    const bodyRatio = (Math.abs(last.close - last.open)) / Math.max(1e-9, last.high - last.low);
    const highBody = bodyRatio >= 0.55;

    let greenNext = 0;
    let redNext = 0;

    for (let i = 1; i < candles.length - 1; i++) {
        const c = candles[i];
        const next = candles[i + 1];
        const cGreen = c.close >= c.open;
        const cRatio = (Math.abs(c.close - c.open)) / Math.max(1e-9, c.high - c.low);
        if (cGreen === lastGreen && (highBody ? cRatio >= 0.5 : cRatio < 0.5)) {
            if (next.close >= next.open) greenNext++;
            else redNext++;
        }
    }

    if ((greenNext + redNext) < 3) {
        for (let i = 0; i < candles.length - 1; i++) {
            if ((candles[i].close >= candles[i].open) === lastGreen) {
                if (candles[i + 1].close >= candles[i + 1].open) greenNext++;
                else redNext++;
            }
        }
    }

    const denom = Math.max(1, greenNext + redNext);
    const greenPct = Math.round((greenNext / denom) * 100);
    return { greenPct, redPct: 100 - greenPct, samples: greenNext + redNext };
}

function renderHistoricalPill(candles) {
    const bar = document.getElementById('preSignalBar');
    const txt = document.getElementById('preSignalText');
    if (!bar || !txt) return;

    const h = evaluateHistoricalBias(candles);
    bar.className = 'pre-signal-bar';
    const tf = document.getElementById('tfSelect')?.value || '5min';
    const sec = tfSeconds(tf);
    const rem = sec - (Math.floor(Date.now() / 1000) % sec);
    if (rem <= 15) bar.classList.add('pre-urgent');

    if (h.greenPct >= 56) {
        bar.classList.add('pre-buy');
        txt.textContent = `Histórico T+1: 🟢 ${h.greenPct}% Verde / ${h.redPct}% Roja (n=${h.samples})`;
    } else if (h.redPct >= 56) {
        bar.classList.add('pre-sell');
        txt.textContent = `Histórico T+1: 🔴 ${h.redPct}% Roja / ${h.greenPct}% Verde (n=${h.samples})`;
    } else {
        txt.textContent = `Histórico T+1: ⚪ ${h.greenPct}% / ${h.redPct}% Equilibrado`;
    }
}

async function autoRefreshHistoricalPill() {
    if (isAnalyzing) return;
    const key = typeof loadKey === 'function' ? loadKey() : '';
    if (!key) return;
    const pair = document.getElementById('pairSelect')?.value;
    const tf = document.getElementById('tfSelect')?.value;
    if (!pair || !tf) return;
    try {
        const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(pair)}&interval=${encodeURIComponent(tf)}&outputsize=90&apikey=${encodeURIComponent(key)}&_ts=${Date.now()}`;
        const data = await fetchWithTimeout(url, 9000);
        if (Array.isArray(data.values) && data.values.length >= 35) {
            const candles = [...data.values].reverse().map(v => ({
                time: v.datetime,
                open: parseFloat(v.open),
                high: parseFloat(v.high),
                low: parseFloat(v.low),
                close: parseFloat(v.close)
            }));
            latestCandlesCache = candles;
            renderHistoricalPill(candles);
            const tagEl = document.querySelector('.pre-auto-tag');
            if (tagEl) {
                const hhmmss = new Date().toLocaleTimeString('es-CL', { hour12: false });
                tagEl.title = `Última lectura: ${hhmmss}`;
            }
        }
    } catch (e) {}
}

let lastHistFetchAt = 0;

function startHistoricalAutoLoop() {
    if (histAutoInterval) {
        clearTimeout(histAutoInterval);
        clearInterval(histAutoInterval);
        histAutoInterval = null;
    }
    const scheduleNext15s = () => {
        const nowSec = Math.floor(Date.now() / 1000);
        const rem = 15 - (nowSec % 15);
        histAutoInterval = setTimeout(async () => {
            const now = Date.now();
            if (now - lastHistFetchAt >= 12000) {
                lastHistFetchAt = now;
                await autoRefreshHistoricalPill();
            } else if (latestCandlesCache.length >= 35) {
                renderHistoricalPill(latestCandlesCache);
            }
            scheduleNext15s();
        }, rem * 1000);
    };
    scheduleNext15s();
}

function syncSpectrumWithBoard(signal, confidence) {
    spectrumState.signal = signal || 'ESPERAR';
    spectrumState.confidence = Number(confidence) || 0;
    const badge = document.getElementById('spectrumBadge');
    const modeLbl = document.getElementById('spectrumModeLabel');
    if (badge) {
        badge.className = 'spectrum-badge';
        if (spectrumState.signal === 'COMPRA') {
            badge.classList.add('buy');
            badge.textContent = `COMPRA • ${spectrumState.confidence}%`;
        } else if (spectrumState.signal === 'VENTA') {
            badge.classList.add('sell');
            badge.textContent = `VENTA • ${spectrumState.confidence}%`;
        } else {
            badge.textContent = `ESPERAR • ${spectrumState.confidence}%`;
        }
    }
    if (modeLbl) {
        modeLbl.textContent = `Pronóstico activo: ${spectrumState.signal} (pulso continuo)`;
    }
}

function updatePressureMeter(signal, confidence, jitter = 0) {
    const buyBar = document.getElementById('pressureBuyBar');
    const sellBar = document.getElementById('pressureSellBar');
    const marker = document.getElementById('pressureMarker');
    const label = document.getElementById('pressureLabel');
    if (!buyBar || !sellBar || !marker || !label) return;

    const conf = Math.max(0, Math.min(100, Number(confidence) || 0));
    let buyPct = 50;
    if (signal === 'COMPRA') {
        buyPct = Math.min(92, Math.round(50 + conf * 0.42 + jitter));
    } else if (signal === 'VENTA') {
        buyPct = Math.max(8, Math.round(50 - conf * 0.42 + jitter));
    } else {
        buyPct = Math.max(38, Math.min(62, Math.round(50 + jitter * 0.5)));
    }
    const sellPct = 100 - buyPct;

    buyBar.style.width = `${buyPct}%`;
    sellBar.style.width = `${sellPct}%`;
    marker.style.left = `${buyPct}%`;

    const tag = buyPct >= 56 ? 'Presión compradora' : (sellPct >= 56 ? 'Presión vendedora' : 'Equilibrio');
    label.textContent = `${buyPct}% / ${sellPct}% • ${tag}`;
}

function startSpectrumVisualizer() {
    if (window.__fxSpectrumStarted) return;
    window.__fxSpectrumStarted = true;
    const canvas = document.getElementById('spectrumCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const draw = () => {
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        const sig = spectrumState.signal;
        const conf = Math.max(0.15, Math.min(1, (spectrumState.confidence || 25) / 100));
        const isBuy = sig === 'COMPRA';
        const isSell = sig === 'VENTA';

        const baseColor = isBuy ? '#10b981' : (isSell ? '#ef4444' : '#f59e0b');
        spectrumState.phase += isBuy || isSell ? 0.09 : 0.035;

        const bars = 36;
        const gap = 4;
        const barW = Math.max(3, (w - gap * (bars + 1)) / bars);

        for (let i = 0; i < bars; i++) {
            const norm = i / bars;
            const wave = Math.abs(Math.sin(spectrumState.phase + i * 0.34));
            const env = Math.sin(norm * Math.PI);
            const amp = (0.2 + 0.8 * wave) * (0.35 + 0.65 * conf) * (0.4 + 0.6 * env);
            const bh = Math.max(8, amp * (h - 24));
            const x = gap + i * (barW + gap);
            const y = (h - bh) / 2;

            ctx.fillStyle = baseColor;
            ctx.globalAlpha = 0.25 + 0.65 * amp;
            ctx.beginPath();
            ctx.roundRect(x, y, barW, bh, 4);
            ctx.fill();
        }

        ctx.globalAlpha = 0.95;
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 6) {
            const t = (x / w) * Math.PI * 4;
            const dir = isBuy ? -1 : (isSell ? 1 : 0.25);
            const y = h / 2 + Math.sin(t + spectrumState.phase * 1.4) * (12 + 24 * conf) + (dir * 8 * Math.cos(t * 0.5 - spectrumState.phase));
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;

        requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
}

function updatePreSignalUI(candles) {
    const bar = document.getElementById('preSignalBar');
    const txt = document.getElementById('preSignalText');
    if (!bar || !txt || !Array.isArray(candles) || candles.length < 30) return;

    const preview = evaluateCandles(candles);
    lastPrePreview = preview;
    const tf = document.getElementById('tfSelect').value;
    const sec = tfSeconds(tf);
    const rem = sec - (Math.floor(Date.now() / 1000) % sec);

    bar.className = 'pre-signal-bar';
    if (rem <= 15) bar.classList.add('pre-urgent');

    if (preview.signal === 'COMPRA') {
        bar.classList.add('pre-buy');
        txt.textContent = `Próxima vela: 🟢 VERDE / Alcista (${preview.confidence}%)`;
    } else if (preview.signal === 'VENTA') {
        bar.classList.add('pre-sell');
        txt.textContent = `Próxima vela: 🔴 ROJA / Bajista (${preview.confidence}%)`;
    } else {
        txt.textContent = `Próxima vela: ⚪ Indecisión / Doji (${preview.confidence}%)`;
    }
}

function refreshPreSignalTimerStyle() {
    const bar = document.getElementById('preSignalBar');
    if (!bar || !lastPrePreview) return;
    const tf = document.getElementById('tfSelect').value;
    const sec = tfSeconds(tf);
    const rem = sec - (Math.floor(Date.now() / 1000) % sec);
    if (rem <= 15) bar.classList.add('pre-urgent');
    else bar.classList.remove('pre-urgent');
}



function evaluateCandles(candles) {
    const closes = candles.map(c => c.close);
    const last = candles[candles.length - 1];
    const prev = candles[candles.length - 2];

    const e9 = ema(closes, 9);
    const e21 = ema(closes, 21);
    const e50 = ema(closes, 50);

    const ema9 = e9.at(-1), ema21 = e21.at(-1), ema50 = e50.at(-1);
    const r = rsi(closes, 14);
    const m = macd(closes);
    const bb = bollinger(closes, 20);
    const stochK = stochastic(candles, 14);
    const adxData = adx(candles, 14);

    let score = 0;
    const reasons = [];

    const bullTrend = ema9 > ema21 && ema21 > ema50;
    const bearTrend = ema9 < ema21 && ema21 < ema50;
    const strongTrend = adxData.value >= 25;

    if (bullTrend) {
        score += strongTrend ? 32 : 20;
        reasons.push(`Tendencia alcista (EMA 9 > 21 > 50)${strongTrend ? ' con ADX fuerte.' : '.'}`);
    } else if (bearTrend) {
        score -= strongTrend ? 32 : 20;
        reasons.push(`Tendencia bajista (EMA 9 < 21 < 50)${strongTrend ? ' con ADX fuerte.' : '.'}`);
    } else {
        reasons.push('EMAs mixtas / mercado en rango.');
    }

    if (m.hist > 0 && m.hist > m.prev) { score += 18; reasons.push('MACD alcista acelerando.'); }
    else if (m.hist < 0 && m.hist < m.prev) { score -= 18; reasons.push('MACD bajista acelerando.'); }

    if (r <= 30 && stochK <= 25) { score += 26; reasons.push(`Sobreventa: RSI ${r.toFixed(1)} y Estocástico ${stochK.toFixed(0)}.`); }
    else if (r >= 70 && stochK >= 75) { score -= 26; reasons.push(`Sobrecompra: RSI ${r.toFixed(1)} y Estocástico ${stochK.toFixed(0)}.`); }
    else { reasons.push(`RSI ${r.toFixed(1)} | Estocástico ${stochK.toFixed(0)}.`); }

    const bbPct = ((last.close - bb.lower) / (bb.upper - bb.lower || 1e-9)) * 100;
    if (bbPct <= 5) { score += 16; reasons.push('Extremo inferior de Bollinger (rebote probable).'); }
    else if (bbPct >= 95) { score -= 16; reasons.push('Extremo superior de Bollinger (retroceso probable).'); }

    const body = Math.abs(last.close - last.open);
    const range = Math.max(last.high - last.low, 1e-9);
    const lowerWick = Math.min(last.open, last.close) - last.low;
    const upperWick = last.high - Math.max(last.open, last.close);

    if (lowerWick > body * 1.5 && lowerWick / range > 0.4) {
        score += 15; reasons.push('Rechazo comprador en mecha inferior.');
    } else if (upperWick > body * 1.5 && upperWick / range > 0.4) {
        score -= 15; reasons.push('Rechazo vendedor en mecha superior.');
    }

    if (last.close > last.open && prev.close < prev.open && last.close > prev.open) {
        score += 15; reasons.push('Envolvente alcista.');
    } else if (last.close < last.open && prev.close > prev.open && last.close < prev.open) {
        score -= 15; reasons.push('Envolvente bajista.');
    }

    let paSummary = 'Sin estructura clara';
    if (window.FXPriceAction && typeof window.FXPriceAction.detectPriceActionPatterns === 'function') {
        const pa = window.FXPriceAction.detectPriceActionPatterns(candles);
        paSummary = pa.summary || paSummary;
        if (pa.score !== 0) {
            score += pa.score;
            reasons.push(`Acción del precio: ${paSummary} (${pa.score > 0 ? '+' : ''}${pa.score}).`);
        } else {
            reasons.push('Acción del precio: sin patrón claro.');
        }
    }

    const precCfg = getPrecisionConfig();
    const currentPair = document.getElementById('pairSelect')?.value || 'EUR/USD';
    const thr = precCfg.threshold + getAssetThresholdOffset(currentPair);
    let signal = 'ESPERAR';
    if (score >= thr) signal = 'COMPRA';
    else if (score <= -thr) signal = 'VENTA';

    const rawConf = Math.min(100, Math.abs(score));
    const paBoost = Math.min(24, (window.FXPriceAction ? Math.abs(score) : 0));
    const displayConf = signal === 'ESPERAR'
        ? Math.min(48, Math.max(12, Math.round(rawConf * 0.75 + paBoost * 0.35)))
        : Math.max(rawConf, 60);

    return {
        signal,
        confidence: Math.min(100, displayConf),
        paSummary,
        reasons,
        e9, e21,
        stats: {
            trend: bullTrend ? 'Alcista ▲' : bearTrend ? 'Bajista ▼' : 'Lateral •',
            adx: `${adxData.value.toFixed(1)}${strongTrend ? ' ★' : ''}`,
            rsi: r.toFixed(1),
            stoch: stochK.toFixed(0),
            macd: m.hist.toFixed(5),
            bb: `${bbPct.toFixed(0)}%`,
            price: last.close.toFixed(5),
            time: last.time
        }
    };
}

// --- AUTO-EVALUACIÓN ESTRICTA DE SEÑALES (VELA T CERRADA → VELA T+1 CERRADA) ---
function getCurrentCandleCloseMs(tf) {
    const sec = tfSeconds(tf);
    const nowSec = Math.floor(Date.now() / 1000);
    const rem = sec - (nowSec % sec);
    return (nowSec + rem) * 1000;
}

function evaluatePendingTrades(pair, tf, candles) {
    const trades = loadTrades();
    let changed = false;
    const nowMs = Date.now();

    trades.forEach(t => {
        if (t.status !== 'PENDIENTE') return;
        if (t.pair !== pair || t.tf !== tf) return;

        const idx = candles.findIndex(c => c.time === t.candleTime);
        if (idx === -1 || (idx + 1) >= candles.length) return;

        const nextCandle = candles[idx + 1];
        const hasNewerClosedCandle = (idx + 1) < (candles.length - 1);
        const clockReady = !t.expiresAtMs || nowMs >= (t.expiresAtMs + 500);

        // Evaluar en cuanto cierre T+1: si ya entró una vela posterior en Twelve Data, o si el reloj ya pasó T+1 + 500ms
        if (!hasNewerClosedCandle && !clockReady) return;
        if (t.expiresAtMs && nowMs < (t.expiresAtMs - 1500) && !hasNewerClosedCandle) return;

        const refClose = t.refClosePrice ?? t.entryPrice;
        const nextClose = nextCandle.close;
        if (nextClose === refClose) {
            t.exitPrice = nextClose;
            t.evalTime = nextCandle.time;
            t.status = 'DOJI';
        } else {
            const isWin = t.signal === 'COMPRA' ? nextClose > refClose : nextClose < refClose;
            t.exitPrice = nextClose;
            t.evalTime = nextCandle.time;
            t.status = isWin ? 'ACIERTO' : 'FALLO';
        }
        changed = true;
    });

    if (changed) saveTrades(trades);
    return changed;
}

function recordSignal(pair, tf, signal, refClosePrice, candleTime, confidence, isClosed) {
    if (signal !== 'COMPRA' && signal !== 'VENTA') return;
    const trades = loadTrades();
    // Bloqueo estricto: 1 sola señal pendiente por par y temporalidad en cada ciclo
    if (trades.some(t => t.pair === pair && t.tf === tf && (t.status === 'PENDIENTE' || t.candleTime === candleTime))) return;

    const secMs = tfSeconds(tf) * 1000;
    // La vela T termina al cierre del intervalo actual; la vela T+1 termina un intervalo después
    const currentCloseMs = getCurrentCandleCloseMs(tf);
    const expiresAtMs = currentCloseMs + secMs;

    trades.unshift({
        id: Date.now(),
        pair,
        tf,
        signal,
        refClosePrice: parseFloat(refClosePrice),
        exitPrice: null,
        evalTime: null,
        candleTime,
        expiresAtMs,
        confidence,
        isClosed: !!isClosed,
        status: 'PENDIENTE'
    });
    saveTrades(trades);
}


function markLastOtcResult(outcome) {
    const trades = loadTrades();
    let target = trades.find(t => t.isClosed && t.status === 'PENDIENTE') || trades.find(t => t.isClosed);
    if (!target) {
        const pair = document.getElementById('pairSelect').value;
        const tf = document.getElementById('tfSelect').value;
        const priceTxt = parseFloat(document.getElementById('heroPrice').textContent) || 0;
        target = {
            id: Date.now(),
            pair,
            tf,
            signal: 'OTC',
            refClosePrice: priceTxt,
            exitPrice: priceTxt,
            evalTime: new Date().toISOString().slice(0, 19).replace('T', ' '),
            candleTime: new Date().toISOString().slice(0, 19).replace('T', ' '),
            confidence: 0,
            isClosed: true,
            status: outcome
        };
        trades.unshift(target);
    } else {
        target.status = outcome;
        target.evalTime = new Date().toISOString().slice(0, 19).replace('T', ' ');
    }
    saveTrades(trades);
    renderPerformance();
}

function renderPerformance() {
    const trades = loadTrades();
    const realTrades = trades.filter(t => !t.isClosed);
    const wins = realTrades.filter(t => t.status === 'ACIERTO').length;
    const losses = realTrades.filter(t => t.status === 'FALLO').length;
    const dojis = realTrades.filter(t => t.status === 'DOJI').length;
    const pending = realTrades.filter(t => t.status === 'PENDIENTE').length;
    const otcTrades = trades.filter(t => t.isClosed);
    const otcCount = otcTrades.length;
    const decided = wins + losses;
    const totalEval = wins + losses + dojis;

    const winPct = decided ? (wins / decided) * 100 : 0;
    const lossPct = decided ? (losses / decided) * 100 : 0;
    const dojiPct = totalEval ? (dojis / totalEval) * 100 : 0;

    document.getElementById('pfWins').textContent = wins;
    document.getElementById('pfWinPct').textContent = `${winPct.toFixed(1)}%`;
    document.getElementById('pfLosses').textContent = losses;
    document.getElementById('pfLossPct').textContent = `${lossPct.toFixed(1)}%`;
    const dojiEl = document.getElementById('pfDojis');
    const dojiPctEl = document.getElementById('pfDojiPct');
    if (dojiEl) dojiEl.textContent = dojis;
    if (dojiPctEl) dojiPctEl.textContent = `${dojiPct.toFixed(1)}%`;
    document.getElementById('pfPending').textContent = pending;
    document.getElementById('pfTotal').textContent = `Real: ${realTrades.length} | OTC: ${otcCount}`;
    document.getElementById('winrateBar').style.width = `${winPct}%`;

    const histCount = document.getElementById('histCount');
    const histList = document.getElementById('histList');
    histCount.textContent = `${trades.length} registro${trades.length === 1 ? '' : 's'}`;

    if (trades.length === 0) {
        histList.innerHTML = '<div class="hist-empty">Aún no hay operaciones registradas.</div>';
        return;
    }

    histList.innerHTML = trades.slice(0, 15).map(t => {
        const badgeCls = t.status === 'ACIERTO' ? 'hb-win' : t.status === 'FALLO' ? 'hb-loss' : t.status === 'DOJI' ? 'hb-doji' : 'hb-pend';
        let pendLabel = '⏳ PENDIENTE';
        if (t.status === 'PENDIENTE' && t.expiresAtMs) {
            const remS = Math.ceil((t.expiresAtMs - Date.now()) / 1000);
            pendLabel = remS > 0 ? `⏳ ${remS}s` : '⏳ VALIDANDO';
        }
        const badgeTxt = t.status === 'ACIERTO' ? '✓ ACIERTO' : t.status === 'FALLO' ? '✗ FALLO' : t.status === 'DOJI' ? '= DOJI' : pendLabel;
        const ref = (t.refClosePrice ?? 0).toFixed(5);
        const exitTxt = t.exitPrice !== null ? ` → ${t.exitPrice.toFixed(5)}` : '';
        const tag = t.isClosed ? ' [OTC/CERRADO]' : '';
        return `
            <div class="hist-item">
                <div class="hist-left">
                    <span class="hist-pair">${t.signal} • ${t.pair} (${t.tf})${tag}</span>
                    <span class="hist-meta">Vela T ${t.candleTime} | Ref ${ref}${exitTxt}</span>
                </div>
                <span class="hist-badge ${badgeCls}">${badgeTxt}</span>
            </div>
        `;
    }).join('');
}

// --- EVALUACIÓN AUTOMÁTICA EN SEGUNDO PLANO (SIN RECARGAR PÁGINA) ---
async function backgroundEvaluatePending() {
    const key = loadKey();
    if (!key) return;
    const trades = loadTrades();
    const pendingItems = trades.filter(t => t.status === 'PENDIENTE').slice(0, 3);
    if (pendingItems.length === 0) return;

    const uniquePairs = [...new Map(pendingItems.map(p => [`${p.pair}|${p.tf}`, p])).values()];
    let anyUpdated = false;

    for (const item of uniquePairs) {
        try {
            const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(item.pair)}&interval=${encodeURIComponent(item.tf)}&outputsize=20&apikey=${encodeURIComponent(key)}&_ts=${Date.now()}`;
            const data = await fetchWithTimeout(url, 9000);
            if (Array.isArray(data.values) && data.values.length >= 2) {
                const candles = [...data.values].reverse().map(v => ({
                    time: v.datetime,
                    open: parseFloat(v.open),
                    high: parseFloat(v.high),
                    low: parseFloat(v.low),
                    close: parseFloat(v.close)
                }));
                if (evaluatePendingTrades(item.pair, item.tf, candles)) {
                    anyUpdated = true;
                }
            }
        } catch (e) {}
    }

    if (anyUpdated) renderPerformance();
}

// --- GRÁFICO ---
let liveCandleAnim = { active: false, phase: 0, lastClose: 0, lastOpen: 0, lastHigh: 0, lastLow: 0, e9: [], e21: [], candles: [] };

function startLiveCandleTicker() {
    if (window.__fxLiveTickerStarted) return;
    window.__fxLiveTickerStarted = true;
    const stepAnim = () => {
        if (liveCandleAnim.candles.length >= 2) {
            liveCandleAnim.phase += 0.06;
            const copy = liveCandleAnim.candles.map(c => ({ ...c }));
            const last = copy[copy.length - 1];
            const isClosedMarket = isAssetClosedNow(document.getElementById('pairSelect').value);
            const amp = isClosedMarket ? 0.00004 : 0.00012;
            const delta = Math.sin(liveCandleAnim.phase) * last.close * amp;
            last.close = last.close + delta;
            last.high = Math.max(last.high, last.close);
            last.low = Math.min(last.low, last.close);
            renderCandleCanvas(copy, liveCandleAnim.e9, liveCandleAnim.e21);
        }
        requestAnimationFrame(stepAnim);
    };
    requestAnimationFrame(stepAnim);
}

function drawCandles(candles, e9, e21) {
    liveCandleAnim.candles = candles;
    liveCandleAnim.e9 = e9;
    liveCandleAnim.e21 = e21;
    startLiveCandleTicker();
    renderCandleCanvas(candles, e9, e21);
}

function renderCandleCanvas(candles, e9, e21) {
    const canvas = document.getElementById('candleCanvas');
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(260, Math.floor(canvas.getBoundingClientRect().width || 480));
    const h = 210;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const view = candles.slice(-28);
    const l9 = e9.slice(-28);
    const l21 = e21.slice(-28);

    const maxP = Math.max(...view.map(c => c.high), ...l9, ...l21);
    const minP = Math.min(...view.map(c => c.low), ...l9, ...l21);
    const pad = (maxP - minP) * 0.1 || 0.0001;
    const top = maxP + pad, bot = minP - pad;
    const y = p => h - ((p - bot) / (top - bot)) * (h - 24) - 12;

    ctx.strokeStyle = 'rgba(148,163,184,0.12)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
        const gy = (h / 4) * i;
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
    }

    const step = (w - 18) / view.length;
    const bw = Math.max(4, step * 0.56);

    view.forEach((c, i) => {
        const x = 9 + i * step + step / 2;
        const bull = c.close >= c.open;
        const color = bull ? '#10b981' : '#ef4444';
        ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(x, y(c.high)); ctx.lineTo(x, y(c.low)); ctx.stroke();
        const yO = y(c.open), yC = y(c.close);
        ctx.fillRect(x - bw / 2, Math.min(yO, yC), bw, Math.max(2, Math.abs(yC - yO)));
        if (i === view.length - 1) {
            ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.5;
            ctx.strokeRect(x - bw / 2 - 2, Math.min(yO, yC) - 2, bw + 4, Math.max(2, Math.abs(yC - yO)) + 4);
        }
    });

    const drawLine = (arr, col) => {
        ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.beginPath();
        arr.forEach((v, i) => {
            const x = 9 + i * step + step / 2;
            if (i === 0) ctx.moveTo(x, y(v)); else ctx.lineTo(x, y(v));
        });
        ctx.stroke();
    };
    drawLine(l9, '#38bdf8');
    drawLine(l21, '#f59e0b');
    document.getElementById('chartEmpty').classList.add('hide');
}

// --- ANALIZAR ---
let isAnalyzing = false;
let armTimeout = null;
let lastAutoRunTs = 0;

function analyzeWhenCandleCloses() {
    if (autoActive) return; // Bloqueado mientras Auto está en ON
    const tf = document.getElementById('tfSelect').value;
    const sec = tfSeconds(tf);
    const rem = sec - (Math.floor(Date.now() / 1000) % sec);
    if (armTimeout) { clearTimeout(armTimeout); armTimeout = null; }
    const bt = document.getElementById('btnAnalyzeText');
    const btn = document.getElementById('btnAnalyze');
    if (btn) btn.disabled = true;
    if (rem <= FIXED_PRE_TRIGGER_SEC + 0.4) {
        if (bt) bt.textContent = 'Disparando (-1s)...';
        analyzeNow({ isPreTrigger: true, latencyOffset: FIXED_PRE_TRIGGER_SEC });
        schedulePostCloseConfirmation(tf);
        return;
    }
    const waitSec = Math.max(0.2, rem - FIXED_PRE_TRIGGER_SEC);
    if (bt) bt.textContent = `Esperando -1s (${Math.ceil(waitSec)}s)...`;
    armTimeout = setTimeout(() => {
        armTimeout = null;
        analyzeNow({ isPreTrigger: true, latencyOffset: FIXED_PRE_TRIGGER_SEC });
        schedulePostCloseConfirmation(tf);
    }, waitSec * 1000);
}

async function analyzeNow(keyOverride) {
    const isPostCloseConfirm = !!(keyOverride && typeof keyOverride === 'object' && keyOverride.isPostCloseConfirm);
    if (isAnalyzing) return;
    isAnalyzing = true;
    const key = (typeof keyOverride === 'string' && keyOverride.trim() ? keyOverride : (loadKey() || document.getElementById('apiKeyInput').value || '')).trim();
    const pair = document.getElementById('pairSelect').value;
    const tf = document.getElementById('tfSelect').value;

    document.getElementById('heroPair').textContent = pair;
    document.getElementById('heroTf').textContent = tf;

    const isClosed = checkMarketStatus(pair);

    if (!key) {
        setConnection('err', 'Falta tu API Key de Twelve Data.');
        return;
    }

    const btn = document.getElementById('btnAnalyze');
    const sp = document.getElementById('btnSpinner');
    const bt = document.getElementById('btnAnalyzeText');
    btn.disabled = true; sp.classList.add('show'); bt.textContent = 'Analizando...';
    specEnergy = 0.85; specColor = '#38bdf8';
    setConnection('work', 'Consultando velas en Twelve Data...');

    try {
        const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(pair)}&interval=${encodeURIComponent(tf)}&outputsize=65&apikey=${encodeURIComponent(key)}&_ts=${Date.now()}`;
        const data = await fetchWithTimeout(url, 12000);

        if (data.status === 'error' || !Array.isArray(data.values) || data.values.length < 30) {
            throw new Error(data.message || 'Twelve Data no devolvió velas válidas.');
        }

        saveKey(key);
        const candles = [...data.values].reverse().map(v => ({
            time: v.datetime,
            open: parseFloat(v.open),
            high: parseFloat(v.high),
            low: parseFloat(v.low),
            close: parseFloat(v.close)
        }));

        evaluatePendingTrades(pair, tf, candles);
        const res = evaluateCandles(candles);
        latestCandlesCache = candles;
        renderHistoricalPill(candles);
        syncSpectrumWithBoard(res.signal, res.confidence);

        // Referencia = vela T analizada (la que está por cerrar); se evaluará solo cuando cierre T+1
        const targetCandle = candles[candles.length - 1];
        recordSignal(pair, tf, res.signal, targetCandle.close, targetCandle.time, res.confidence, isClosed);
        renderPerformance();

        const hero = document.getElementById('signalHero');
        hero.className = 'signal-hero';

        if (res.signal === 'COMPRA') {
            hero.classList.add('state-buy');
            specColor = '#10b981';
            document.getElementById('heroAction').textContent = 'COMPRAR';
            const schedInfo = getMarketScheduleInfo(pair);
            document.getElementById('heroDetail').textContent = schedInfo.isPreOpen
                ? `Ref T ${res.stats.price} • ⏳ Abre en ${formatDurationMinutes(schedInfo.minutesToOpen)} (evitar OTC)`
                : (isClosed
                    ? `Ref cierre T ${res.stats.price} (Mercado cerrado • solo OTC)`
                    : `Ref cierre T ${res.stats.price} • Evaluará cierre T+1`);
        } else if (res.signal === 'VENTA') {
            hero.classList.add('state-sell');
            specColor = '#ef4444';
            document.getElementById('heroAction').textContent = 'VENDER';
            const schedInfo = getMarketScheduleInfo(pair);
            document.getElementById('heroDetail').textContent = schedInfo.isPreOpen
                ? `Ref T ${res.stats.price} • ⏳ Abre en ${formatDurationMinutes(schedInfo.minutesToOpen)} (evitar OTC)`
                : (isClosed
                    ? `Ref cierre T ${res.stats.price} (Mercado cerrado • solo OTC)`
                    : `Ref cierre T ${res.stats.price} • Evaluará cierre T+1`);
        } else {
            hero.classList.add('state-wait');
            specColor = '#f59e0b';
            document.getElementById('heroAction').textContent = 'ESPERAR';
            const schedInfoWait = getMarketScheduleInfo(pair);
            document.getElementById('heroDetail').textContent = schedInfoWait.isPreOpen
                ? `⏳ Abre en ${formatDurationMinutes(schedInfoWait.minutesToOpen)} • ${res.paSummary}`
                : (isClosed
                    ? `Mercado real cerrado • ${res.paSummary}`
                    : `Sin confluencia • ${res.paSummary}`);
        }

        if (!isPostCloseConfirm) {
            playSignalAlert(res.signal);
            playSignalSound(res.signal);
        }

        document.getElementById('heroPrice').textContent = res.stats.price;
        document.getElementById('heroScore').textContent = `${res.confidence}%`;
        document.getElementById('heroBar').style.width = `${res.confidence}%`;

        document.getElementById('stTrend').textContent = res.stats.trend;
        document.getElementById('stAdx').textContent = res.stats.adx;
        document.getElementById('stRsi').textContent = res.stats.rsi;
        document.getElementById('stStoch').textContent = res.stats.stoch;
        document.getElementById('stMacd').textContent = res.stats.macd;
        document.getElementById('stBb').textContent = res.stats.bb;

        document.getElementById('reasonList').innerHTML = res.reasons.map(r => `<li>${r}</li>`).join('');
        drawCandles(candles, res.e9, res.e21);

        const nowStr = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        document.getElementById('lastUpdate').textContent = `Actualizado ${nowStr}`;
        setConnection('ok', `✅ Conectado a Twelve Data • Vela T: ${res.stats.time}`);
    } catch (err) {
        specColor = '#ef4444';
        const msg = err.name === 'AbortError'
            ? 'Tiempo de espera agotado (revisa tu internet).'
            : err.message;
        setConnection('err', `❌ No se pudo conectar: ${msg}`);
        document.getElementById('heroDetail').textContent = `Error: ${msg}`;
        document.getElementById('chartEmpty').classList.remove('hide');
        document.getElementById('chartEmpty').textContent = `Error: ${msg}`;
        } finally {
        isAnalyzing = false;
        sp.classList.remove('show');
        if (autoActive) {
            btn.disabled = true;
            bt.textContent = 'Bloqueado (Auto ON)';
        } else {
            btn.disabled = false;
            bt.textContent = 'Analizar vela actual';
        }
    }
}

// --- EVENTOS ---
window.addEventListener('DOMContentLoaded', () => {
    startSpectrum();
    renderPerformance();
    checkMarketStatus();

    const savedPair = (() => { try { return localStorage.getItem(PREF_PAIR); } catch (e) { return null; } })();
    const savedTf = (() => { try { return localStorage.getItem(PREF_TF); } catch (e) { return null; } })();
    const savedPrec = (() => { try { return localStorage.getItem(PREF_PREC); } catch (e) { return null; } })();
    if (savedPair) document.getElementById('pairSelect').value = savedPair;
    const validTfs = ['1min', '5min', '15min', '30min', '45min', '1h', '2h', '4h', '8h', '1day', '1week', '1month'];
    if (savedTf && validTfs.includes(savedTf)) {
        document.getElementById('tfSelect').value = savedTf;
    } else {
        document.getElementById('tfSelect').value = '5min';
    }
    if (savedPrec && document.getElementById('precisionSelect')) {
        document.getElementById('precisionSelect').value = savedPrec;
    }

    document.getElementById('heroPair').textContent = document.getElementById('pairSelect').value;
    document.getElementById('heroTf').textContent = document.getElementById('tfSelect').value;
    startClock();

    const stored = loadKey();
    if (stored) {
        document.getElementById('apiKeyInput').value = stored;
        setConnection('ok', '✅ API Key guardada • Toca "Analizar vela actual" o activa "Auto cierre vela: ON".');
    }

    // Evaluador automático en segundo plano cada 45s para actualizar aciertos/fallos sin recargar
    evalTimer = setInterval(backgroundEvaluatePending, 15000);

    document.getElementById('btnConnect').addEventListener('click', () => {
        const k = document.getElementById('apiKeyInput').value.trim();
        saveKey(k);
        if (!k) {
            setConnection('err', 'Falta tu API Key de Twelve Data.');
            return;
        }
        setConnection('ok', '✅ API Key guardada • Toca "Analizar vela actual" o activa "Auto cierre vela: ON".');
    });

    document.getElementById('btnToggleKey').addEventListener('click', () => {
        const inp = document.getElementById('apiKeyInput');
        inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    document.getElementById('btnAnalyze').addEventListener('click', () => {
        unlockAudio();
        if (armTimeout && !autoActive && !isAnalyzing) {
            clearTimeout(armTimeout);
            armTimeout = null;
            const btn = document.getElementById('btnAnalyze');
            const bt = document.getElementById('btnAnalyzeText');
            if (btn) btn.disabled = false;
            if (bt) bt.textContent = 'Analizar vela actual';
            return;
        }
        analyzeWhenCandleCloses();
    });
    const btnPrePulse = document.getElementById('btnPrePulse');
    if (btnPrePulse) btnPrePulse.addEventListener('click', autoRefreshHistoricalPill);
    const btnCheckUpdate = document.getElementById('btnCheckUpdate');
    if (btnCheckUpdate) btnCheckUpdate.addEventListener('click', () => checkForAppUpdate(true));

    const btnUninstall = document.getElementById('btnUninstallApp');
    const uninstallTip = document.getElementById('uninstallTip');
    if (btnUninstall && uninstallTip) {
        btnUninstall.addEventListener('click', () => {
            uninstallTip.hidden = !uninstallTip.hidden;
        });
    }
    const btnPurge = document.getElementById('btnPurgeCache');
    if (btnPurge) {
        btnPurge.addEventListener('click', async () => {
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



    const precSel = document.getElementById('precisionSelect');
    if (precSel) {
        precSel.addEventListener('change', (e) => {
            try { localStorage.setItem(PREF_PREC, e.target.value); } catch (err) {}
            // Manual estricto: no dispara al cambiar selectores
        });
    }


    document.getElementById('btnResetStats').addEventListener('click', () => {
        saveTrades([]);
        renderPerformance();
    });

    document.getElementById('pairSelect').addEventListener('change', (e) => {
        try { localStorage.setItem(PREF_PAIR, e.target.value); } catch (err) {}
        const hp = document.getElementById('heroPair');
        if (hp) hp.textContent = e.target.value;
        checkMarketStatus(e.target.value);
        // Manual estricto: no dispara al cambiar selectores
    });

    document.getElementById('tfSelect').addEventListener('change', (e) => {
        try { localStorage.setItem(PREF_TF, e.target.value); } catch (err) {}
        startClock();
        // Manual estricto: no dispara al cambiar selectores
    });

    document.getElementById('btnAuto').addEventListener('click', () => {
        const btn = document.getElementById('btnAuto');
        const btnAnalyze = document.getElementById('btnAnalyze');
        const btnAnalyzeText = document.getElementById('btnAnalyzeText');
        if (autoTimer || autoActive) {
            if (autoTimer) {
                clearTimeout(autoTimer);
                clearInterval(autoTimer);
                autoTimer = null;
            }
            if (postCloseConfirmTimer) { clearTimeout(postCloseConfirmTimer); postCloseConfirmTimer = null; }
            autoActive = false; isAnalyzing = false;
            btn.classList.remove('on');
            btn.textContent = 'Auto cierre vela (1m): OFF';
            releaseManualAnalyzeButton('auto-off', false);
        } else {
            if (armTimeout) { clearTimeout(armTimeout); armTimeout = null; }
            autoActive = true;
            autoTimer = scheduleCandleCloseAuto((opts) => {
                if (!autoActive) return;
                if (loadKey()) analyzeNow(opts);
            });
            btn.classList.add('on');
            btn.textContent = 'Auto cierre vela: ON';
            if (btnAnalyze) {
                btnAnalyze.disabled = true;
                if (btnAnalyzeText) btnAnalyzeText.textContent = 'Bloqueado (Auto ON)';
            }
        }
    });


    const btnTestSound = document.getElementById('btnTestSound');
    if (btnTestSound) btnTestSound.addEventListener('click', () => { unlockAudio(); playSignalAlert('COMPRA'); playSignalSound('COMPRA'); });
    const btnPanicReset = document.getElementById('btnPanicReset');
    if (btnPanicReset) {
        btnPanicReset.addEventListener('click', () => {
            releaseManualAnalyzeButton('panic-reset', true);
            const lastUpd = document.getElementById('lastUpdate');
            if (lastUpd) lastUpd.textContent = 'Botón y Auto reseteados';
        });
    }

    document.getElementById('btnInstallApp').addEventListener('click', async () => {
        const tip = document.getElementById('installTip');
        if (deferredInstallPrompt) {
            deferredInstallPrompt.prompt();
            const choice = await deferredInstallPrompt.userChoice;
            if (choice.outcome === 'accepted') deferredInstallPrompt = null;
        } else {
            tip.hidden = false;
        }
    });
});


let manualWatchdogTimer = null;
function releaseManualAnalyzeButton(reason = '', force = false) {
    if (force) {
        if (typeof autoTimer !== 'undefined' && autoTimer) {
            clearTimeout(autoTimer); clearInterval(autoTimer); autoTimer = null;
        }
        if (typeof postCloseConfirmTimer !== 'undefined' && postCloseConfirmTimer) {
            clearTimeout(postCloseConfirmTimer); postCloseConfirmTimer = null;
        }
        autoActive = false; isAnalyzing = false;
        const autoBtn = document.getElementById('btnAuto');
        if (autoBtn) { autoBtn.classList.remove('on'); autoBtn.textContent = 'Auto cierre vela (1m): OFF'; }
    }
    if (typeof armTimeout !== 'undefined' && armTimeout) { clearTimeout(armTimeout); armTimeout = null; }
    if (manualWatchdogTimer) { clearTimeout(manualWatchdogTimer); manualWatchdogTimer = null; }
    const btn = document.getElementById('btnAnalyze');
    const bt = document.getElementById('btnAnalyzeText');
    const sp = document.getElementById('btnSpinner');
    if (sp) sp.classList.remove('show');
    const isAuto = force ? false : (typeof autoActive !== 'undefined' && autoActive);
    const busy = force ? false : (typeof isAnalyzing !== 'undefined' && isAnalyzing);
    if (!btn) return;
    if (isAuto) {
        btn.disabled = true;
        if (bt) bt.textContent = 'Bloqueado (Auto ON)';
    } else if (!busy || force) {
        btn.disabled = false;
        btn.removeAttribute('disabled');
        if (bt) bt.textContent = 'Analizar vela actual';
    }
}
function armManualWatchdog(ms = 25000) {
    if (manualWatchdogTimer) clearTimeout(manualWatchdogTimer);
    manualWatchdogTimer = setTimeout(() => {
        if (typeof isAnalyzing !== 'undefined') isAnalyzing = false;
        releaseManualAnalyzeButton('watchdog');
    }, ms);
}


// --- Bot Trading 27 Pro: Stub de Cola Webhook para Puente Local PC ---
const BT27_WEBHOOK_KEY = 'bt27_webhook_url_v1';
function emitSignalWebhook(payload) {
    try {
        const url = localStorage.getItem(BT27_WEBHOOK_KEY);
        if (!url) return;
        fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                app: 'Bot Trading 27 Pro',
                version: APP_VERSION,
                timestamp: new Date().toISOString(),
                ...payload
            })
        }).catch(() => {});
    } catch (e) {}
}
