/* D3 paired maps only. The color scale is fixed over all ten-year windows. */
(async()=>{
 'use strict';
 const $=id=>d3.select('#'+id),fmt=(n,p=1)=>Number.isFinite(n)?d3.format(',.'+p+'f')(n):'Not resolved',clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const tip=$('tooltip');let timer=null;
 function hideTip(){tip.property('hidden',true);}
 function showTip(e,text){tip.text(text).property('hidden',false);const b=e.currentTarget.getBoundingClientRect(),x=e.type==='focus'?b.left:e.clientX,y=e.type==='focus'?b.bottom:e.clientY;tip.style('left',clamp(x+12,8,Math.max(8,innerWidth-tip.node().offsetWidth-8))+'px').style('top',clamp(y+12,8,Math.max(8,innerHeight-tip.node().offsetHeight-8))+'px');}
 try{
  const response=await fetch('./india-fire-data.json');if(!response.ok)throw Error('India’s recorded forest-burning data could not load. Refresh or use Live Server.');const data=await response.json();
  if(data.schema!=='india-heat-fire-v1'||data.years?.length!==23||data.regions?.length!==35)throw Error('Use the matching India forest-burning data.');
  for(const record of [...data.regions,data.national])if(record.forest_burned_km2?.length!==23||record.forest_burned_km2.some(r=>r.length!==12||r.some(v=>!Number.isFinite(v)||v<0)))throw Error('Incomplete recorded forest-burning values.');
  let index=13,selected=null;
  const label=i=>(2002+i)+'–'+(2011+i),annualFire=(record,i)=>d3.mean(record.forest_burned_km2.slice(i,i+10).map(row=>d3.sum(row)));
  const maxBurn=d3.max(data.regions,r=>d3.max(d3.range(14),i=>annualFire(r,i)))||1;
  const fireColor=d3.scaleSequentialSqrt([0,maxBurn],d3.interpolateRgbBasis(['#fff4de','#ed9c3c','#b62e23']));
  const geometry=g=>{const poly=rs=>rs.map((r,i)=>{const a=d3.sum(r.slice(0,-1),(p,j)=>p[0]*r[j+1][1]-r[j+1][0]*p[1]);return (i===0?a>0:a<0)?r.slice().reverse():r;});return g.type==='Polygon'?{type:g.type,coordinates:poly(g.coordinates)}:{type:g.type,coordinates:g.coordinates.map(poly)};};
  const shapes=data.regions.map(r=>geometry(r.geometry)),projection=d3.geoMercator().fitExtent([[15,15],[505,455]],{type:'GeometryCollection',geometries:shapes}),path=d3.geoPath(projection);
  const maps=[{svg:$('early-map'),period:()=>0},{svg:$('selected-map'),period:()=>index}];
  function description(r,i){const a=annualFire(r,0),b=annualFire(r,i);return r.name+' · '+label(i)+'\nRecorded forest area burned: '+fmt(b,1)+' km²/year\nChange from 2002–2011: '+(b-a>0?'+':'')+fmt(b-a,1)+' km²/year\nAbsolute area, not a per-forest-area risk score. Select to highlight on both maps; select again to clear.';}
  function choose(e,r,map){pause();selected=selected===r.id?null:r.id;render();showTip(e,description(r,map.period()));$('announcement').text(selected===null?'Region highlight cleared.':r.name+' highlighted on both maps.');}
  for(const map of maps){
   map.svg.attr('data-renderer','D3 '+d3.version);
   map.marks=map.svg.append('g').selectAll('path').data(data.regions).join('path').attr('class','region').attr('d',r=>path(shapes[r.id])).attr('stroke','none').attr('tabindex',0).attr('role','button').attr('data-region',r=>r.id)
    .on('pointermove',(e,r)=>showTip(e,description(r,map.period()))).on('pointerleave',hideTip).on('focus',(e,r)=>showTip(e,description(r,map.period()))).on('blur',hideTip)
    .on('click',(e,r)=>choose(e,r,map)).on('keydown',(e,r)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(e,r,map);}});
   map.outline=map.svg.append('path').attr('class','selected-outline').attr('fill','none').attr('stroke','#593e2c').attr('stroke-width',2.3).attr('pointer-events','none');
  }
  function render(){hideTip();$('period-label').text(label(index));$('period').property('value',index).attr('aria-valuetext',label(index));d3.selectAll('[data-window]').attr('aria-pressed',function(){return String(+this.dataset.window===index);});
   for(const map of maps){map.svg.attr('data-period',map.period());map.marks.attr('fill',r=>fireColor(annualFire(r,map.period()))).attr('aria-pressed',r=>String(r.id===selected)).attr('aria-label',r=>description(r,map.period()));map.outline.attr('d',selected===null?null:path(shapes[selected]));}
   $('selected-map-period').text(label(index));$('map-total-early').text(fmt(annualFire(data.national,0))+' km²/year');$('map-total-selected').text(fmt(annualFire(data.national,index))+' km²/year');
   window.CO2Context?.setWindow(2002+index,2011+index);
  }
  function pause(){if(timer)timer.stop();timer=null;$('play-periods').text('▶ Play periods').attr('aria-pressed','false');}
  function setIndex(i){pause();index=clamp(Math.round(i),0,13);render();}
  $('period').on('input',e=>setIndex(+e.currentTarget.value));d3.selectAll('[data-window]').on('click',function(){setIndex(+this.dataset.window);});
  $('play-periods').on('click',()=>{if(timer){pause();return;}if(index===13)index=0;render();$('play-periods').text('Ⅱ Pause periods').attr('aria-pressed','true');timer=d3.interval(()=>{if(index>=13){pause();return;}index++;render();if(index===13)pause();},1000);});
  d3.select('.legend-gradient').style('background','linear-gradient(to right,'+d3.range(17).map(i=>fireColor(i/16*maxBurn)+' '+i/16*100+'%').join(',')+')');$('fire-legend-low').text('0');$('fire-legend-high').text(fmt(maxBurn)+' km²/year');
  $('status').property('hidden',true);$('explorer').property('hidden',false);render();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});window.addEventListener('pagehide',pause);document.addEventListener('keydown',e=>{if(e.key==='Escape'){pause();hideTip();}});
 }catch(error){if(timer)timer.stop();$('status').property('hidden',false).classed('error',true).text(error.message+' No substitute values have been displayed.');console.error(error);}
})();
