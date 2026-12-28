'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const C = window.TraderBot27Core;
  const KEY_API='traderbot27_market_key_v2', KEY_STATS='traderbot27_stats_v2', KEY_ACTIVE='traderbot27_active_v2';
  const REFRESH_MS=30000;
  let chart=null,candleSeries=null,emaSeries=[],lastCandles=[],lastLatency=null,refreshBusy=false,refreshTimer=null,audioContext=null,chartHasData=false;
  const digits = symbol => symbol.endsWith('JPY') ? 3 : 5;
  const fmt=(n,d=5)=>Number.isFinite(Number(n))?Number(n).toFixed(d):'—';
  const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||JSON.stringify(fallback));}catch{return fallback;}};
  const write=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
  const stats=()=>read(KEY_STATS,[]);
  const active=()=>read(KEY_ACTIVE,null);
  const setStatus=(message,ok=false)=>{ $('connection').textContent=message; document.querySelector('.status-dot').style.background=ok?'#22c55e':'#fbbf24'; };
  function initChart(){
    if(!window.LightweightCharts){$('chart').textContent='No se pudo cargar el motor del gráfico. Revisa la conexión a internet.';return;}
    chart=LightweightCharts.createChart($('chart'),{width:$('chart').clientWidth,height:340,layout:{background:{color:'#101f32'},textColor:'#cbd5e1'},grid:{vertLines:{color:'#203149'},horzLines:{color:'#203149'}},rightPriceScale:{borderColor:'#293b56'},timeScale:{borderColor:'#293b56',timeVisible:true,secondsVisible:false},crosshair:{mode:1}});
    candleSeries=chart.addCandlestickSeries({upColor:'#22c55e',downColor:'#ef4444',borderVisible:false,wickUpColor:'#22c55e',wickDownColor:'#ef4444'});
    const colors=['#38bdf8','#f59e0b','#a78bfa','#f472b6'];
    emaSeries=[9,20,50,200].map((p,i)=>chart.addLineSeries({color:colors[i],lineWidth:1,title:`EMA ${p}`}));
    if(window.ResizeObserver)new ResizeObserver(()=>chart.applyOptions({width:$('chart').clientWidth})).observe($('chart'));
  }
  function updateChart(candles){
    if(!candleSeries||!candles.length)return;
    candleSeries.setData(candles);const closes=candles.map(c=>c.close);
    [9,20,50,200].forEach((p,i)=>{const values=C.ema(closes,p);emaSeries[i].setData(candles.slice(0,values.length).map((c,j)=>({time:c.time,value:values[j]})));});
    if(!chartHasData){chart.timeScale().fitContent();chartHasData=true;}
  }
  function parseValues(values){return values.slice().reverse().map(v=>({time:Math.floor(Date.parse(v.datetime.replace(' ','T')+'Z')/1000),open:+v.open,high:+v.high,low:+v.low,close:+v.close})).filter(c=>Object.values(c).every(Number.isFinite)).sort((a,b)=>a.time-b.time);}
  async function fetchMarket(){
    const key=localStorage.getItem(KEY_API);if(!key)throw new Error('Configura una API key gratuita en la sección Conexión API, al final de la página.');
    const symbol=$('symbol').value,interval=$('tf').value,url=new URL('https://api.twelvedata.com/time_series');
    url.search=new URLSearchParams({symbol,interval,outputsize:'350',timezone:'UTC',apikey:key});
    const start=performance.now(),response=await fetch(url,{cache:'no-store'}),latency=Math.round(performance.now()-start),data=await response.json();
    if(!response.ok||data.status==='error'||!Array.isArray(data.values))throw new Error(data.message||`Error HTTP ${response.status}`);
    const candles=parseValues(data.values);if(candles.length<205)throw new Error('El proveedor entregó menos de 205 velas. Revisa el activo o los límites del plan gratuito.');
    return {candles,latency};
  }
  function updateMarketInfo(candles,latency){
    const last=candles.at(-1),age=Math.max(0,Date.now()-last.time*1000);
    $('price').textContent=fmt(last.close,digits($('symbol').value));$('latency').textContent=`${latency} ms`;
    $('dataAge').textContent=`${Math.round(age/1000)} s`;$('candleTime').textContent=new Date(last.time*1000).toLocaleTimeString();
  }
  function playSound(kind){
    try{const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx)return;audioContext=audioContext||new AudioCtx();if(audioContext.state==='suspended')audioContext.resume();
      const osc=audioContext.createOscillator(),gain=audioContext.createGain(),now=audioContext.currentTime;osc.connect(gain);gain.connect(audioContext.destination);
      osc.type='sine';osc.frequency.setValueAtTime(kind==='win'?880:kind==='loss'?220:440,now);if(kind==='win')osc.frequency.setValueAtTime(1175,now+.13);else if(kind==='loss')osc.frequency.setValueAtTime(165,now+.18);else osc.frequency.setValueAtTime(520,now+.13);
      gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.16,now+.025);gain.gain.exponentialRampToValueAtTime(.0001,now+.38);osc.start(now);osc.stop(now+.4);
    }catch(e){/* El navegador puede bloquear audio si no hubo interacción previa. */}
  }
  function renderAnalysis(a){
    $('signal').textContent=a.direction;$('signal').className='signal '+(a.direction==='CALL'?'signal-buy':a.direction==='PUT'?'signal-sell':'signal-wait');
    $('signalScore').textContent=`Confluencia técnica: ${a.confidence}% · alcistas ${a.bull}/6 · bajistas ${a.bear}/6`;
    $('signalReason').textContent=`Tendencia ${a.trend}. ${a.reasons.join(' · ')}. RSI ${fmt(a.rv,1)}; ADX ${fmt(a.dmi.adx,1)}.`;
    $('signalConfidence').textContent=`Confluencia ${a.confidence}%`;
    const d=digits($('symbol').value),cells=[['EMA 9 / 20',`${fmt(a.e9,d)} / ${fmt(a.e20,d)}`],['EMA 50 / 200',`${fmt(a.e50,d)} / ${fmt(a.e200,d)}`],['RSI 14',fmt(a.rv,1)],['MACD hist.',fmt(a.mc.hist,d+1)],['ADX / DI',`${fmt(a.dmi.adx,1)} · ${fmt(a.dmi.pdi,1)}/${fmt(a.dmi.mdi,1)}`],['ATR 14',fmt(a.av,d)],['Bollinger',a.bb?`${fmt(a.bb.lower,d)} – ${fmt(a.bb.upper,d)}`:'—'],['Tendencia',a.trend]];
    $('indicators').innerHTML=cells.map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('');
  }
  function renderPrediction(){
    const p=active(),btn=$('analyze');btn.disabled=!!p;btn.textContent=p?'PREDICCIÓN EN CURSO':'ANALIZAR';$('symbol').disabled=!!p;$('tf').disabled=!!p;
    $('callHint').disabled=!p||p.direction!=='CALL';$('putHint').disabled=!p||p.direction!=='PUT';
    if(!p){const last=stats().find(x=>x.result&&x.result!=='pending');const label=last?({win:'Acierto',loss:'Fallo',tie:'Empate'}[last.result]):null;$('predictionStatus').textContent=last?`Último resultado: ${label}`:'Sin predicción activa';$('predictionCountdown').textContent=last?`${last.symbol} · ${last.tfLabel} · ${new Date(last.closedAt||last.date).toLocaleString()}`:'Pulsa ANALIZAR cuando quieras una nueva evaluación.';return;}
    $('predictionStatus').textContent=`${p.direction} · ${p.symbol} · ${p.tfLabel}`;
    const remaining=Math.max(0,p.targetCloseAt-Date.now());$('predictionCountdown').textContent=remaining?`Esperando cierre de la siguiente vela · ${Math.ceil(remaining/1000)} s`:'Esperando confirmación del proveedor…';
    $('signal').textContent=p.direction;$('signal').className='signal '+(p.direction==='CALL'?'signal-buy':'signal-sell');
    $('signalScore').textContent=`Referencia ${fmt(p.referenceClose,digits(p.symbol))} · ${p.confidence}% confluencia`;
  }
  function renderStats(){
    const rows=stats(),wins=rows.filter(x=>x.result==='win').length,losses=rows.filter(x=>x.result==='loss').length,ties=rows.filter(x=>x.result==='tie').length,pending=rows.filter(x=>x.result==='pending').length,closed=wins+losses;
    $('wins').textContent=wins;$('losses').textContent=losses;$('ties').textContent=ties;$('pending').textContent=pending;$('total').textContent=rows.length;$('winRate').textContent=closed?`${(wins/closed*100).toFixed(1)}%`:'—';
    $('statsNote').textContent=`Efectividad = aciertos / (aciertos + fallos). Los empates (${ties}) y pendientes (${pending}) no alteran el porcentaje. Guardado localmente en este dispositivo.`;
    if(!rows.length){$('history').innerHTML='<tr><td colspan="7" class="empty">Todavía no hay predicciones.</td></tr>';return;}
    $('history').innerHTML=rows.slice(0,100).map(x=>{const label=x.result==='win'?'Acierto':x.result==='loss'?'Fallo':x.result==='tie'?'Empate':'Pendiente',pill=x.result==='win'?'result-win':x.result==='loss'?'result-loss':x.result==='tie'?'result-tie':'result-pending';return `<tr><td>${new Date(x.date).toLocaleString()}</td><td>${x.symbol}</td><td>${x.tfLabel}</td><td>${x.direction}</td><td>${fmt(x.referenceClose,digits(x.symbol))}</td><td>${x.nextClose==null?'—':fmt(x.nextClose,digits(x.symbol))}</td><td><span class="result-pill ${pill}">${label}</span></td></tr>`;}).join('');
  }
  function finishPrediction(p,nextCandle){
    const result=C.evaluate(p.direction,p.referenceClose,nextCandle.close),rows=stats(),item=rows.find(x=>x.id===p.id);
    if(!item||item.result!=='pending'){localStorage.removeItem(KEY_ACTIVE);renderPrediction();return;}
    item.result=result;item.nextClose=nextCandle.close;item.nextCandleTime=nextCandle.time;item.closedAt=new Date().toISOString();write(KEY_STATS,rows);localStorage.removeItem(KEY_ACTIVE);
    const label=result==='win'?'ACIerto':result==='loss'?'FALLO':'EMPATE';$('predictionStatus').textContent=`${label} · cierre ${fmt(nextCandle.close,digits(p.symbol))}`;$('predictionCountdown').textContent=`Referencia ${fmt(p.referenceClose,digits(p.symbol))} → siguiente cierre ${fmt(nextCandle.close,digits(p.symbol))}`;
    $('signalReason').textContent=`Resultado automático: ${label}. Referencia ${fmt(p.referenceClose,digits(p.symbol))}; cierre siguiente ${fmt(nextCandle.close,digits(p.symbol))}.`;
    playSound(result==='win'?'win':result==='loss'?'loss':'tie');renderStats();renderPrediction();
  }
  function checkPrediction(candles){
    const p=active();if(!p)return;
    const sec=C.intervalSeconds(p.interval),expected=p.referenceTime+sec;
    if(Date.now()<p.targetCloseAt)return;
    const target=candles.find(c=>c.time===expected);
    if(target&&target.time+sec<=Math.floor(Date.now()/1000)-2)finishPrediction(p,target);
  }
  async function refreshChart(){
    if(refreshBusy)return;refreshBusy=true;
    try{
      const result=await fetchMarket();lastCandles=result.candles;lastLatency=result.latency;updateChart(lastCandles);updateMarketInfo(lastCandles,lastLatency);checkPrediction(lastCandles);
      $('chart-state').textContent='En vivo · actualización automática';$('apiState').textContent='Conectado';setStatus('Datos de mercado recibidos',true);
    }catch(error){$('chart-state').textContent='Sin datos actualizados';$('apiState').textContent='Revisar conexión';setStatus('Datos no disponibles');$('chartNote').textContent=error.message;}
    finally{refreshBusy=false;renderPrediction();}
  }
  async function runAnalysis(){
    if(active())return;
    try{const AudioCtx=window.AudioContext||window.webkitAudioContext;if(AudioCtx){audioContext=audioContext||new AudioCtx();if(audioContext.state==='suspended')audioContext.resume();}}catch(e){}
    const button=$('analyze');button.disabled=true;button.textContent='ANALIZANDO…';
    try{
      // Se obtiene una instantánea nueva al pulsar; no se analiza durante la actualización automática del gráfico.
      const result=await fetchMarket();lastCandles=result.candles;lastLatency=result.latency;updateChart(lastCandles);updateMarketInfo(lastCandles,lastLatency);
      const closed=C.closedCandles(lastCandles,$('tf').value);const a=C.analyze(closed,$('mode').value);renderAnalysis(a);
      if(a.direction==='ESPERAR'){setStatus('Análisis sin señal clara',true);$('predictionStatus').textContent='Sin predicción: esperar';$('predictionCountdown').textContent='No se registró una señal débil o ambigua.';return;}
      const interval=$('tf').value,sec=C.intervalSeconds(interval),reference=closed.at(-1),targetCloseAt=(reference.time+sec*2)*1000;
      const p={id:`${Date.now()}-${Math.random().toString(36).slice(2,8)}`,date:new Date().toISOString(),symbol:$('symbol').value,interval,tfLabel:$('tf').selectedOptions[0].textContent,direction:a.direction,confidence:a.confidence,referenceTime:reference.time,referenceClose:reference.close,targetCloseAt,result:'pending'};
      write(KEY_ACTIVE,p);const rows=stats();rows.unshift({...p,nextClose:null});write(KEY_STATS,rows);setStatus('Análisis completado · seguimiento activo',true);renderStats();renderPrediction();
    }catch(error){setStatus('No se pudo completar el análisis');$('signalReason').textContent=error.message;$('chart-state').textContent='Error de análisis';}
    finally{if(!active()){button.disabled=false;button.textContent='ANALIZAR';}else renderPrediction();}
  }
  function exportCSV(){const rows=stats();if(!rows.length){alert('No hay estadísticas para exportar.');return;}const cols=['date','symbol','tfLabel','direction','referenceClose','nextClose','confidence','result','closedAt'];const csv=[cols.join(','),...rows.map(r=>cols.map(k=>`"${String(r[k]??'').replaceAll('"','""')}"`).join(','))].join('\n');const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='trader-bot-27-estadisticas.csv';a.click();URL.revokeObjectURL(url);}
  function saveKey(){const key=$('apiKey').value.trim();if(!key){alert('Pega primero tu API key.');return;}localStorage.setItem(KEY_API,key);$('apiKey').value='';$('apiState').textContent='Clave guardada';$('chartNote').textContent='Clave guardada en este navegador. Cargando cotizaciones…';refreshChart();}
  function init(){
    initChart();renderStats();renderPrediction();$('clock').textContent=new Date().toLocaleTimeString();setInterval(()=>$('clock').textContent=new Date().toLocaleTimeString(),1000);
    $('analyze').addEventListener('click',runAnalysis);$('exportStats').addEventListener('click',exportCSV);$('saveKey').addEventListener('click',saveKey);
    $('toggleKey').addEventListener('click',()=>$('apiKey').type=$('apiKey').type==='password'?'text':'password');
    $('forgetKey').addEventListener('click',()=>{localStorage.removeItem(KEY_API);$('apiState').textContent='Sin configurar';setStatus('API desconectada');});
    $('clearStats').addEventListener('click',()=>{if(confirm('¿Borrar el historial y las estadísticas guardadas en este dispositivo?')){write(KEY_STATS,[]);localStorage.removeItem(KEY_ACTIVE);renderStats();renderPrediction();}});
    ['symbol','tf'].forEach(id=>$(id).addEventListener('change',()=>{lastCandles=[];chartHasData=false;refreshChart();}));
    // El gráfico puede actualizarse al abrir la app; esta acción nunca llama a runAnalysis.
    if(localStorage.getItem(KEY_API)){ $('apiState').textContent='Clave guardada';refreshChart(); }
    refreshTimer=setInterval(refreshChart,REFRESH_MS);
    if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }
  document.addEventListener('DOMContentLoaded',init);
})();
