/* National process view only. All retained numbers are unchanged national model data. */
(async()=>{
 'use strict';
 const $=id=>d3.select('#'+id),months=['January','February','March','April','May','June','July','August','September','October','November','December'],clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const fmt=(v,p=2)=>d3.format(',.'+p+'f')(v),tip=$('tooltip');let timer=null;
 function hideTip(){tip.property('hidden',true);}
 function showTip(e,text){tip.text(text).property('hidden',false);const b=e.currentTarget.getBoundingClientRect(),x=e.type==='focus'?b.left:e.clientX,y=e.type==='focus'?b.bottom:e.clientY;tip.style('left',clamp(x+12,8,Math.max(8,innerWidth-tip.node().offsetWidth-8))+'px').style('top',clamp(y+12,8,Math.max(8,innerHeight-tip.node().offsetHeight-8))+'px');}
 try{
  const response=await fetch('./brazil-process-data.json');if(!response.ok)throw Error('Brazil’s regional data could not load. Refresh or use Live Server.');const data=await response.json(),periods=data.periods;
  if(data.scenario!=='ssp585'||periods?.length!==67||data.context_temperature?.months?.length!==67)throw Error('Use the matching Brazil process data.');
  for(const key of ['rain','soil','release','carbon'])if(data.national[key]?.length!==67||data.national[key].some(row=>row.length!==12||row.some(v=>!Number.isFinite(v))))throw Error('Incomplete '+key+' data.');
  if(data.context_temperature.months.some(row=>row.length!==12||row.some(v=>!Number.isFinite(v))))throw Error('Incomplete temperature data.');
  let index=66,stage=1,speed=1;const value=(k,i,m)=>data.national[k][i][m],label=i=>periods[i].start+'–'+periods[i].end;
  function describeMonth(m){return months[m]+' · 2015–2034 → '+label(index)+'\n'+[['rain','Rain','mm/day'],['soil','Water held in soil','kg water/m²'],['release','Leaf water release','mm/day']].map(([k,n,u])=>n+': '+fmt(value(k,0,m))+' → '+fmt(value(k,index,m))+' '+u).join('\n');}
  function renderStage(){d3.selectAll('[data-stage]').attr('aria-pressed',function(){return String(+this.dataset.stage===stage);});$('stage-explanation-title').text(['Rain → soil.','Soil → roots.','Roots → leaves → air.'][stage]);$('stage-description').text(['Some rain enters the soil, supplying a reserve for vegetation. Runoff and soil evaporation are outside this view.','Soil holds water that connects rainfall with vegetation. The measure is total stored water, not plant-available water or saturation.','Leaves release water vapor through pores that also admit CO₂. This flux contributes to cooling; a change in transpiration alone does not establish forest health.'][stage]);view.highlight(stage);}
  const view=window.BrazilProcess.create({diagram:$('carbon-pathway'),matrix:$('butterfly-chart'),data,periods,value,tip:showTip,hideTip,describeMonth,chooseStage:s=>{pause();stage=s;renderStage();}});
  function render(){hideTip();$('period-label').text(label(index));$('period').property('value',index).attr('aria-valuetext',label(index));d3.selectAll('button[data-period]').attr('aria-pressed',function(){return String(+this.dataset.period===index);});const result=view.render({index,scope:'country',selected:null});renderStage();window.CO2Context?.setWindow(periods[index].start,periods[index].end);$('process-impact-scope').text('2015–2034 → '+label(index)+'. Annual temperature: Brazil-wide. Water and plant-carbon comparisons: July–September, Brazil-wide. Separate fixed scales.');
   const t=result.temperature,r=result.release,c=result.carbon,w=result.soil;
   $('brazil-impact-message').text(index===0?'At the early reference, every monthly change is zero. Move the slider to explore what later conditions could mean for a forest you care about.':(t.b>t.a?'Hotter air changes the conditions that forests and nearby communities depend on. ':'Temperatures differ from the early window. ')+(r.b<r.a?'Leaves return less water vapor, reducing cooling from this flux. ':'Leaf water release also changes. ')+(w.b>=w.a?'July–September soil water does not fall in this window. ':'July–September soil water is lower. ')+(c.b>c.a?'Plants store more carbon, but that does not cancel heat or water-cycle changes. ':'Plant carbon is one indicator, not a complete measure of forest health. '));
   playback();
  }
  function playback(){$('play-future').text(timer?'Ⅱ Pause future':index===66?'↻ Play future':'▶ Play future').attr('aria-pressed',String(!!timer));$('playback-note').text('20-year windows. The slider updates the process, monthly matrix and CO₂ window. '+fmt(1.2/speed,2)+' seconds per one-year window shift.');}
  function pause(){if(timer)timer.stop();timer=null;playback();}
  function start(){if(timer)timer.stop();timer=d3.interval(()=>{if(index>=66){pause();return;}index++;render();if(index===66)pause();},1200/speed);playback();}
  function setIndex(i){pause();index=clamp(Math.round(i),0,66);render();}
  $('period').on('input',e=>setIndex(+e.currentTarget.value));d3.selectAll('button[data-period]').on('click',function(){setIndex(+this.dataset.period);});
  d3.selectAll('button[data-stage]').on('click',function(){pause();stage=+this.dataset.stage;renderStage();});
  $('play-future').on('click',()=>{if(timer){pause();return;}if(index===66){index=0;render();}start();});$('speed').on('change',e=>{speed=+e.currentTarget.value;if(timer)start();playback();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});window.addEventListener('pagehide',pause);document.addEventListener('keydown',e=>{if(e.key==='Escape'){pause();hideTip();}});
  $('status').property('hidden',true);$('explorer').property('hidden',false);render();
 }catch(error){if(timer)timer.stop();$('status').property('hidden',false).classed('error',true).text(error.message+' No substitute values have been displayed.');console.error(error);}
})();
