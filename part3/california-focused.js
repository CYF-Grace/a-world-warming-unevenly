/* Original D3 wheel and dumbbells, unchanged metric values and encodings.
 * Spatial/carbon inventory renderers were removed with their views. */
(async()=>{
'use strict';
const $=id=>d3.select('#'+id),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
const short=months.map(m=>m.slice(0,3)),label=p=>p.start+'–'+p.end;
const fmt=(v,n=1)=>d3.format(',.'+n+'f')(Math.abs(v)<.5*10**(-n)?0:v);
const precise=v=>v===0?'0':Math.abs(v)<.1?d3.format('.3~g')(v):fmt(v,2);
const signed=(v,n=2)=>(v>.5*10**(-n)?'+':'')+fmt(v,n),signedPrecise=v=>(v>0?'+':'')+precise(v);
let timer=null,playing=false,rate=1;
const tooltip=$('tooltip');
function hideTip(){tooltip.property('hidden',true);}
function showTip(e,text){tooltip.text(text).property('hidden',false);const b=e.currentTarget.getBoundingClientRect(),focus=e.type==='focus',x=focus?b.left:e.clientX,y=focus?b.bottom:e.clientY;tooltip.style('left',clamp(x+12,8,Math.max(8,innerWidth-tooltip.node().offsetWidth-8))+'px').style('top',clamp(y+12,8,Math.max(8,innerHeight-tooltip.node().offsetHeight-8))+'px');}
try{
 const response=await fetch('./california-data.json');if(!response.ok)throw Error('California’s historical data could not load. Refresh or use Live Server.');const data=await response.json();
 if(data.schema_version!==2||data.scenario!=='historical'||data.periods?.length!==146||data.reference?.start!==1850||data.reference?.end!==1869)throw Error('Use the matching California historical data.');
 for(const k of ['tas','mrsos','burntFractionAll']){
  if(data.periods.some((p,i)=>p.start!==1850+i||p.end!==p.start+19||p.months?.length!==12||p.months.some(m=>!Number.isFinite(m[k]))||!Number.isFinite(p.annual[k])))throw Error('Incomplete historical '+k+' data.');
  if(data.reference.months.some((m,i)=>m[k]!==data.periods[0].months[i][k]))throw Error('Inconsistent early reference.');
 }
 const periods=data.periods,ref=data.reference,lastIndex=periods.length-1;
 let index=lastIndex,month=6;
 const wheel=$('wheel-chart'),compare=$('compare-chart');
 [wheel,compare].forEach(s=>{s.selectAll('*').remove();s.attr('data-renderer','D3 '+d3.version).append('title');});
 const values=periods.flatMap(p=>p.months);
 const metrics=[{key:'tas',name:'Temperature',unit:'°C',color:'#ce6b4e',colors:['#fce7dc','#c54635'],r0:150,r1:171,ref0:144,ref1:148},
 {key:'mrsos',name:'Surface soil water',unit:'kg/m²',color:'#38815e',colors:['#e0f1f6','#388daf'],r0:120,r1:141,ref0:114,ref1:118},
 {key:'burntFractionAll',name:'Burned vegetation',unit:'%',color:'#be8123',colors:['#f8e8bf','#b87418'],r0:76,r1:108}];
 for(const m of metrics){
  let [lo,hi]=d3.extent(values,v=>v[m.key]);if(lo===hi){lo=Math.min(0,lo);hi=hi||1;}m.extent=[lo,hi];
  m.changeLimit=d3.max(periods,p=>d3.max(p.months,(v,i)=>Math.abs(v[m.key]-ref.months[i][m.key])))||1;
  m.negative=m.key==='tas'?'#3e80af':m.key==='mrsos'?'#aa824d':'#8961a8';
  m.positive=m.key==='tas'?'#c83f32':m.key==='mrsos'?'#287552':'#c58d14';
  m.deltaColor=v=>d3.interpolateLab('#faf5e6',v<0?m.negative:m.positive)(Math.pow(clamp(Math.abs(v)/m.changeLimit,0,1),.42));
  // A fixed difference axis for each calendar month. A stored amount does
  // not need a zero-based AMOUNT axis when the quantity drawn is its difference.
  m.changeScales=d3.range(12).map(j=>{const a=d3.max(periods,p=>Math.abs(p.months[j][m.key]-ref.months[j][m.key]));const extent=a>0?a*1.12:1;return d3.scaleLinear([-extent,extent],[195,584]).nice(4);});
 }
 const fireMax=d3.max(values,v=>v.burntFractionAll)||1,fireRadius=d3.scaleLinear([0,fireMax],[76,108]).clamp(true);
 const angle=i=>i*2*Math.PI/12,sector=(i,r0,r1)=>d3.arc()({innerRadius:r0,outerRadius:r1,startAngle:angle(i)-Math.PI/12+.018,endAngle:angle(i)+Math.PI/12-.018});
 const fireSector=(i,r)=>d3.arc()({innerRadius:76,outerRadius:r,startAngle:angle(i)-.065,endAngle:angle(i)+.065});
 const center=wheel.append('g').attr('transform','translate(224 218)');
 center.append('circle').attr('r',179).attr('fill','#f4f5e9').attr('stroke','#ccd6c0');
 const highlight=center.append('path').attr('fill','#e8b84c').attr('fill-opacity',.16);
 for(const m of metrics){
  const g=center.append('g').attr('data-variable',m.key);
  if(m.key!=='burntFractionAll'){
   g.selectAll('.reference-ring').data(d3.range(12)).join('path').attr('class','reference-ring').attr('d',i=>sector(i,m.ref0,m.ref1)).attr('fill','#e9e4d6').attr('stroke','#fffdf6').attr('stroke-width',.3);
   m.marks=g.selectAll('.ring').data(d3.range(12)).join('path').attr('class','ring').attr('d',i=>sector(i,m.r0,m.r1)).attr('stroke','#fffdf6').attr('stroke-width',.8);
  }else{
   g.selectAll('.fire-track').data(d3.range(12)).join('path').attr('class','fire-track').attr('d',i=>sector(i,76,108)).attr('fill','#f5ead2');
   m.marks=g.selectAll('.ring').data(d3.range(12)).join('path').attr('class','ring').attr('fill','#d8a048');
   g.selectAll('.early-fire').data(d3.range(12)).join('path').attr('class','early-fire').attr('d',i=>fireSector(i,fireRadius(ref.months[i].burntFractionAll))).attr('fill','none').attr('stroke','#86682f').attr('stroke-width',1.1).attr('stroke-dasharray','2 2').attr('pointer-events','none');
  }
 }
 const focus=center.append('path').attr('fill','none').attr('stroke','#ad7927').attr('stroke-width',2);
 const hit=center.append('g').selectAll('.month-hit').data(d3.range(12)).join('path').attr('class','month-hit').attr('data-month',i=>i).attr('d',i=>sector(i,75,176)).attr('fill','transparent').attr('tabindex',0).attr('role','button');
 center.selectAll('.wheel-label').data(d3.range(12)).join('text').attr('class','wheel-label').attr('x',i=>Math.sin(angle(i))*195).attr('y',i=>-Math.cos(angle(i))*195+5).attr('text-anchor','middle').text(i=>short[i]).attr('pointer-events','none');
 center.append('circle').attr('r',67).attr('fill','#fffdf5').attr('stroke','#d4d9c5');
 const monthText=center.append('text').attr('class','focus-label').attr('text-anchor','middle').attr('y',-30);
 center.append('text').attr('class','small-label').attr('text-anchor','middle').attr('y',-11).text('Selected month');
 const wheelRead=center.selectAll('.wheel-center-value').data(metrics).join('text').attr('class','wheel-center-value').attr('text-anchor','middle').attr('y',(m,i)=>14+i*19);
 wheel.append('text').attr('x',224).attr('y',12).attr('text-anchor','middle').attr('class','small-label').text('One seasonal cycle · clockwise ↻');
 const defs=wheel.append('defs');
 metrics.forEach((m,n)=>{
  const g=wheel.append('g').attr('transform','translate(442 '+(50+n*117)+')'),id='wheel-gradient-'+n;
  const gradient=defs.append('linearGradient').attr('id',id);
  for(const t of d3.range(0,1.001,.05))gradient.append('stop').attr('offset',t*100+'%').attr('stop-color',d3.interpolateLab(t<.5?m.negative:'#faf5e6',t<.5?'#faf5e6':m.positive)(t<.5?t*2:(t-.5)*2));
  g.append('rect').attr('width',15).attr('height',15).attr('y',-12).attr('rx',3).attr('fill',m.positive);
  g.append('text').attr('class','wheel-legend-title').attr('x',22).text(m.name);
  g.append('text').attr('class','small-label').attr('y',20).text(m.key==='tas'?'Cooler ← change vs early → warmer':m.key==='mrsos'?'Less water ← change → more water':'Less burned ← change → more burned');
  g.append('rect').attr('y',33).attr('width',227).attr('height',10).attr('rx',4).attr('fill','url(#'+id+')');
  const unit=m.key==='burntFractionAll'?'pp':m.unit;
  g.append('text').attr('class','small-label').attr('y',61).text('−'+precise(m.changeLimit));
  g.append('text').attr('class','small-label').attr('x',113.5).attr('text-anchor','middle').attr('y',61).text('0 '+unit);
  g.append('text').attr('class','small-label').attr('x',227).attr('text-anchor','end').attr('y',61).text('+'+precise(m.changeLimit));
  g.append('text').attr('class','small-label').attr('y',81).text(m.key==='burntFractionAll'?'Bar length = actual monthly burned %.':'Actual amounts: center and comparison chart.');
 });
 const burnKey=wheel.append('g').attr('class','burn-reference-legend').attr('transform','translate(442 384)').attr('aria-label','Burned vegetation: dashed outline is the early period; filled bar is the selected period.');
 burnKey.append('rect').attr('class','burn-key-early').attr('width',18).attr('height',14).attr('fill','none').attr('stroke','#86682f').attr('stroke-width',1.2).attr('stroke-dasharray','2 2');
 burnKey.append('text').attr('x',25).attr('y',11).attr('font-size',10.7).text('Dashed: early (1850–1869)');
 burnKey.append('rect').attr('class','burn-key-selected').attr('y',23).attr('width',18).attr('height',14).attr('stroke','#86682f').attr('stroke-width',.6);
 burnKey.append('text').attr('id','burn-selected-key').attr('x',25).attr('y',34).attr('font-size',10.7);
 wheel.append('text').attr('class','small-label').attr('x',442).attr('y',443).text('Shorter filled bar = less than early.');
 const compareRows=metrics.map((m,j)=>{
  const g=compare.append('g').attr('class','compare-row').attr('data-variable',m.key).attr('transform','translate(0 '+(48+j*74)+')');
  g.append('text').attr('x',8).attr('y',2).attr('font-size',13).attr('font-weight',750).text(m.name);
  g.append('text').attr('x',8).attr('y',21).attr('class','small-label').text(m.key==='burntFractionAll'?'percentage points':m.unit);
  g.append('text').attr('class','amount-label').attr('x',8).attr('y',34).attr('font-size',11);
  g.append('g').attr('class','axis').attr('transform','translate(0 13)').call(d3.axisBottom(m.changeScales[month]).ticks(4).tickSizeOuter(0));
  g.append('line').attr('class','early-zero').attr('y1',-9).attr('y2',13).attr('stroke','#8c9b7b').attr('stroke-dasharray','2 3');
  g.append('line').attr('class','comparison-link').attr('stroke',m.color).attr('stroke-width',3).attr('y1',0).attr('y2',0);
  g.append('circle').attr('class','early-dot').attr('r',5).attr('fill','#fffef6').attr('stroke',m.color).attr('stroke-width',1.8);
  g.append('circle').attr('class','current-dot').attr('r',5).attr('fill',m.color);
  g.append('text').attr('class','early-number').attr('font-size',12).attr('text-anchor','middle');
  g.append('text').attr('class','current-number').attr('font-size',12).attr('font-weight',750).attr('text-anchor','middle');
  g.append('text').attr('class','difference-number').attr('x',690).attr('text-anchor','end').attr('y',3).attr('font-size',11).attr('font-weight',650);
  return {m,g};
 });
 function period(){return periods[index];}
 function monthDescription(i){const m=period().months[i],r=ref.months[i];return months[i]+' · '+label(period())+'\nTemperature: '+fmt(m.tas)+'°C (early '+fmt(r.tas)+'°C)\nSurface soil water: '+fmt(m.mrsos)+' kg/m² (early '+fmt(r.mrsos)+')\nBurned vegetation: '+precise(m.burntFractionAll)+'% (early '+precise(r.burntFractionAll)+'%)';}
 function chooseMonth(i,announce=false){month=(i+12)%12;hideTip();renderSeason();if(announce)$('announcement').text(monthDescription(month));}
 hit.on('click',(e,i)=>chooseMonth(i,true)).on('pointermove',(e,i)=>showTip(e,monthDescription(i))).on('pointerleave',hideTip).on('focus',(e,i)=>showTip(e,monthDescription(i))).on('blur',hideTip).on('keydown',(e,i)=>{if(['Enter',' ','ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();chooseMonth(e.key==='ArrowLeft'?i-1:e.key==='ArrowRight'?i+1:e.key==='Home'?0:e.key==='End'?11:i,true);if(e.key.startsWith('Arrow')||e.key==='Home'||e.key==='End')hit.filter(j=>j===month).node().focus();}});
 $('previous-month').on('click',()=>chooseMonth(month-1,true));$('next-month').on('click',()=>chooseMonth(month+1,true));
 function renderSeason(){
  const m=period().months[month],r=ref.months[month];
  wheel.attr('data-selected-month',month+1).attr('data-period',index);wheel.select('title').text(monthDescription(month));
  highlight.attr('d',sector(month,73,180));focus.attr('d',sector(month,175,180));monthText.text(short[month].toUpperCase());
  wheelRead.text(v=>(v.key==='burntFractionAll'?precise(m[v.key]):fmt(m[v.key]))+' '+v.unit);
  for(const metric of metrics){const v=period().months;metric.marks.attr('data-value',i=>v[i][metric.key]);if(metric.key==='burntFractionAll')metric.marks.attr('d',i=>fireSector(i,fireRadius(v[i].burntFractionAll)));metric.marks.attr('fill',i=>metric.deltaColor(v[i][metric.key]-ref.months[i][metric.key])).attr('data-change',i=>v[i][metric.key]-ref.months[i][metric.key]);}
  hit.attr('aria-label',i=>monthDescription(i)).attr('aria-pressed',i=>String(i===month));$('month-label').text(months[month]);
  $('tas-value').text(fmt(m.tas)+'°C');$('water-value').text(fmt(m.mrsos)+' kg/m²');$('fire-value').text(precise(m.burntFractionAll)+'%');
  $('tas-change').text(signed(m.tas-r.tas,1)+'°C vs early '+short[month]);$('water-change').text(signed(m.mrsos-r.mrsos,1)+' kg/m² vs early '+short[month]);$('fire-change').text((m.burntFractionAll-r.burntFractionAll>0?'+':'')+precise(m.burntFractionAll-r.burntFractionAll)+' percentage points vs early '+short[month]);
  const hottest=period().months.reduce((best,x)=>x.tas>best.tas?x:best),driest=period().months.reduce((best,x)=>x.mrsos<best.mrsos?x:best),mostBurned=period().months.reduce((best,x)=>x.burntFractionAll>best.burntFractionAll?x:best);
  const noFire=period().months.every(x=>x.burntFractionAll===0);
  $('process-note').text('Warmest month: '+short[hottest.month-1]+'. Lowest surface soil water: '+short[driest.month-1]+(noFire?'. No burning is reported in this period.':'. Highest modelled burned fraction: '+short[mostBurned.month-1]+'.')+' These seasonal patterns may coincide; they do not prove one causes another.');
  $('fire-warning').property('hidden',!noFire).text('The model reports zero burned vegetation for this period. Zero bars reflect the data; they do not establish an absence of real-world fire risk.');
  burnKey.select('.burn-key-selected').attr('fill',metrics[2].deltaColor(m.burntFractionAll-r.burntFractionAll));
  $('burn-selected-key').text('Filled: selected ('+label(period())+')');
  $('compare-title').text(months[month]+': change since early '+months[month]);compare.attr('data-selected-month',month+1);compare.select('title').text(monthDescription(month));
  for(const {m:metric,g} of compareRows){const a=r[metric.key],b=m[metric.key],delta=b-a,axis=metric.changeScales[month],x0=axis(0),x1=axis(delta),close=Math.abs(x0-x1)<65;
   const number=v=>metric.key==='burntFractionAll'?precise(v):fmt(v,1),change=v=>signedPrecise(v);
   g.select('.axis').call(d3.axisBottom(axis).ticks(4).tickFormat(v=>Math.abs(v)<.1?precise(v):fmt(v,Math.abs(axis.domain()[1])<1?2:1)).tickSizeOuter(0));
   g.select('.early-zero').attr('x1',x0).attr('x2',x0);
   g.select('.comparison-link').attr('x1',x0).attr('x2',x1);
   g.select('.early-dot').attr('cx',x0).attr('data-value',a).attr('data-delta',0);
   g.select('.current-dot').attr('cx',x1).attr('data-value',b).attr('data-delta',delta);
   g.select('.early-number').attr('x',x0).attr('y',close?-31:-14).text('0 · early');
   g.select('.current-number').attr('x',x1).attr('y',-14).text(change(delta));
   g.select('.amount-label').text(number(a)+' → '+number(b)+(metric.key==='burntFractionAll'?'%':''));
   g.select('.difference-number').text(change(delta)+(metric.key==='burntFractionAll'?' pp':metric.key==='tas'?'°C':' kg/m²'));
  }
 }

 function renderPeriod(){
  hideTip();$('period-label').text(label(period()));$('period').property('value',index).attr('aria-valuetext',label(period()));
  d3.selectAll('button[data-period]').attr('aria-pressed',function(){return String(+this.dataset.period===index);});
  renderSeason();window.CO2Context?.setWindow(period().start,period().end);
  $('climate-selection-summary').text('Statewide annual means, '+label(period())+' versus 1850–1869: temperature '+signed(period().annual.tas-ref.annual.tas,2)+'°C; surface soil water '+signed(period().annual.mrsos-ref.annual.mrsos,2)+' kg/m²; modelled burned fraction '+signedPrecise(period().annual.burntFractionAll-ref.annual.burntFractionAll)+' percentage points. These indicators do not move together in every month. A place you care about can face warming even when one modelled impact declines.');
  updatePlayback();
 }
 function updatePlayback(){$('play').text(playing?'Ⅱ Pause history':index===lastIndex?'↻ Play history':'▶ Play history').attr('aria-pressed',String(playing));$('playback-note').text('The slider updates the wheel, dumbbells and highlighted CO₂ window. '+fmt(1/rate,2)+' seconds per one-year shift of the twenty-year window.');}
 function pause(){playing=false;if(timer)timer.stop();timer=null;updatePlayback();}
 function startTimer(){if(timer)timer.stop();timer=d3.interval(()=>{if(index>=lastIndex){pause();return;}index++;renderPeriod();if(index===lastIndex)pause();},1000/rate);}
 function setIndex(i){pause();index=clamp(Math.round(i),0,lastIndex);renderPeriod();}
 $('play').on('click',()=>{if(playing){pause();return;}if(index===lastIndex){index=0;renderPeriod();}playing=true;updatePlayback();startTimer();});
 $('speed').on('change',e=>{rate=+e.currentTarget.value;if(playing)startTimer();updatePlayback();});
 d3.selectAll('button[data-period]').on('click',function(){setIndex(+this.dataset.period);});
 $('period').on('input',e=>setIndex(+e.currentTarget.value));
 document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});window.addEventListener('pagehide',pause);document.addEventListener('keydown',e=>{if(e.key==='Escape'){pause();hideTip();}});
 $('status').property('hidden',true);$('explorer').property('hidden',false);renderPeriod();
}catch(error){if(timer)timer.stop();$('status').property('hidden',false).classed('error',true).text(error.message+' No substitute values have been displayed.');console.error(error);}
})();
