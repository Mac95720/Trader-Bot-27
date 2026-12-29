/**
 * FX Signal Pulse v9.4 PRO — Motor de Acción del Precio y Patrones de Velas
 * Siempre entrega lectura estructurada (micro-patrones + velas + estructuras).
 */
(function (global) {
    'use strict';

    function num(v) {
        const n = Number(v);
        return Number.isFinite(n) ? n : 0;
    }

    function normalizeCandles(candles) {
        if (!Array.isArray(candles)) return [];
        return candles
            .map(c => ({
                open: num(c.open ?? c.o),
                high: num(c.high ?? c.h),
                low: num(c.low ?? c.l),
                close: num(c.close ?? c.c)
            }))
            .filter(c => c.high > 0 && c.low > 0 && c.close > 0);
    }

    function detectPatterns(rawCandles) {
        const list = normalizeCandles(rawCandles);
        const patterns = [];
        let score = 0;

        if (list.length < 3) {
            return {
                score: 0,
                bias: 'NEUTRO',
                patterns: ['Datos insuficientes'],
                summary: 'Datos insuficientes',
                detail: []
            };
        }

        const n = list.length;
        const cur = list[n - 1];
        const prev = list[n - 2];
        const prev2 = list[n - 3];

        const range = Math.max(1e-9, cur.high - cur.low);
        const body = Math.abs(cur.close - cur.open);
        const upperWick = cur.high - Math.max(cur.open, cur.close);
        const lowerWick = Math.min(cur.open, cur.close) - cur.low;
        const bodyRatio = body / range;
        const upperRatio = upperWick / range;
        const lowerRatio = lowerWick / range;

        const isBull = cur.close >= cur.open;
        const prevBull = prev.close >= prev.open;

        // 1. Patrones de 1 vela
        if (bodyRatio <= 0.12) {
            patterns.push('Doji (indecisión)');
        } else if (lowerRatio >= 0.45 && lowerWick >= body * 1.6) {
            score += isBull ? 12 : 6;
            patterns.push(isBull ? 'Martillo alcista' : 'Pin bar alcista');
        } else if (upperRatio >= 0.45 && upperWick >= body * 1.6) {
            score -= !isBull ? 12 : 6;
            patterns.push(!isBull ? 'Estrella fugaz' : 'Pin bar bajista');
        } else if (bodyRatio >= 0.68) {
            score += isBull ? 8 : -8;
            patterns.push(isBull ? 'Marubozu alcista' : 'Marubozu bajista');
        } else {
            score += isBull ? 4 : -4;
            patterns.push(isBull ? 'Vela alcista' : 'Vela bajista');
        }

        // 2. Patrones de 2 velas (Envolvente / Harami)
        const prevRange = Math.max(1e-9, prev.high - prev.low);
        const prevBody = Math.abs(prev.close - prev.open);
        if (!prevBull && isBull && cur.close > prev.open && cur.open <= prev.close * 1.001) {
            score += 11;
            patterns.push('Envolvente alcista');
        } else if (prevBull && !isBull && cur.close < prev.open && cur.open >= prev.close * 0.999) {
            score -= 11;
            patterns.push('Envolvente bajista');
        }

        // 3. Patrones de 3 velas (Tres soldados / Tres cuervos / Estrella)
        const c3Bull = isBull && prevBull && (prev2.close >= prev2.open) && cur.close > prev.close && prev.close > prev2.close;
        const c3Bear = !isBull && !prevBull && (prev2.close < prev2.open) && cur.close < prev.close && prev.close < prev2.close;
        if (c3Bull) {
            score += 12;
            patterns.push('3 soldados blancos');
        } else if (c3Bear) {
            score -= 12;
            patterns.push('3 cuervos negros');
        }

        // 4. Estructura / Soportes y Resistencias recientes (últimas 24 velas)
        const win = list.slice(-24);
        const winHigh = Math.max(...win.map(c => c.high));
        const winLow = Math.min(...win.map(c => c.low));
        const winSpan = Math.max(1e-9, winHigh - winLow);
        const posInRange = (cur.close - winLow) / winSpan;

        if (posInRange >= 0.88) {
            score -= 6;
            patterns.push('Zona de resistencia');
        } else if (posInRange <= 0.12) {
            score += 6;
            patterns.push('Zona de soporte');
        } else {
            patterns.push('Rango medio');
        }

        // 5. Doble techo / Doble piso aproximado
        const highs = win.map(c => c.high);
        const lows = win.map(c => c.low);
        const nearTopCount = highs.filter(h => Math.abs(h - winHigh) / winSpan <= 0.08).length;
        const nearBotCount = lows.filter(l => Math.abs(l - winLow) / winSpan <= 0.08).length;
        if (nearTopCount >= 2 && !isBull) {
            score -= 8;
            patterns.push('Doble techo');
        }
        if (nearBotCount >= 2 && isBull) {
            score += 8;
            patterns.push('Doble piso');
        }

        const clamped = Math.max(-30, Math.min(30, score));
        const bias = clamped >= 8 ? 'COMPRA' : (clamped <= -8 ? 'VENTA' : 'NEUTRO');
        const uniquePatterns = [...new Set(patterns)];

        return {
            score: clamped,
            bias,
            patterns: uniquePatterns,
            summary: uniquePatterns.join(' • ')
        };
    }

    global.FXPriceAction = {
        detectPriceActionPatterns: detectPatterns,
        detectPatterns
    };
})(window);
