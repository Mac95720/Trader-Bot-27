'use strict';
const $ = id => document.getElementById(id);
const KEY_API = 'traderbot27_twelvedata_key';
const KEY_STATS = 'traderbot27_signal_stats_v1';
let chart = null, candleSeries = null, emaLines = [], currentCandles = [], latestAnalysis = null, latestLatency = null;

function setConnection(message, ok=false) {
  $('connection').textContent = message;
  document.querySelector('.status-dot').style.background = ok ? '#22c55e' : '#fbbf24';
}
function fmt(value, digits=5) { return Number.isFinite(value) ? Number(value).toFixed(digits) : '—'; }
function loadStats() { try { return JSON.parse(localStorage.getItem(KEY_STATS) || '[]'); } catch { return []; } }
function saveStats(items) { localStorage.setItem(KEY_STATS, JSON.stringify(items)); }
function initChart() {
  if (!window.LightweightCharts) { $('chart').textContent = 'No se pudo cargar el gráfico. Comprueba tu conexión a internet.'; return; }
  chart = LightweightCharts.createChart($('chart'), {
    width: $('chart').clientWidth, height: 390,
    layout: { background: { color: '#101f32' }, textColor: '#cbd5e1' },
    grid: { vertLines: { color: '#203149' }, horzLines: { color: '#203149' } },
    rightPriceScale: { borderColor: '#293b56' },
    timeScale: { borderColor: '#293b56', timeVisible: true, secondsVisible: false },
    crosshair: { mode: 1 }
  });
  candleSeries = chart.addCandlestickSeries({ upColor:'#22c55e', downColor:'#ef4444', borderVisible:false, wickUpColor:'#22c55e', wickDownColor:'#ef4444' });
  const colors = ['#38bdf8','#f59e0b','#a78bfa','#f472b6'];
  emaLines = [9,20,50,200].map((period,i) => chart.addLineSeries({ color:colors[i], lineWidth:1, title:`EMA ${period}` }));
  if (window.ResizeObserver) new ResizeObserver(() => chart.applyOptions({ width:$('chart').clientWidth })).observe($('chart'));
}
function ema(values, period) {
  if (values.length < period) return [];
  const k = 2/(period+1), out = [];
  let value = values[0]; out.push(value);
  for (let i=1;i<values.length;i++) { value = values[i]*k + value*(1-k); out.push(value); }
  return out;
}
function rsi(values, period=14) {
  if (values.length <= period) return NaN;
  let gain=0, loss=0;
  for(let i=1;i<=period;i++){const d=values[i]-values[i-1];gain+=Math.max(d,0);loss+=Math.max(-d,0);}
  let avgGain=gain/period, avgLoss=loss/period;
  for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];avgGain=(avgGain*(period-1)+Math.max(d,0))/period;avgLoss=(avgLoss*(period-1)+Math.max(-d,0))/period;}
  if(avgLoss===0) return 100;
  return 100-100/(1+avgGain/avgLoss);
}
function macd(values) {
  if(values.length<35) return {line:NaN,signal:NaN,hist:NaN};
  const fast=ema(values,12), slow=ema(values,26), line=fast.map((v,i)=>v-slow[i]), signal=ema(line,9);
  return {line:line.at(-1),signal:signal.at(-1),hist:line.at(-1)-signal.at(-1)};
}
function trueRanges(candles) {
  const out=[];
  for(let i=1;i<candles.length;i++){const c=candles[i],p=candles[i-1];out.push(Math.max(c.high-c.low,Math.abs(c.high-p.close),Math.abs(c.low-p.close)));}
  return out;
}
function atr(candles, period=14) {
  const tr=trueRanges(candles); if(tr.length<period) return NaN;
  let value=tr.slice(0,period).reduce((a,b)=>a+b,0)/period;
  for(let i=period;i<tr.length;i++) value=(value*(period-1)+tr[i])/period;
  return value;
}
function adx(candles, period=14) {
  if(candles.length<period*2+2) return NaN;
  const trs=[], plusDM=[], minusDM=[];
  for(let i=1;i<candles.length;i++){
    const c=candles[i],p=candles[i-1],up=c.high-p.high,down=p.low-c.low;
    plusDM.push(up>down&&up>0?up:0); minusDM.push(down>up&&down>0?down:0);
    trs.push(Math.max(c.high-c.low,Math.abs(c.high-p.close),Math.abs(c.low-p.close)));
  }
  let tr=trs.slice(0,period).reduce((a,b)=>a+b,0), pd=plusDM.slice(0,period).reduce((a,b)=>a+b,0), md=minusDM.slice(0,period).reduce((a,b)=>a+b,0);
  const dx=[];
  for(let i=period;i<trs.length;i++){
    if(i>period-1){tr=tr-tr/period+trs[i];pd=pd-pd/period+plusDM[i];md=md-md/period+minusDM[i];}
    const pdi=tr?100*pd/tr:0, mdi=tr?100*md/tr:0, sum=pdi+mdi;
    dx.push(sum?100*Math.abs(pdi-mdi)/sum:0);
  }
  if(dx.length<period) return NaN;
  let value=dx.slice(0,period).reduce((a,b)=>a+b,0)/period;
  for(let i=period;i<dx.length;i++) value=(value*(period-1)+dx[i])/period;
  return value;
}
function bollinger(values, period=20, mult=2) {
  if(values.length<period) return null;
  const slice=values.slice(-period), mean=slice.reduce((a,b)=>a+b,0)/period;
  const sd=Math.sqrt(slice.reduce((a,b)=>a+(b-mean)**2,0)/period);
  return {mid:mean,upper:mean+mult*sd,lower:mean-mult*sd};
}
async function fetchCandles(symbol, interval) {
  const key=localStorage.getItem(KEY_API);
  if(!key) throw new Error('Ingresa y guarda tu API Key de Twelve Data.');
  const url=new URL('https://api.twelvedata.com/time_series');
  url.search=new URLSearchParams({symbol,interval,outputsize:'250',timezone:'UTC',apikey:key});
  const start=performance.now(), response=await fetch(url,{cache:'no-store'}), latency=Math.round(performance.now()-start);
  const data=await response.json();
  if(!response.ok || data.status==='error' || !Array.isArray(data.values)) throw new Error(data.message || `Error HTTP ${response.status}`);
  const candles=data.values.slice().reverse().map(v=>({time:Math.floor(Date.parse(v.datetime.replace(' ','T')+'Z')/1000),open:+v.open,high:+v.high,low:+v.low,close:+v.close}))
    .filter(c=>Object.values(c).every(Number.isFinite));
  if(candles.length<205) throw new Error('Historial insuficiente para calcular EMA 200. Prueba otro activo o proveedor.');
  return {candles,latency,lastRaw:data.values[0].datetime};
}
function updateChart(candles) {
  candleSeries.setData(candles);
  const closes=candles.map(c=>c.close);
  [9,20,50,200].forEach((p,i)=>{const values=ema(closes,p);emaLines[i].setData(candles.slice(0,values.length).map((c,j)=>({time:c.time,value:values[j]})));});
  chart.timeScale().fitContent();
}
function calculateAnalysis(candles) {
  const closes=candles.map(c=>c.close), last=candles.at(-1);
  const e9=ema(closes,9).at(-1),e20=ema(closes,20).at(-1),e50=ema(closes,50).at(-1),e200=ema(closes,200).at(-1);
  const rv=rsi(closes), mc=macd(closes), ax=adx(candles), av=atr(candles), bb=bollinger(closes);
  let buy=0,sell=0,reasons=[];
  if(e9>e20){buy++;reasons.push('EMA 9 sobre EMA 20');} else {sell++;reasons.push('EMA 9 bajo EMA 20');}
  if(e50>e200) buy++; else sell++;
  if(rv>=52&&rv<=70) buy++; else if(rv<=48&&rv>=30) sell++;
  if(mc.hist>0) buy++; else if(mc.hist<0) sell++;
  if(ax>=18){if(buy>sell) buy++; else if(sell>buy) sell++;}
  const threshold=$('mode').value==='strict'?4:3;
  let direction='ESPERAR';
  if(buy>=threshold&&buy>sell) direction='CALL';
  if(sell>=threshold&&sell>buy) direction='PUT';
  const confidence=Math.round(100*Math.max(buy,sell)/6);
  const trend=e9>e20&&e50>e200?'Alcista':e9<e20&&e50<e200?'Bajista':'Mixta';
  return {direction,confidence,price:last.close,e9,e20,e50,e200,rv,mc,ax,av,bb,trend,reasons,buy,sell};
}
function renderAnalysis(a) {
  $('signal').textContent=a.direction;
  $('signal').className='signal '+(a.direction==='CALL'?'signal-buy':a.direction==='PUT'?'signal-sell':'signal-wait');
  $('signalScore').textContent=`Confluencia indicativa: ${a.confidence}% · votos alcistas ${a.buy}/6 · bajistas ${a.sell}/6`;
  $('signalReason').textContent=`Tendencia ${a.trend}. ${a.reasons.join(' · ')}. RSI ${fmt(a.rv,1)}; ADX ${fmt(a.ax,1)}.`;
  $('signalConfidence').textContent=`Confluencia ${a.confidence}%`;
  const cells=[
    ['EMA 9 / 20',`${fmt(a.e9)} / ${fmt(a.e20)}`],
    ['EMA 50 / 200',`${fmt(a.e50)} / ${fmt(a.e200)}`],
    ['RSI 14',fmt(a.rv,1)],
    ['MACD hist.',fmt(a.mc.hist,6)],
    ['ADX 14',fmt(a.ax,1)],
    ['ATR 14',fmt(a.av,6)],
    ['Bollinger',a.bb?`${fmt(a.bb.lower)} – ${fmt(a.bb.upper)}`:'—'],
    ['Tendencia',a.trend]
  ];
  $('indicators').innerHTML=cells.map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('');
  $('registerSignal').disabled=a.direction==='ESPERAR';
}
async function runAnalysis() {
  try {
    setConnection('Consultando datos…');
    $('chart-state').textContent='Actualizando…';
    const result=await fetchCandles($('symbol').value,$('tf').value);
    currentCandles=result.candles; latestLatency=result.latency;
    updateChart(currentCandles);
    const a=calculateAnalysis(currentCandles); latestAnalysis=a;
    renderAnalysis(a);
    const last=currentCandles.at(-1), age=Math.max(0,Date.now()-last.time*1000);
    $('price').textContent=fmt(last.close);
    $('latency').textContent=`${result.latency} ms`;
    $('dataAge').textContent=`${Math.round(age/1000)} s`;
    $('candleTime').textContent=new Date(last.time*1000).toLocaleTimeString();
    $('chart-state').textContent='Cotizaciones recibidas';
    setConnection(`Datos recibidos · ${result.lastRaw}`,true);
  } catch(error) {
    setConnection('Error de conexión');
    $('chart-state').textContent='Sin actualización';
    $('signalReason').textContent=error.message;
  }
}
function registerSignal() {
  if(!latestAnalysis || !['CALL','PUT'].includes(latestAnalysis.direction)) return;
  const rows=loadStats();
  rows.unshift({id:Date.now(),date:new Date().toISOString(),symbol:$('symbol').value,tf:$('tf').value,signal:latestAnalysis.direction,price:latestAnalysis.price,result:'pending',confidence:latestAnalysis.confidence});
  saveStats(rows); renderStats();
}
function markResult(id,result) {
  const rows=loadStats(), item=rows.find(x=>x.id===id);
  if(!item||item.result!=='pending') return;
  item.result=result; item.closedAt=new Date().toISOString(); saveStats(rows); renderStats();
}
function renderStats() {
  const rows=loadStats(), wins=rows.filter(x=>x.result==='win').length, losses=rows.filter(x=>x.result==='loss').length, pending=rows.filter(x=>x.result==='pending').length, closed=wins+losses;
  $('wins').textContent=wins; $('losses').textContent=losses; $('pending').textContent=pending; $('total').textContent=rows.length;
  $('winRate').textContent=closed?`${(wins/closed*100).toFixed(1)}%`:'—';
  $('statsNote').textContent=closed?`Efectividad calculada como aciertos / (aciertos + fallos). ${pending} señales siguen pendientes y no se incluyen.`:'Registra señales y marca su resultado después de comprobar el cierre de la vela correspondiente. Las señales pendientes no cuentan como aciertos ni fallos.';
  if(!rows.length){$('history').innerHTML='<tr><td colspan="7" class="empty">Todavía no hay señales registradas.</td></tr>';return;}
  $('history').innerHTML=rows.slice(0,100).map(x=>{
    const date=new Date(x.date).toLocaleString();
    const resultLabel=x.result==='win'?'Acierto':x.result==='loss'?'Fallo':'Pendiente';
    const pill=x.result==='win'?'result-win':x.result==='loss'?'result-loss':'result-pending';
    const actions=x.result==='pending'?`<button class="table-action secondary" data-id="${x.id}" data-result="win">Acierto</button><button class="table-action danger" data-id="${x.id}" data-result="loss">Fallo</button>`:'—';
    return `<tr><td>${date}</td><td>${x.symbol}</td><td>${x.tf}</td><td>${x.signal}</td><td>${fmt(x.price)}</td><td><span class="result-pill ${pill}">${resultLabel}</span></td><td>${actions}</td></tr>`;
  }).join('');
  $('history').querySelectorAll('button[data-id]').forEach(btn=>btn.addEventListener('click',()=>markResult(Number(btn.dataset.id),btn.dataset.result)));
}
function exportCSV() {
  const rows=loadStats(); if(!rows.length){alert('No hay estadísticas para exportar.');return;}
  const cols=['date','symbol','tf','signal','price','confidence','result'];
  const csv=[cols.join(','),...rows.map(r=>cols.map(k=>`"${String(r[k]??'').replaceAll('"','""')}"`).join(','))].join('\n');
  const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='trader-bot-27-estadisticas.csv';a.click();URL.revokeObjectURL(url);
}
function init() {
  initChart(); renderStats();
  $('analyze').addEventListener('click',runAnalysis); $('refresh').addEventListener('click',runAnalysis);
  $('registerSignal').addEventListener('click',registerSignal);
  $('saveKey').addEventListener('click',()=>{const key=$('apiKey').value.trim();if(!key){alert('Ingresa una clave válida.');return;}localStorage.setItem(KEY_API,key);$('apiKey').value='';alert('Clave guardada en este navegador.');});
  $('toggleKey').addEventListener('click',()=>{$('apiKey').type=$('apiKey').type==='password'?'text':'password';});
  $('exportStats').addEventListener('click',exportCSV);
  $('clearStats').addEventListener('click',()=>{if(confirm('¿Borrar todas las estadísticas guardadas en este navegador? Esta acción no se puede deshacer.')){saveStats([]);renderStats();}});
  $('clock').textContent=new Date().toLocaleTimeString();
  setInterval(()=>$('clock').textContent=new Date().toLocaleTimeString(),1000);
  if('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
document.addEventListener('DOMContentLoaded',init);
