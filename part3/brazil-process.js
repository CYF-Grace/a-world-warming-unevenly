/* D3 process + outcome ledger. Mechanism arrows are qualitative, values are CESM2 data. */
window.BrazilProcess={create({diagram,matrix,data,periods,value,tip,hideTip,describeMonth,chooseStage}){
 const fmt=(v,p=1)=>Number.isFinite(v)?d3.format(',.'+p+'f')(v):'Unavailable',sign=(v,p=1)=>(v>0?'+':'')+fmt(v,p);
 const names=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 const specs=[{key:'temperature',name:'Air temperature',unit:'°C',color:'#ba4b26',p:1},
  {key:'soil',name:'Water held in soil',unit:'kg water/m²',color:'#237f9c',p:0},
  {key:'release',name:'Leaf water release',unit:'mm/day',color:'#247e78',p:2},
  {key:'carbon',name:'Carbon held in plants',unit:'kg C/m²',color:'#3c7843',p:2}];
 diagram.selectAll('*').remove();diagram.append('title').text('CO2 connects to forests through warming and leaf gas exchange. Model outcomes compare the early and selected windows.');
 const defs=diagram.append('defs');
 for(const [id,color] of [['heat','#ba4b26'],['water','#247e78'],['carbon','#3c7843']])defs.append('marker').attr('id','process-'+id).attr('viewBox','0 -4 8 8').attr('refX',7).attr('markerWidth',7).attr('markerHeight',7).attr('orient','auto').append('path').attr('d','M0,-3L7,0L0,3').attr('fill',color);
 function txt(x,y,text,size=12,color='#35483c'){return diagram.append('text').attr('x',x).attr('y',y).attr('font-size',size).attr('fill',color).text(text);}
 function arrow(d,type){return diagram.append('path').attr('d',d).attr('fill','none').attr('stroke',type==='heat'?'#ba4b26':type==='water'?'#247e78':'#3c7843').attr('stroke-width',1.8).attr('stroke-dasharray','4 3').attr('marker-end','url(#process-'+type+')');}
 diagram.append('rect').attr('x',12).attr('y',38).attr('width',111).attr('height',140).attr('rx',7).attr('fill','#edf0eb');
 txt(28,74,'CO₂',27,'#38443f').attr('font-weight',750);txt(28,99,'builds up');txt(28,118,'in the air');txt(28,143,'SSP5-8.5',11);txt(28,160,'scenario',11);
 arrow('M123,58H376','heat');txt(157,45,'Retains heat',12,'#a34224');
 arrow('M312,59Q348,59 348,89H376','heat');txt(151,88,'Warmer air raises',11,'#a34224');txt(151,103,'drying demand',11,'#a34224');
 arrow('M123,141H253','carbon');txt(146,128,'CO₂ enters',11,'#326938');
 arrow('M254,167H126','water');txt(129,180,'Vapor + cooling out',11,'#247e78');
 diagram.append('ellipse').attr('cx',274).attr('cy',152).attr('rx',11).attr('ry',25).attr('fill','#98bc84').attr('transform','rotate(12 274 152)');
 diagram.append('ellipse').attr('cx',301).attr('cy',152).attr('rx',11).attr('ry',25).attr('fill','#98bc84').attr('transform','rotate(-12 301 152)');
 txt(264,186,'Leaf pore',11);arrow('M313,143L376,133','water');arrow('M311,162Q347,162 347,177H376','carbon');
 txt(596,18,'○ Early    ● Selected · independent scales',11);txt(817,18,'Change',11);
 txt(12,206,'Dashed arrows: physical mechanisms · Dots: full-scenario model outcomes, not CO₂-only effects',11);
 const rows=diagram.append('g').selectAll('g').data(specs).join('g').attr('class','impact-lane').attr('data-metric',d=>d.key).attr('transform',(d,i)=>'translate(0,'+(45+i*44)+')');
 rows.append('text').attr('x',397).attr('y',-4).attr('font-size',12).attr('font-weight',700).attr('fill',d=>d.color).text(d=>d.name);
 rows.append('text').attr('class','lane-values').attr('x',397).attr('y',12).attr('font-size',11);
 rows.append('line').attr('class','lane-track').attr('x1',600).attr('x2',792).attr('y1',0).attr('y2',0).attr('stroke','#cdd5cb').attr('stroke-width',2);
 rows.append('line').attr('class','lane-connector').attr('y1',0).attr('y2',0).attr('stroke',d=>d.color).attr('stroke-width',4);
 rows.append('circle').attr('class','lane-early').attr('cy',0).attr('r',5).attr('fill','white').attr('stroke',d=>d.color).attr('stroke-width',2);
 rows.append('circle').attr('class','lane-selected').attr('cy',0).attr('r',5).attr('fill',d=>d.color);
 rows.append('text').attr('class','lane-range').attr('x',600).attr('y',19).attr('font-size',10).attr('fill','#5b685e');
 rows.append('text').attr('class','lane-change').attr('x',817).attr('y',3).attr('font-size',12).attr('font-weight',700).attr('fill',d=>d.color);
 rows.append('text').attr('class','lane-detail').attr('x',817).attr('y',18).attr('font-size',10).attr('fill',d=>d.color);
 rows.attr('tabindex',0).attr('role','img');
 matrix.selectAll('*').remove();matrix.append('title').text('Monthly changes from the early reference, with a separate fixed color scale per row.');
 const keys=['rain','soil','release'],rowNames=['Rain · mm/day','Soil · kg water/m²','Leaf release · mm/day'];
 const x=d3.scaleBand().domain(d3.range(12)).range([188,928]).padding(.045),ys=[38,66,94];
 matrix.append('g').selectAll('text').data(names).join('text').attr('x',(d,i)=>x(i)+x.bandwidth()/2).attr('y',16).attr('text-anchor','middle').attr('font-size',12).text(d=>d);
 const labels=matrix.append('g').selectAll('g').data(keys).join('g').attr('class','matrix-label').attr('tabindex',0).attr('role','button').attr('aria-label',(d,i)=>'Explain '+rowNames[i]).on('click',(e,d)=>chooseStage(keys.indexOf(d))).on('keydown',(e,d)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();chooseStage(keys.indexOf(d));}});
 labels.append('text').attr('x',8).attr('y',(d,i)=>ys[i]+5).attr('font-size',12).attr('font-weight',700).text((d,i)=>rowNames[i]);
 const cells=matrix.append('g').selectAll('g').data(keys.flatMap((key,r)=>d3.range(12).map(m=>({key,r,m})))).join('g').attr('class','change-cell').attr('data-metric',d=>d.key).attr('data-month',d=>d.m).attr('tabindex',0).attr('role','img');
 cells.append('rect').attr('x',d=>x(d.m)).attr('y',d=>ys[d.r]-11).attr('width',x.bandwidth()).attr('height',23).attr('rx',2);
 cells.append('text').attr('x',d=>x(d.m)+x.bandwidth()/2).attr('y',d=>ys[d.r]+5).attr('font-size',12).attr('font-weight',650).attr('text-anchor','middle');
 cells.on('pointermove',(e,d)=>tip(e,describeMonth(d.m))).on('pointerleave',hideTip).on('focus',(e,d)=>tip(e,describeMonth(d.m))).on('blur',hideTip);
 const limits=matrix.append('g').selectAll('text').data(keys).join('text').attr('class','matrix-range').attr('x',8).attr('y',(d,i)=>ys[i]+17).attr('font-size',9).attr('fill','#617064');
 let active=1;
 function highlight(stage){active=stage;labels.attr('aria-pressed',(d,i)=>String(i===stage));labels.select('text').attr('fill',(d,i)=>i===stage?'#956000':'#35483c');cells.select('rect').attr('stroke',d=>d.r===stage?'#ab7d20':'none').attr('stroke-width',1);}
 function render({index,scope,selected}){
  const season=(key,i)=>{const days=periods[i].days;return d3.sum([6,7,8],m=>value(key,i,m)*days[m])/d3.sum([6,7,8],m=>days[m]);};
  const annual=i=>{const values=data.context_temperature?.months?.[i];if(!values)return null;return d3.sum(values,(v,m)=>v*periods[i].days[m])/d3.sum(periods[i].days);};
  for(const spec of specs){spec.a=spec.key==='temperature'?annual(0):season(spec.key,0);spec.b=spec.key==='temperature'?annual(index):season(spec.key,index);const all=d3.range(67).map(i=>spec.key==='temperature'?annual(i):season(spec.key,i)).filter(Number.isFinite);let domain=d3.extent(all);if(domain[0]===domain[1])domain=[domain[0]-.5,domain[1]+.5];spec.scale=d3.scaleLinear().domain(domain).nice().range([600,792]);}
  rows.each(function(d){const row=d3.select(this),valid=Number.isFinite(d.a)&&Number.isFinite(d.b);row.select('.lane-values').text(valid?fmt(d.a,d.p)+' → '+fmt(d.b,d.p)+' '+d.unit:'Temperature unavailable');row.select('.lane-connector').attr('x1',valid?d.scale(d.a):600).attr('x2',valid?d.scale(d.b):600);row.select('.lane-early').attr('cx',valid?d.scale(d.a):600).attr('visibility',valid?null:'hidden');row.select('.lane-selected').attr('cx',valid?d.scale(d.b):600).attr('visibility',valid?null:'hidden');row.select('.lane-range').text(valid?d.scale.domain().map(v=>fmt(v,d.p)).join(' — ')+' '+d.unit:'');row.select('.lane-change').text(valid?sign(d.b-d.a,d.p):'—');row.select('.lane-detail').text(d.key==='release'&&valid&&d.a!==0?sign((d.b-d.a)/d.a*100,1)+'% vapor return':'');const desc=d.name+': '+fmt(d.a,d.p)+' → '+fmt(d.b,d.p)+' '+d.unit+'. Change '+sign(d.b-d.a,d.p)+' '+d.unit+'. '+(d.key==='temperature'?'Brazil-wide annual mean.':'July–September mean for the selected scope.');row.attr('aria-label',desc).on('pointermove',e=>tip(e,desc)).on('pointerleave',hideTip).on('focus',e=>tip(e,desc)).on('blur',hideTip);});
  const extents={};for(const key of keys){const max=d3.max(d3.range(67),i=>d3.max(d3.range(12),m=>Math.abs(value(key,i,m)-value(key,0,m))))||1;extents[key]=max;}
  const color=(key,delta)=>{const t=Math.min(1,Math.abs(delta)/extents[key]);return d3.interpolateRgb('#f3f4ee',delta<0?'#b46033':'#2d83a3')(t);};
  cells.each(function(d){d.delta=value(d.key,index,d.m)-value(d.key,0,d.m);const c=color(d.key,d.delta);d3.select(this).attr('data-change',d.delta).attr('aria-label',describeMonth(d.m)).select('rect').attr('fill',c);d3.select(this).select('text').text(sign(Math.abs(d.delta)<1e-10?0:d.delta,d.key==='soil'?0:2)).attr('fill',d3.lab(c).l<59?'#fff':'#283c32');});
  limits.text(key=>'Fixed color range ±'+fmt(extents[key],key==='soil'?0:2));
  matrix.attr('data-period',index).attr('data-scope',scope).attr('data-selected-cell',selected);diagram.attr('data-period',index);highlight(active);
  return {temperature:specs[0],soil:specs[1],release:specs[2],carbon:specs[3]};
 }
 return {render,highlight};
}};
