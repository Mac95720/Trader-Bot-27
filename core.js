'use strict';
(function (root) {
  const Core = {};
  Core.intervalSeconds = interval => ({'1min':60,'5min':300,'15min':900}[interval] || 60);
  Core.ema = (values, period) => {
    if (values.length < period) return [];
    const k = 2 / (period + 1), out = [values[0]];
    for (let i = 1; i < values.length; i++) out.push(values[i] * k + out[i - 1] * (1 - k));
    return out;
  };
  Core.rsi = (values, period = 14) => {
    if (values.length <= period) return NaN;
    let gain = 0, loss = 0;
    for (let i = 1; i <= period; i++) { const d = values[i] - values[i - 1]; gain += Math.max(d, 0); loss += Math.max(-d, 0); }
    let ag = gain / period, al = loss / period;
    for (let i = period + 1; i < values.length; i++) { const d = values[i] - values[i - 1]; ag = (ag * (period - 1) + Math.max(d, 0)) / period; al = (al * (period - 1) + Math.max(-d, 0)) / period; }
    if (al === 0) return ag === 0 ? 50 : 100;
    return 100 - 100 / (1 + ag / al);
  };
  Core.macd = values => {
    if (values.length < 35) return {line:NaN, signal:NaN, hist:NaN};
    const fast = Core.ema(values, 12), slow = Core.ema(values, 26);
    const line = fast.map((v, i) => v - slow[i]), signal = Core.ema(line, 9);
    return {line:line.at(-1), signal:signal.at(-1), hist:line.at(-1) - signal.at(-1)};
  };
  Core.atr = (candles, period = 14) => {
    if (candles.length < period + 1) return NaN;
    const tr = [];
    for (let i = 1; i < candles.length; i++) { const c = candles[i], p = candles[i-1]; tr.push(Math.max(c.high-c.low, Math.abs(c.high-p.close), Math.abs(c.low-p.close))); }
    let value = tr.slice(0, period).reduce((a,b)=>a+b,0) / period;
    for (let i = period; i < tr.length; i++) value = (value * (period - 1) + tr[i]) / period;
    return value;
  };
  Core.dmi = (candles, period = 14) => {
    if (candles.length < period * 2 + 1) return {adx:NaN,pdi:NaN,mdi:NaN};
    const tr=[], plus=[], minus=[];
    for (let i=1;i<candles.length;i++) {
      const c=candles[i], p=candles[i-1], up=c.high-p.high, down=p.low-c.low;
      tr.push(Math.max(c.high-c.low,Math.abs(c.high-p.close),Math.abs(c.low-p.close)));
      plus.push(up>down&&up>0?up:0); minus.push(down>up&&down>0?down:0);
    }
    let t=tr.slice(0,period).reduce((a,b)=>a+b,0), p=plus.slice(0,period).reduce((a,b)=>a+b,0), m=minus.slice(0,period).reduce((a,b)=>a+b,0);
    const dx=[]; let pdi=0, mdi=0;
    for(let i=period;i<tr.length;i++) {
      if(i>period-1){t=t-t/period+tr[i];p=p-p/period+plus[i];m=m-m/period+minus[i];}
      pdi=t?100*p/t:0; mdi=t?100*m/t:0; const sum=pdi+mdi;
      dx.push(sum?100*Math.abs(pdi-mdi)/sum:0);
    }
    if(dx.length<period) return {adx:NaN,pdi,mdi};
    let adx=dx.slice(0,period).reduce((a,b)=>a+b,0)/period;
    for(let i=period;i<dx.length;i++) adx=(adx*(period-1)+dx[i])/period;
    return {adx,pdi,mdi};
  };
  Core.bollinger = (values, period=20, mult=2) => {
    if(values.length<period) return null;
    const s=values.slice(-period), mean=s.reduce((a,b)=>a+b,0)/period;
    const sd=Math.sqrt(s.reduce((a,b)=>a+(b-mean)**2,0)/period);
    return {mid:mean,upper:mean+mult*sd,lower:mean-mult*sd};
  };
  Core.closedCandles = (candles, interval, nowMs=Date.now()) => {
    const end = Math.floor(nowMs / 1000) - 2, sec = Core.intervalSeconds(interval);
    return candles.filter(c => c.time + sec <= end);
  };
  Core.analyze = (candles, profile='balanced') => {
    if (!Array.isArray(candles) || candles.length < 205) throw new Error('Se necesitan al menos 205 velas cerradas para calcular EMA 200.');
    const closes=candles.map(c=>c.close), last=candles.at(-1);
    const e9=Core.ema(closes,9).at(-1), e20=Core.ema(closes,20).at(-1), e50=Core.ema(closes,50).at(-1), e200=Core.ema(closes,200).at(-1);
    const rv=Core.rsi(closes), mc=Core.macd(closes), dmi=Core.dmi(candles), av=Core.atr(candles), bb=Core.bollinger(closes);
    let bull=0,bear=0; const reasons=[];
    if(e9>e20){bull++;reasons.push('EMA 9 sobre EMA 20');}else{bear++;reasons.push('EMA 9 bajo EMA 20');}
    if(e50>e200){bull++;reasons.push('Tendencia larga alcista');}else{bear++;reasons.push('Tendencia larga bajista');}
    if(rv>=52&&rv<=70)bull++;else if(rv>=30&&rv<=48)bear++;
    if(mc.hist>0)bull++;else if(mc.hist<0)bear++;
    if(Number.isFinite(dmi.adx)&&dmi.adx>=18){if(dmi.pdi>dmi.mdi)bull++;else if(dmi.mdi>dmi.pdi)bear++;}
    if(bb){if(last.close>bb.mid)bull++;else if(last.close<bb.mid)bear++;}
    const threshold=profile==='strict'?5:profile==='trend'?3:4;
    let direction='ESPERAR';
    if(bull>=threshold&&bull>bear)direction='CALL';
    if(bear>=threshold&&bear>bull)direction='PUT';
    const votes=Math.max(bull,bear), confidence=Math.round(votes/6*100);
    return {direction,confidence,price:last.close,referenceTime:last.time,e9,e20,e50,e200,rv,mc,dmi,av,bb,trend:e9>e20&&e50>e200?'Alcista':e9<e20&&e50<e200?'Bajista':'Mixta',reasons,bull,bear};
  };
  Core.evaluate = (direction, referenceClose, nextClose) => {
    if (Math.abs(nextClose-referenceClose) < 1e-12) return 'tie';
    return (direction==='CALL' ? nextClose>referenceClose : nextClose<referenceClose) ? 'win' : 'loss';
  };
  root.TraderBot27Core = Core;
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
})(typeof globalThis !== 'undefined' ? globalThis : this);
