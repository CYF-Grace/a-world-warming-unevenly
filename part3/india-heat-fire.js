/* D3 views of observed temperature reconstructions and satellite forest burning. */
(async()=>{
 'use strict';
 const $=id=>d3.select('#'+id),fmt=(n,p=1)=>Number.isFinite(n)?d3.format(',.'+p+'f')(n):'Not resolved',signed=(n,p=2)=>Number.isFinite(n)?(n>0?'+':'')+fmt(n,p):'Not resolved';
 const months=['January','February','March','April','May','June','July','August','September','October','November','December'],short=months.map(s=>s.slice(0,3));
 let monthTimer=null,periodTimer=null;
 try{
  const response=await fetch('./india-data.json');if(!response.ok)throw Error('Could not load india-data.json. Use Live Server.');const data=await response.json();
  if(data.schema!=='india-heat-fire-v1'||data.years.length!==23||data.regions.length!==35)throw Error('Use the matching India heat-and-fire data file.');
  let index=13,month=3,selected=null;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),tip=$('story-tooltip');
  const label=i=>(2002+i)+'–'+(2011+i),current=()=>selected===null?data.national:data.regions[selected];
  const mean=rows=>d3.mean(rows),finite=n=>typeof n==='number'&&Number.isFinite(n);
  const monthMean=(rows,i)=>d3.range(12).map(m=>{const values=rows.slice(i,i+10).map(y=>y[m]);return values.every(finite)?mean(values):null;});
  const days=y=>[31,(y%4===0&&(y%100!==0||y%400===0))?29:28,31,30,31,30,31,31,30,31,30,31];
  const annualTemp=(record,i)=>mean(record.temperature.slice(i,i+10).map((row,j)=>{if(!row.every(finite))return NaN;const d=days(2002+i+j);return d3.sum(row,(v,m)=>v*d[m])/d3.sum(d);}));
  const annualFire=(record,i)=>mean(record.forest_burned_km2.slice(i,i+10).map(row=>d3.sum(row)));
  function hideTip(){tip.property('hidden',true);}
  function showTip(e,text){tip.text(text).property('hidden',false);const r=e.currentTarget.getBoundingClientRect(),x=e.clientX??r.left,y=e.clientY??r.top;tip.style('left',clamp(x+12,6,Math.max(6,innerWidth-tip.node().offsetWidth-6))+'px').style('top',clamp(y+12,6,Math.max(6,innerHeight-tip.node().offsetHeight-6))+'px');}
  function announce(s){$('announcement').text(s);}
  function pauseMonths(){if(monthTimer)monthTimer.stop();monthTimer=null;$('play-months').text('▶ Play months').attr('aria-pressed','false');}
  function pausePeriods(){if(periodTimer)periodTimer.stop();periodTimer=null;$('play-periods').text('▶ Play periods').attr('aria-pressed','false');}
  const maxBurn=d3.max(data.regions,r=>d3.max(d3.range(14),i=>annualFire(r,i)))||1;
  const fireColor=d3.scaleSequentialSqrt([0,maxBurn],d3.interpolateRgbBasis(['#fff4de','#ed9c3c','#b62e23']));
  const geometry=g=>{const poly=rs=>rs.map((r,i)=>{const a=d3.sum(r.slice(0,-1),(p,j)=>p[0]*r[j+1][1]-r[j+1][0]*p[1]);return (i===0?a>0:a<0)?r.slice().reverse():r;});return g.type==='Polygon'?{type:g.type,coordinates:poly(g.coordinates)}:{type:g.type,coordinates:g.coordinates.map(poly)};};
  const shapes=data.regions.map(r=>geometry(r.geometry));
  const projection=d3.geoMercator().fitExtent([[15,15],[505,455]],{type:'GeometryCollection',geometries:shapes}),path=d3.geoPath(projection);
  const maps=[{svg:$('early-map'),period:()=>0},{svg:$('selected-map'),period:()=>index}];
  for(const map of maps){
   map.svg.attr('data-renderer','D3 '+d3.version);
   map.marks=map.svg.append('g').selectAll('path').data(data.regions).join('path').attr('class','region').attr('d',r=>path(shapes[r.id])).attr('stroke','none').attr('tabindex',0).attr('role','button').attr('data-region',r=>r.id)
    .on('pointermove',(e,r)=>showTip(e,placeDescription(r,map.period()))).on('pointerleave',hideTip).on('focus',(e,r)=>showTip(e,placeDescription(r,map.period()))).on('blur',hideTip)
    .on('click',(e,r)=>chooseRegion(r.id)).on('keydown',(e,r)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();chooseRegion(r.id);}});
   map.outline=map.svg.append('path').attr('class','selected-outline').attr('fill','none').attr('stroke','#c58c18').attr('stroke-width',2.3).attr('pointer-events','none');
  }
  function placeDescription(r,i){return r.name+' · '+label(i)+'\nForest area burned: '+fmt(annualFire(r,i),1)+' km²/year\nAnnual mean temperature: '+fmt(annualTemp(r,i),2)+'°C\nClick to explore this region’s seasonal cycle.';}
  function chooseRegion(id){pauseMonths();pausePeriods();selected=id;hideTip();render();announce(data.regions[id].name+' selected on both maps and the seasonal chart.');}
  function renderMaps(){
   for(const map of maps){map.svg.attr('data-period',map.period());map.marks.attr('fill',r=>fireColor(annualFire(r,map.period()))).attr('aria-pressed',r=>String(r.id===selected)).attr('aria-label',r=>placeDescription(r,map.period()));map.outline.attr('d',selected===null?null:path(shapes[selected]));}
   $('selected-map-period').text(label(index));$('clear-region').property('hidden',selected===null);
   const record=current(),name=selected===null?'India overall':record.name,a=annualFire(record,0),b=annualFire(record,index),ta=annualTemp(record,0),tb=annualTemp(record,index);
   $('place-name').text(name);$('place-fire').text(fmt(a)+' → '+fmt(b)+' km²/year');$('place-heat').text(fmt(ta,2)+' → '+fmt(tb,2)+'°C');
   $('place-summary').text('Compared with 2002–2011: '+signed(b-a,1)+' km²/year of recorded forest burning; '+signed(tb-ta,2)+'°C in annual mean temperature. These are changes in measured indicators, not a causal attribution or an overall risk score.');
   $('scope-name').text(name);$('map-total-early').text(fmt(annualFire(data.national,0))+' km²/year');$('map-total-selected').text(fmt(annualFire(data.national,index))+' km²/year');
  }
  const phase=$('phase-chart');
  function renderPhase(){
   phase.selectAll('*').remove();phase.attr('data-renderer','D3 '+d3.version).attr('data-period',index).attr('data-region',selected===null?'India':selected);
   const record=current(),temp=monthMean(record.temperature,index),earlyTemp=monthMean(record.temperature,0),burn=monthMean(record.forest_burned_km2,index),earlyBurn=monthMean(record.forest_burned_km2,0);
   $('month-label').text(months[month]);$('month').property('value',month);$('month-temperature').text(fmt(temp[month],1)+'°C');$('month-fire').text(fmt(burn[month],1)+' km²');
   $('month-comparison').text(months[month]+' · '+label(index)+' vs 2002–2011: temperature '+signed(finite(temp[month])&&finite(earlyTemp[month])?temp[month]-earlyTemp[month]:NaN,2)+'°C; recorded forest area burned '+signed(burn[month]-earlyBurn[month],1)+' km².');
   if(!temp.every(finite)||!earlyTemp.every(finite)){phase.append('text').attr('x',45).attr('y',100).text('Temperature is not resolved for this island region.');phase.append('text').attr('x',45).attr('y',130).text('Forest-burning values remain available beside the plot.');return;}
   const allT=d3.range(14).flatMap(i=>monthMean(record.temperature,i)).filter(finite),allB=d3.range(14).flatMap(i=>monthMean(record.forest_burned_km2,i)),x=d3.scaleLinear().domain(d3.extent(allT)).nice().range([80,620]),y=d3.scaleLinear().domain([0,(d3.max(allB)||1)*1.05]).nice().range([335,35]);
   phase.append('g').attr('class','axis').attr('transform','translate(0,335)').call(d3.axisBottom(x).ticks(6));phase.append('g').attr('class','axis').attr('transform','translate(80,0)').call(d3.axisLeft(y).ticks(5));
   phase.append('text').attr('x',350).attr('y',395).attr('text-anchor','middle').attr('class','temperature-axis-title').text('Monthly mean temperature · °C');phase.append('text').attr('x',80).attr('y',18).attr('font-size',12).attr('class','fire-axis-title').text('Forest area burned · km² per calendar month');
   const line=d3.line().x(d=>x(d.t)).y(d=>y(d.b)),rows=temp.map((t,m)=>({m,t,b:burn[m]})),old=earlyTemp.map((t,m)=>({m,t,b:earlyBurn[m]}));
   phase.append('path').datum([...old,old[0]]).attr('class','early-cycle').attr('d',line).attr('fill','none').attr('stroke','#7f8c84').attr('stroke-width',1.8).attr('stroke-dasharray','5 4');
   phase.append('path').datum([...rows,rows[0]]).attr('class','selected-cycle').attr('d',line).attr('fill','none').attr('stroke','#b43f2f').attr('stroke-width',2.6);
   const defs=phase.append('defs');defs.append('marker').attr('id','month-arrow').attr('viewBox','0 -4 8 8').attr('refX',7).attr('refY',0).attr('markerWidth',7).attr('markerHeight',7).attr('orient','auto').append('path').attr('d','M0,-3L7,0L0,3').attr('fill','#b98417');
   const prev=rows[(month+11)%12],now=rows[month];phase.append('line').attr('x1',x(prev.t)).attr('y1',y(prev.b)).attr('x2',x(now.t)).attr('y2',y(now.b)).attr('stroke','#bd8a24').attr('stroke-width',3).attr('marker-end','url(#month-arrow)');
   phase.append('g').selectAll('circle').data(rows).join('circle').attr('class','month-point').attr('cx',d=>x(d.t)).attr('cy',d=>y(d.b)).attr('r',d=>d.m===month?7:4).attr('fill',d=>d.m===month?'#d08c1d':'#b43f2f').attr('stroke',d=>d.m===month?'#6d3913':'white').attr('stroke-width',d=>d.m===month?2.5:1.2).attr('data-month',d=>d.m).attr('tabindex',0).attr('role','button').attr('aria-label',d=>months[d.m]+': '+fmt(d.t,1)+'°C, '+fmt(d.b,1)+' km² burned forest')
    .on('click',(e,d)=>{pauseMonths();month=d.m;renderPhase();}).on('keydown',(e,d)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pauseMonths();month=d.m;renderPhase();}}).on('pointermove',(e,d)=>showTip(e,months[d.m]+' · '+label(index)+'\n'+fmt(d.t,1)+'°C · '+fmt(d.b,1)+' km² burned forest')).on('pointerleave',hideTip).on('focus',(e,d)=>showTip(e,months[d.m]+' · '+label(index)+'\n'+fmt(d.t,1)+'°C · '+fmt(d.b,1)+' km² burned forest')).on('blur',hideTip);
   phase.append('g').selectAll('text').data(rows.filter(d=>d.m===month||d.m===0||d.m===d3.greatestIndex(burn,v=>v))).join('text').attr('x',d=>x(d.t)+7).attr('y',d=>y(d.b)-7).attr('font-size',11).attr('font-weight',d=>d.m===month?750:400).text(d=>short[d.m]);
  }
  function render(){hideTip();$('period-label').text(label(index));$('period').property('value',index);d3.selectAll('[data-window]').attr('aria-pressed',function(){return String(+this.dataset.window===index);});renderMaps();renderPhase();}
  function setIndex(i){pauseMonths();pausePeriods();index=clamp(i,0,13);render();}
  $('period').on('input',e=>setIndex(+e.currentTarget.value));d3.selectAll('[data-window]').on('click',function(){setIndex(+this.dataset.window);});
  $('month').on('input',e=>{pauseMonths();month=+e.currentTarget.value;renderPhase();});
  $('play-months').on('click',()=>{if(monthTimer){pauseMonths();return;}pausePeriods();month=0;renderPhase();$('play-months').text('Ⅱ Pause months').attr('aria-pressed','true');monthTimer=d3.interval(()=>{month++;if(month>11){pauseMonths();return;}renderPhase();},800);});
  $('play-periods').on('click',()=>{if(periodTimer){pausePeriods();return;}pauseMonths();if(index===13)index=0;render();$('play-periods').text('Ⅱ Pause periods').attr('aria-pressed','true');periodTimer=d3.interval(()=>{if(index>=13){pausePeriods();return;}index++;render();},1000);});
  $('clear-region').on('click',()=>{selected=null;pauseMonths();pausePeriods();render();});
  const e=data.emissions.at(-1);$('co2-year').text(e.year);$('co2-total').text(fmt(e.co2_mt)+' million tonnes CO₂');$('co2-percap').text(fmt(e.co2_per_capita,2));
  const spark=$('co2-spark'),sx=d3.scaleLinear(d3.extent(data.emissions,d=>d.year),[83,925]),sy=d3.scaleLinear().domain([0,d3.max(data.emissions,d=>d.co2_mt)]).nice().range([222,32]);
  spark.append('g').attr('class','emissions-grid').selectAll('line').data(sy.ticks(4)).join('line').attr('x1',83).attr('x2',925).attr('y1',sy).attr('y2',sy).attr('stroke','#e2e3df').attr('stroke-dasharray','3 4');
  spark.append('g').attr('class','axis emissions-x-axis').attr('transform','translate(0,222)').call(d3.axisBottom(sx).tickValues([2002,2006,2010,2014,2018,2022,2024]).tickFormat(d3.format('d')).tickSizeOuter(0));
  spark.append('g').attr('class','axis emissions-y-axis').attr('transform','translate(83,0)').call(d3.axisLeft(sy).ticks(4).tickFormat(d3.format(',d')).tickSizeOuter(0));
  spark.append('text').attr('x',83).attr('y',17).attr('font-size',13).attr('font-weight',650).text('Million tonnes CO₂ / year');
  spark.append('text').attr('x',925).attr('y',268).attr('text-anchor','end').attr('font-size',13).text('Inventory year');
  spark.append('path').datum(data.emissions).attr('class','emissions-line').attr('d',d3.line().x(d=>sx(d.year)).y(d=>sy(d.co2_mt))).attr('fill','none').attr('stroke','#434c4f').attr('stroke-width',2.8);
  const emissionCursor=spark.append('line').attr('y1',32).attr('y2',222).attr('stroke','#8a9290').attr('stroke-dasharray','3 4'),emissionDot=spark.append('circle').attr('r',5).attr('fill','#434c4f').attr('stroke','white').attr('stroke-width',1.5);
  let emissionIndex=data.emissions.length-1;
  function inspectEmission(i){emissionIndex=clamp(i,0,data.emissions.length-1);const d=data.emissions[emissionIndex];emissionCursor.attr('x1',sx(d.year)).attr('x2',sx(d.year));emissionDot.attr('cx',sx(d.year)).attr('cy',sy(d.co2_mt));$('emissions-readout').text(d.year+': '+fmt(d.co2_mt,1)+' million tonnes CO₂; '+fmt(d.co2_per_capita,2)+' tonnes per person. Hover the line or use left/right arrow keys.');spark.attr('aria-label','India emissions in '+d.year+': '+fmt(d.co2_mt,1)+' million tonnes CO₂. Arrow keys change the selected year.');}
  spark.append('rect').attr('x',83).attr('y',32).attr('width',842).attr('height',190).attr('fill','transparent').on('pointermove',event=>{const x=d3.pointer(event,spark.node())[0];inspectEmission(Math.round(sx.invert(x))-2002);}).on('click',event=>{const x=d3.pointer(event,spark.node())[0];inspectEmission(Math.round(sx.invert(x))-2002);});
  spark.on('keydown',event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();inspectEmission(event.key==='Home'?0:event.key==='End'?data.emissions.length-1:emissionIndex+(event.key==='ArrowRight'?1:-1));}});inspectEmission(emissionIndex);
  d3.select('.legend-gradient').style('background','linear-gradient(to right,'+d3.range(17).map(i=>fireColor(i/16*maxBurn)+' '+i/16*100+'%').join(',')+')');
  $('fire-legend-low').text('0');$('fire-legend-high').text(fmt(maxBurn)+' km²/year');
  $('data-download').attr('href','./india-data.json');$('status').property('hidden',true);$('explorer').property('hidden',false);render();
  document.addEventListener('visibilitychange',()=>{if(document.hidden){pauseMonths();pausePeriods();}});window.addEventListener('pagehide',()=>{pauseMonths();pausePeriods();});
 }catch(error){if(monthTimer)monthTimer.stop();if(periodTimer)periodTimer.stop();$('status').property('hidden',false).classed('status-error',true).text(error.message+' No substitute values have been displayed.');console.error(error);}
})();
