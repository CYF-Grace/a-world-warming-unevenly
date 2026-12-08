/* Global annual CO2 context. Period shading is a view of years, not a causal fit. */
window.CO2Context=(()=>{
 'use strict';
 const root=document.querySelector('[data-co2-series]');
 if(!root)return null;
 const svg=d3.select(root.querySelector('svg')),q=s=>root.querySelector(s),seriesKey=root.dataset.co2Series;
 const initial={historical:{start:1995,end:2014,reference:[1850,1869]},ssp585:{start:2081,end:2100,reference:[2015,2034]},observed:{start:2015,end:2024,reference:[2002,2011]}}[seriesKey];
 let state={...initial},data,rows,selectedYear,x,y,band,outline,dot,guide,observer;
 const fmt=n=>d3.format(',.2f')(n),accent=getComputedStyle(document.body).getPropertyValue('--accent').trim()||'#55705c';
 const isScenario=seriesKey==='ssp585',clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function inspect(year){
  selectedYear=clamp(Math.round(year),rows[0].year,rows.at(-1).year);
  const row=rows[selectedYear-rows[0].year];
  dot.attr('cx',x(row.year)).attr('cy',y(row.ppm));guide.attr('x1',x(row.year)).attr('x2',x(row.year));
  const text=row.year+' · '+fmt(row.ppm)+' ppm'+(Number.isFinite(row.uncertainty)?' · NOAA reported annual uncertainty: ±'+fmt(row.uncertainty)+' ppm':'')+(isScenario?' · SSP5-8.5 scenario, not an observation.':seriesKey==='observed'?' · NOAA global annual observation.':' · Historical global concentration context.');
  q('[data-co2-inspect]').textContent=text;
  svg.attr('aria-label',text+' Use left/right arrows to inspect other years.');
 }
 function update(){
  if(!rows||!x)return;
  const mean=(a,b)=>d3.mean(rows.filter(r=>r.year>=a&&r.year<=b),r=>r.ppm);
  const [a,b]=state.reference;
  // Half-year edges show whole calendar years, with the range clipped to available data.
  band.attr('x',x(state.start-.5)).attr('width',Math.max(0,x(state.end+.5)-x(state.start-.5)));
  outline.attr('x',x(a-.5)).attr('width',Math.max(0,x(b+.5)-x(a-.5)));
  q('[data-co2-early]').textContent=fmt(mean(a,b))+' ppm';q('[data-co2-selected]').textContent=fmt(mean(state.start,state.end))+' ppm';
  q('[data-co2-selected-label]').textContent='Selected · '+state.start+'–'+state.end;
  q('[data-co2-window]').textContent='Early: '+a+'–'+b+'. Period means average annual concentrations. The slider changes the comparison window; it does not change the global trajectory.';
  svg.attr('data-window',state.start+'–'+state.end).attr('data-series',seriesKey);
  inspect(selectedYear??rows.at(-1).year);
 }
 function draw(){
  const w=Math.max(330,Math.round(svg.node().parentElement.clientWidth)-4),h=w<600?250:260,m={left:58,right:24,top:28,bottom:45};
  svg.selectAll('*').remove();svg.attr('viewBox','0 0 '+w+' '+h).attr('data-renderer','D3 '+d3.version);
  svg.append('title').text('Annual global atmospheric CO₂ concentration · '+(isScenario?'SSP5-8.5 scenario':seriesKey==='observed'?'NOAA observations':'historical context'));
  x=d3.scaleLinear([rows[0].year-.5,rows.at(-1).year+.5],[m.left,w-m.right]);
  const ext=d3.extent(rows,r=>r.ppm),padding=Math.max(4,(ext[1]-ext[0])*.1);
  y=d3.scaleLinear([ext[0]-padding,ext[1]+padding],[h-m.bottom,m.top]).nice(4);
  band=svg.append('rect').attr('class','co2-selected-band').attr('y',m.top).attr('height',h-m.bottom-m.top).attr('fill',accent).attr('fill-opacity',.1);
  outline=svg.append('rect').attr('class','co2-reference-band').attr('y',m.top).attr('height',h-m.bottom-m.top).attr('fill','none').attr('stroke','#47765a').attr('stroke-dasharray','4 3');
  svg.append('g').selectAll('line').data(y.ticks(4)).join('line').attr('x1',m.left).attr('x2',w-m.right).attr('y1',y).attr('y2',y).attr('stroke','#e0e5e0').attr('stroke-dasharray','3 4');
  const ticks=x.ticks(w<500?4:8).map(Math.round).filter((d,i,a)=>a.indexOf(d)===i&&d>=rows[0].year&&d<=rows.at(-1).year);
  svg.append('g').attr('class','co2-x-axis').attr('transform','translate(0,'+(h-m.bottom)+')').call(d3.axisBottom(x).tickValues(ticks).tickFormat(d3.format('d')).tickSizeOuter(0));
  svg.append('g').attr('class','co2-y-axis').attr('transform','translate('+m.left+',0)').call(d3.axisLeft(y).ticks(4).tickFormat(d3.format(',d')).tickSizeOuter(0));
  svg.append('text').attr('x',m.left).attr('y',15).attr('font-size',12).attr('font-weight',650).attr('fill','#37473d').text('Global atmospheric CO₂ · ppm');
  svg.append('text').attr('x',w-m.right).attr('y',h-6).attr('text-anchor','end').attr('font-size',12).attr('fill','#57665e').text(isScenario?'Scenario year':'Year');
  svg.append('path').datum(rows).attr('class','co2-line').attr('d',d3.line().x(r=>x(r.year)).y(r=>y(r.ppm))).attr('fill','none').attr('stroke',accent).attr('stroke-width',2.8).attr('stroke-dasharray',null);
  guide=svg.append('line').attr('y1',m.top).attr('y2',h-m.bottom).attr('stroke','#6b796f').attr('stroke-dasharray','3 4');
  dot=svg.append('circle').attr('r',4.5).attr('fill',accent).attr('stroke','white').attr('stroke-width',1.5);
  svg.append('rect').attr('x',m.left).attr('y',m.top).attr('width',w-m.left-m.right).attr('height',h-m.top-m.bottom).attr('fill','transparent').on('pointermove',e=>inspect(x.invert(d3.pointer(e,svg.node())[0]))).on('click',e=>inspect(x.invert(d3.pointer(e,svg.node())[0])));
  update();
 }
 const ready=(async()=>{try{
  const response=await fetch('./co2-context-data.json');if(!response.ok)throw Error('The concentration data could not load. Refresh or use Live Server.');data=await response.json();
  rows=data.series?.[seriesKey];if(data.units!=='ppm'||!rows?.length||rows.some((r,i)=>!Number.isFinite(r.ppm)||r.ppm<0||(i&&r.year!==rows[i-1].year+1)))throw Error('The concentration series is incomplete.');
  const source=data.sources[seriesKey],p=q('[data-co2-source]');p.replaceChildren(document.createTextNode('Source: '));const a=document.createElement('a');a.href=source.url;a.target='_blank';a.rel='noopener';a.textContent=seriesKey==='observed'?'NOAA GML · global marine-surface annual means':'ISIMIP3b / SEIB-DGVM · '+(isScenario?'SSP5-8.5 (Meinshausen et al., 2020)':'historical annual concentrations');p.append(a,document.createTextNode('. Global atmospheric concentration, not a local emissions total. '+(seriesKey==='observed'?'Observations for 2002–2024.':'Separately sourced context; not verified as the exact CESM2 forcing-file version.')));
  selectedYear=rows.at(-1).year;draw();svg.on('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();inspect(e.key==='Home'?rows[0].year:e.key==='End'?rows.at(-1).year:selectedYear+(e.key==='ArrowRight'?1:-1));}});
  let previous=Math.round(svg.node().parentElement.clientWidth);observer=new ResizeObserver(entries=>{const now=Math.round(entries[0].contentRect.width);if(now!==previous&&now>0){previous=now;draw();}});observer.observe(svg.node().parentElement);
 }catch(error){const p=q('[data-co2-error]');p.hidden=false;p.textContent=error.message+' No replacement values are shown.';q('[data-co2-early]').textContent='Unavailable';q('[data-co2-selected]').textContent='Unavailable';console.error(error);}})();
 return {ready,setWindow(start,end){state.start=start;state.end=end;update();}};
})();
