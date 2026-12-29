const STORAGE_KEY = 'bt27_td_key_v1';
const PREF_PAIR = 'bt27_pair_v1';
const PREF_TF = 'bt27_tf_v1';
const PREF_PREC = 'bt27_prec_v1';
const PREF_RSI_LEN = 'bt27_rsi_period_v1';
const TRADES_KEY = 'bt27_trades_v1';
const LEV_POS_KEY = 'bt27_lev_pos_v1';
const LEV_ALERT_FLAG_KEY = 'bt27_lev_alerted_v1';
const BT27_WEBHOOK_KEY = 'bt27_webhook_url_v1';
const BT27_WEBHOOK_SECRET_KEY = 'bt27_webhook_secret_v1';
const BT27_WEBHOOK_ENABLED_KEY = 'bt27_webhook_enabled_v1';
const BT27_STAKE_KEY = 'bt27_default_stake_v1';
const BT27_TG_TOKEN_KEY = 'bt27_tg_token_v1';
const BT27_TG_CHAT_KEY = 'bt27_tg_chat_v1';
const APP_VERSION = 'v1.1.0';

let audioCtx = null, autoTimer = null, autoActive = false, clockTimer = null, isAnalyzing = false;

function tfSeconds(tf) { return ({ '1min': 60, '5min': 300, '15min': 900, '1h': 3600 })[tf] || 300; }
function saveKey(v) { try { localStorage.setItem(STORAGE_KEY, (v || '').trim()); } catch (e) {} }
function loadKey() { try { return (localStorage.getItem(STORAGE_KEY) || '').trim(); } catch (e) { return ''; } }
function getRsiPeriod() { try { const v = parseInt(localStorage.getItem(PREF_RSI_LEN) || '14', 10); return (v === 5 || v === 14) ? v : 14; } catch (e) { return 14; } }
function loadTrades() { try { return JSON.parse(localStorage.getItem(TRADES_KEY) || '[]'); } catch (e) { return []; } }
function saveTrades(list) { try { localStorage.setItem(TRADES_KEY, JSON.stringify(list.slice(0, 150))); } catch (e) {} }
function loadLeveragePos() { try { const r = localStorage.getItem(LEV_POS_KEY); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
function saveLeveragePos(pos) { try { if (!pos) localStorage.removeItem(LEV_POS_KEY); else localStorage.setItem(LEV_POS_KEY, JSON.stringify(pos)); } catch (e) {} }
function isWebhookEnabled() { try { return localStorage.getItem(BT27_WEBHOOK_ENABLED_KEY) === '1'; } catch (e) { return false; } }

function calcRsi(closes, period = 14) {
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

function buildLeverageAlertHash(pos, reason = '') {
    if (!pos) return '';
    return [
        String(pos.symbol || '').trim().toUpperCase(),
        String(pos.side || 'LONG').trim().toUpperCase(),
        Number(pos.tpPct || 0).toFixed(2),
        Number(pos.slPct || 0).toFixed(2),
        String(reason || '').trim()
    ].join('|');
}

function hasAlreadyAlertedLeverage(pos, reason) {
    try { return localStorage.getItem(LEV_ALERT_FLAG_KEY) === buildLeverageAlertHash(pos, reason); } catch (e) { return false; }
}

function markLeverageAlerted(pos, reason) {
    try {
        const h = buildLeverageAlertHash(pos, reason);
        if (h) localStorage.setItem(LEV_ALERT_FLAG_KEY, h);
        const info = document.getElementById('levHashInfo');
        if (info) info.textContent = `Hash: ${h}`;
    } catch (e) {}
}

function playLeverageCloseTone() {
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!audioCtx) audioCtx = new AC();
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        const notes = [784, 1046.5, 784, 1174.66];
        let t = audioCtx.currentTime;
        notes.forEach((freq, idx) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(0.001, t);
            gain.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(t);
            osc.stop(t + 0.24);
            t += idx === 1 ? 0.28 : 0.16;
        });
    } catch (e) {}
    if (navigator.vibrate) navigator.vibrate([180, 90, 180, 90, 320]);
}

function sendTelegramLeverageCloseAlert({ symbol, side, leverage, entryPrice, lastPrice, pnlPct, reason }) {
    const token = (localStorage.getItem(BT27_TG_TOKEN_KEY) || '').trim();
    const chatId = (localStorage.getItem(BT27_TG_CHAT_KEY) || '').trim();
    if (!token || !chatId) return;
    const sign = pnlPct >= 0 ? '+' : '';
    const text = [
        '🔔 <b>Trader Bot 27 Pro — Aviso de cierre</b>',
        `Activo: <b>${symbol}</b> (${side} ${leverage}x)`,
        `Entrada: <code>${entryPrice}</code> → Actual: <code>${lastPrice}</code>`,
        `PnL est.: <b>${sign}${Number(pnlPct).toFixed(1)}%</b>`,
        `Motivo: <b>${reason}</b>`,
        'Acción: Entra a cerrar manualmente.'
    ].join('\n');
    fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true })
    }).catch(() => {});
}

function renderBanner(id, msg, type = '') {
    const el = document.getElementById(id);
    if (!el) return;
    el.className = 'conn-banner' + (type ? ` ${type}` : '');
    el.textContent = msg;
}

function checkLeveragedExitAlert(symbol, lastPrice, rsiVal) {
    const pos = loadLeveragePos();
    if (!pos || pos.symbol !== symbol || !pos.entryPrice) return;
    const movePct = ((lastPrice - pos.entryPrice) / pos.entryPrice) * (pos.side === 'SHORT' ? -100 : 100);
    const pnlPct = movePct * (pos.leverage || 1);
    const rsiPeriod = getRsiPeriod();
    const hitTp = pnlPct >= pos.tpPct;
    const hitSl = pnlPct <= -Math.abs(pos.slPct);
    const rsiFlip = (pos.side === 'LONG' && rsiVal >= (rsiPeriod === 5 ? 80 : 70)) || (pos.side === 'SHORT' && rsiVal <= (rsiPeriod === 5 ? 20 : 30));

    if (hitTp || hitSl || rsiFlip) {
        const reason = hitTp ? `TP +${pos.tpPct}%` : (hitSl ? `SL -${Math.abs(pos.slPct)}%` : `Reversión RSI(${rsiPeriod})`);
        renderBanner('levStatusBanner', `🔔 CERRAR ${pos.side} ${symbol} (${pnlPct.toFixed(1)}% est.) • ${reason}`, 'err');
        if (!hasAlreadyAlertedLeverage(pos, reason)) {
            markLeverageAlerted(pos, reason);
            playLeverageCloseTone();
            sendTelegramLeverageCloseAlert({ symbol, side: pos.side, leverage: pos.leverage, entryPrice: pos.entryPrice, lastPrice, pnlPct, reason });
            if ('Notification' in window && Notification.permission === 'granted') {
                try { new Notification(`Trader Bot 27 Pro: CERRAR ${symbol}`, { body: `${pos.side} ${pos.leverage}x • ${reason} (${pnlPct.toFixed(1)}% est.)` }); } catch (e) {}
            }
        }
    } else {
        renderBanner('levStatusBanner', `${pos.side} ${pos.leverage}x • PnL est.: ${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%`, 'ok');
    }
}

function emitSignalWebhook(payload) {
    try {
        if (!isWebhookEnabled()) return;
        const url = (localStorage.getItem(BT27_WEBHOOK_KEY) || '').trim();
        if (!url) return;
        const secret = (localStorage.getItem(BT27_WEBHOOK_SECRET_KEY) || '').trim();
        const defaultStake = Math.max(1, parseFloat(localStorage.getItem(BT27_STAKE_KEY) || '1') || 1);
        const tf = payload.tf || document.getElementById('tfSelect')?.value || '5min';
        const direction = payload.signal === 'COMPRA' ? 'CALL' : (payload.signal === 'VENTA' ? 'PUT' : null);
        if (!direction) return;
        const headers = { 'Content-Type': 'application/json' };
        if (secret) headers['X-BT27-Secret'] = secret;
        fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                app: 'Trader Bot 27 Pro',
                version: APP_VERSION,
                signal_id: payload.signal_id || `${payload.pair}-${payload.candleTime}-${payload.signal}`,
                symbol: payload.pair,
                direction,
                expiration_min: Math.max(1, Math.round(tfSeconds(tf) / 60)),
                stake: payload.stake ?? defaultStake,
                confidence: payload.confidence ?? 0,
                is_closed_market: !!payload.isClosed,
                timestamp: new Date().toISOString()
            })
        })
        .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
        .then(d => renderBanner('webhookStatusBanner', `Enviado (${d.mode || 'OK'}) • ${payload.pair} ${direction}`, 'ok'))
        .catch(err => renderBanner('webhookStatusBanner', `Fallo envío: ${err.message}`, 'err'));
    } catch (e) {}
}

function renderHistory() {
    const trades = loadTrades();
    document.getElementById('histCount').textContent = `${trades.length} registros`;
    const list = document.getElementById('histList');
    if (!trades.length) { list.innerHTML = '<div class="brand-sub">Sin operaciones registradas.</div>'; return; }
    list.innerHTML = trades.slice(0, 12).map(t => `<div class="hist-item"><span>${t.signal} • ${t.pair} (${t.tf})</span><span>${t.candleTime}</span></div>`).join('');
}

async function analyzeNow() {
    if (isAnalyzing) return;
    isAnalyzing = true;
    const key = loadKey() || document.getElementById('apiKeyInput').value.trim();
    const pair = document.getElementById('pairSelect').value;
    const tf = document.getElementById('tfSelect').value;
    document.getElementById('heroPair').textContent = pair;
    document.getElementById('heroTf').textContent = tf;
    if (!key) { renderBanner('connBanner', 'Falta tu API Key de Twelve Data.', 'err'); isAnalyzing = false; return; }
    try {
        const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(pair)}&interval=${encodeURIComponent(tf)}&outputsize=50&apikey=${encodeURIComponent(key)}`;
        const data = await (await fetch(url)).json();
        if (!Array.isArray(data.values) || data.values.length < 15) throw new Error(data.message || 'Sin velas válidas');
        saveKey(key);
        const candles = [...data.values].reverse().map(v => ({ time: v.datetime, open: +v.open, high: +v.high, low: +v.low, close: +v.close }));
        const closes = candles.map(c => c.close);
        const last = candles[candles.length - 1];
        const rsiPeriod = getRsiPeriod();
        const rsiVal = calcRsi(closes, rsiPeriod);
        const os = rsiPeriod === 5 ? 20 : 30;
        const ob = rsiPeriod === 5 ? 80 : 70;
        const pa = window.FXPriceAction ? window.FXPriceAction.detectPriceActionPatterns(candles) : { score: 0, summary: 'N/A' };

        let score = pa.score;
        if (rsiVal <= os) score += 26;
        else if (rsiVal >= ob) score -= 26;

        const signal = score >= 18 ? 'COMPRA' : (score <= -18 ? 'VENTA' : 'ESPERAR');
        const conf = Math.min(95, Math.max(20, Math.abs(score) * 2));
        const hero = document.getElementById('signalHero');
        hero.className = 'signal-hero ' + (signal === 'COMPRA' ? 'state-buy' : (signal === 'VENTA' ? 'state-sell' : 'state-wait'));
        document.getElementById('heroAction').textContent = signal;
        document.getElementById('heroPrice').textContent = last.close.toFixed(5);
        document.getElementById('heroScore').textContent = `${conf}%`;
        document.getElementById('heroBar').style.width = `${conf}%`;
        document.getElementById('stRsiLabel').textContent = `RSI (${rsiPeriod})`;
        document.getElementById('stRsi').textContent = rsiVal.toFixed(1);
        document.getElementById('stPa').textContent = pa.summary;

        checkLeveragedExitAlert(pair, last.close, rsiVal);

        const trades = loadTrades();
        trades.unshift({ pair, tf, signal, candleTime: last.time, refClosePrice: last.close });
        saveTrades(trades);
        renderHistory();

        if (signal === 'COMPRA' || signal === 'VENTA') {
            emitSignalWebhook({ signal_id: `${pair}|${tf}|${last.time}|${signal}`, pair, tf, signal, confidence: conf, candleTime: last.time, isClosed: false });
        }
    } catch (err) {
        document.getElementById('heroDetail').textContent = `Error: ${err.message}`;
    } finally {
        isAnalyzing = false;
    }
}

function startClock() {
    if (clockTimer) clearInterval(clockTimer);
    const tick = () => {
        const sec = tfSeconds(document.getElementById('tfSelect').value);
        const rem = sec - (Math.floor(Date.now() / 1000) % sec);
        document.getElementById('candleTimer').textContent = `${String(Math.floor(rem / 60)).padStart(2, '0')}:${String(rem % 60).padStart(2, '0')}`;
    };
    tick();
    clockTimer = setInterval(tick, 1000);
}

window.addEventListener('DOMContentLoaded', () => {
    startClock();
    renderHistory();

    const rsiSel = document.getElementById('rsiPeriodSelect');
    if (rsiSel) {
        rsiSel.value = String(getRsiPeriod());
        document.getElementById('stRsiLabel').textContent = `RSI (${rsiSel.value})`;
        rsiSel.addEventListener('change', () => {
            localStorage.setItem(PREF_RSI_LEN, rsiSel.value);
            document.getElementById('stRsiLabel').textContent = `RSI (${rsiSel.value})`;
        });
    }

    const savedPos = loadLeveragePos();
    if (savedPos) {
        document.getElementById('levSideSelect').value = savedPos.side || 'LONG';
        document.getElementById('levMultSelect').value = String(savedPos.leverage || 10);
        document.getElementById('levEntryInput').value = savedPos.entryPrice || '';
        document.getElementById('levTpInput').value = savedPos.tpPct || 15;
        document.getElementById('levSlInput').value = savedPos.slPct || 10;
        renderBanner('levStatusBanner', `Activa: ${savedPos.side} ${savedPos.leverage}x @ ${savedPos.entryPrice} (${savedPos.symbol})`, 'ok');
    }
    const existingHash = localStorage.getItem(LEV_ALERT_FLAG_KEY);
    if (existingHash) document.getElementById('levHashInfo').textContent = `Hash: ${existingHash}`;

    document.getElementById('btnSaveLevPos').addEventListener('click', () => {
        const entryPrice = parseFloat(document.getElementById('levEntryInput').value || '0');
        if (!entryPrice || entryPrice <= 0) { renderBanner('levStatusBanner', 'Ingresa un precio de entrada válido.', 'err'); return; }
        const pos = {
            symbol: document.getElementById('pairSelect').value,
            side: document.getElementById('levSideSelect').value,
            leverage: parseFloat(document.getElementById('levMultSelect').value || '10'),
            entryPrice,
            tpPct: parseFloat(document.getElementById('levTpInput').value || '15'),
            slPct: parseFloat(document.getElementById('levSlInput').value || '10')
        };
        saveLeveragePos(pos);
        if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
        renderBanner('levStatusBanner', `Activa: ${pos.side} ${pos.leverage}x @ ${pos.entryPrice} (${pos.symbol})`, 'ok');
    });
    document.getElementById('btnClearLevPos').addEventListener('click', () => {
        saveLeveragePos(null);
        document.getElementById('levEntryInput').value = '';
        renderBanner('levStatusBanner', 'Sin posición activa.');
    });
    document.getElementById('btnTestCloseTone').addEventListener('click', playLeverageCloseTone);

    document.getElementById('tgTokenInput').value = localStorage.getItem(BT27_TG_TOKEN_KEY) || '';
    document.getElementById('tgChatInput').value = localStorage.getItem(BT27_TG_CHAT_KEY) || '';
    document.getElementById('btnSaveTg').addEventListener('click', () => {
        localStorage.setItem(BT27_TG_TOKEN_KEY, document.getElementById('tgTokenInput').value.trim());
        localStorage.setItem(BT27_TG_CHAT_KEY, document.getElementById('tgChatInput').value.trim());
        renderBanner('levStatusBanner', 'Configuración Telegram guardada.', 'ok');
    });

    document.getElementById('webhookUrlInput').value = localStorage.getItem(BT27_WEBHOOK_KEY) || 'http://127.0.0.1:8727/webhook/bt27';
    document.getElementById('webhookSecretInput').value = localStorage.getItem(BT27_WEBHOOK_SECRET_KEY) || '';
    document.getElementById('webhookEnabledCheck').checked = isWebhookEnabled();
    document.getElementById('webhookStakeInput').value = localStorage.getItem(BT27_STAKE_KEY) || '1';
    document.getElementById('btnSaveWebhook').addEventListener('click', () => {
        localStorage.setItem(BT27_WEBHOOK_KEY, document.getElementById('webhookUrlInput').value.trim());
        localStorage.setItem(BT27_WEBHOOK_SECRET_KEY, document.getElementById('webhookSecretInput').value.trim());
        localStorage.setItem(BT27_WEBHOOK_ENABLED_KEY, document.getElementById('webhookEnabledCheck').checked ? '1' : '0');
        localStorage.setItem(BT27_STAKE_KEY, document.getElementById('webhookStakeInput').value || '1');
        renderBanner('webhookStatusBanner', 'Webhook guardado.', 'ok');
    });
    document.getElementById('btnTestWebhook').addEventListener('click', async () => {
        const url = document.getElementById('webhookUrlInput').value.trim();
        const secret = document.getElementById('webhookSecretInput').value.trim();
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (secret) headers['X-BT27-Secret'] = secret;
            const res = await fetch(url, {
                method: 'POST',
                headers,
                body: JSON.stringify({ signal_id: `ping-${Date.now()}`, symbol: document.getElementById('pairSelect').value, direction: 'CALL', expiration_min: 1, stake: 1, source: 'tb27_test_ping' })
            });
            const data = await res.json().catch(() => ({}));
            renderBanner('webhookStatusBanner', `OK (${data.mode || 'BRIDGE'}) • ${data.execution || 'RECIBIDO'}`, 'ok');
        } catch (err) {
            renderBanner('webhookStatusBanner', `Error: ${err.message}`, 'err');
        }
    });

    const k = loadKey();
    if (k) document.getElementById('apiKeyInput').value = k;
    document.getElementById('btnConnect').addEventListener('click', () => {
        saveKey(document.getElementById('apiKeyInput').value);
        renderBanner('connBanner', '✅ API Key guardada.', 'ok');
    });
    document.getElementById('btnAnalyze').addEventListener('click', analyzeNow);
    document.getElementById('btnResetStats').addEventListener('click', () => { saveTrades([]); renderHistory(); });
    document.getElementById('btnAuto').addEventListener('click', (e) => {
        autoActive = !autoActive;
        e.target.classList.toggle('on', autoActive);
        e.target.textContent = autoActive ? 'Auto: ON' : 'Auto: OFF';
        if (autoActive) autoTimer = setInterval(analyzeNow, 60000);
        else { clearInterval(autoTimer); autoTimer = null; }
    });
});
