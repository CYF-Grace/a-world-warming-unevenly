(()=>{
'use strict';
// These paths are relative to part3/index.html. Replace only the two preview
// destinations when the teammate chapters have been supplied; never guess a URL.
const CHAPTER_LINKS=Object.fromEntries(Object.entries({
  brazil: 'brazil.html', california: 'california.html', india: 'india.html',
  china: 'china/index.html', 'southeast-asia': 'chapter-preview.html?region=southeast-asia'
}).map(([id, page]) => [id, new URL(page, import.meta.url).href]));
const REGIONS=[{"id": "brazil", "number": 1, "title": "Brazil · Amazon", "topic": "Water, forests & a warmer future", "question": "What could hotter air and a changing water cycle mean for forests you care about?", "scope": "Brazil-wide model averages · SSP5-8.5 scenario · 2015–2100.", "color": "#318363", "strong": "#1d6045", "light": "#edf3dd", "preview": false, "href": "./brazil.html"}, {"id": "california", "number": 2, "title": "California", "topic": "A familiar summer, changing conditions", "question": "What changes in the California summers you know?", "scope": "Explore the seasonal wheel and compare heat, surface soil water and modelled burning · historical simulation, 1850–2014.", "color": "#c56e23", "strong": "#8e4815", "light": "#fcf0df", "preview": false, "href": "./california.html"}, {"id": "india", "number": 3, "title": "India", "topic": "Forests close to home", "question": "How has the fire footprint changed in a region that matters to you?", "scope": "Compare satellite-recorded forest burning across India · 2002–2024.", "color": "#8656aa", "strong": "#61347f", "light": "#f2eafa", "preview": false, "href": "./india.html"}, {"id": "china", "number": 4, "title": "Southern China · Yangtze", "topic": "Heat, drought & vegetation", "question": "How do heat and drought affect vegetation and carbon uptake?", "scope": "China · Yangtze chapters; historical simulation and scenario comparison have separate time periods and baselines.", "color": "#178b85", "strong": "#0c625e", "light": "#e3f3ef", "preview": false, "href": "./china/index.html"}, {"id": "southeast-asia", "number": 5, "title": "Vietnam & Philippines", "topic": "Rising seas & coastal exposure", "question": "What could rising seas mean for coastal places?", "scope": "One shared coastal chapter · preview until the team adds the regional visualizations.", "color": "#3479b3", "strong": "#20537d", "light": "#e6f0fa", "preview": true, "href": "./chapter-preview.html?region=southeast-asia"}];
const byId=new Map(REGIONS.map(r=>[r.id,r]));
let idle='brazil';try{const saved=sessionStorage.getItem('part3:last-region');if(byId.has(saved))idle=saved;}catch{}
let active=null;
function remember(id){if(!byId.has(id))return;idle=id;try{sessionStorage.setItem('part3:last-region',id);}catch{}}
function announce(id){const r=byId.get(id);document.getElementById('map-announcement').textContent=r.title+'. '+r.topic+'. '+(r.preview?'Chapter preview.':'Open the interactive chapter.');}
// Native HTML links remain functional if D3 or map rendering fails.
if(typeof d3==='undefined'){document.getElementById('map-error').hidden=false;document.getElementById('map-fallback').hidden=false;return;}
const $=id=>d3.select('#'+id);
function styleRegion(selection,r){return selection.style('--region-color',r.color).style('--region-strong',r.strong).style('--region-light',r.light);}
for(const r of REGIONS){styleRegion(d3.selectAll('[data-region="'+r.id+'"]'),r);}
function activate(id,spoken=false){if(!byId.has(id))return;const r=byId.get(id);if(active!==id){active=id;d3.selectAll('[data-region]').classed('is-active',function(){return this.dataset.region===id;});$('world-map').attr('data-active-region',id);$('southeast-map').attr('data-active-region',id);$('preview-title').text(r.title);$('preview-question').text(r.question);$('preview-scope').text(r.scope);$('preview-link').attr('href',CHAPTER_LINKS[id]).text(r.preview?'Open chapter preview →':'Explore region →');$('map-preview').style('--preview-color',r.color).attr('data-region-preview',id);}if(spoken)announce(id);}
function restore(){const focused=document.activeElement?.closest?.('[data-region]');activate(focused?.dataset.region||idle);}
function bind(selection){selection.on('pointerenter.world',function(){activate(this.dataset.region);}).on('pointerleave.world',restore).on('focus.world',function(){activate(this.dataset.region,true);}).on('blur.world',()=>{queueMicrotask(restore);}).on('click.world',function(){remember(this.dataset.region);});}
const hex=(x,y,r)=>'M'+d3.range(6).map(i=>{const a=(i*60-30)*Math.PI/180;return (x+r*Math.cos(a)).toFixed(2)+','+(y+r*Math.sin(a)).toFixed(2);}).join('L')+'Z';
try{
 const geo=JSON.parse(document.getElementById('world-geography').textContent),svg=$('world-map');
 const layer=svg.append('g').attr('class','world-tiles');
 layer.append('g').attr('class','neutral-land').attr('aria-hidden','true').selectAll('path').data(geo.tiles.filter(t=>!t[2])).join('path').attr('class','hex').attr('d',t=>hex(t[0],t[1],geo.radius));
 for(const r of REGIONS){const region=styleRegion(layer.append('a').attr('class','map-region').attr('data-region',r.id).attr('href',CHAPTER_LINKS[r.id]).attr('tabindex',-1).attr('aria-hidden','true'),r);region.selectAll('path').data(geo.tiles.filter(t=>t[2]===r.id)).join('path').attr('class','hex region-hex').attr('d',t=>hex(t[0],t[1],geo.radius)).attr('data-country',t=>t[3]);bind(region);}
 const markers=svg.append('g').attr('class','map-markers').selectAll('a').data(geo.markers).join('a').attr('class','map-marker').attr('data-region',m=>m.id).attr('href',m=>CHAPTER_LINKS[m.id]).attr('transform',m=>'translate('+m.point.map((v,i)=>v+(m.pinOffset?.[i]||0)).join(',')+')').attr('aria-label',m=>{const r=byId.get(m.id);return m.number+'. '+r.title+'. '+r.topic+(r.preview?'. Chapter preview.':'. Explore region.');}).attr('tabindex',0);
 markers.each(function(m){styleRegion(d3.select(this),byId.get(m.id));});
 markers.each(function(m){const g=d3.select(this),offset=m.pinOffset||[0,0],points=(m.locators||[]).map(p=>p.map((v,i)=>v-m.point[i]-offset[i]));g.selectAll('.locator-line').data(points).join('line').attr('class','locator-line').attr('x1',0).attr('y1',0).attr('x2',p=>p[0]).attr('y2',p=>p[1]).attr('stroke',byId.get(m.id).color).attr('stroke-width',1.3).attr('stroke-opacity',.8).attr('pointer-events','none');g.selectAll('.locator-dot').data(points).join('circle').attr('class','locator-dot').attr('cx',p=>p[0]).attr('cy',p=>p[1]).attr('r',2.5).attr('fill',byId.get(m.id).color).attr('pointer-events','none');});
 markers.append('circle').attr('class','pin-halo').attr('r',20);markers.append('circle').attr('class','pin').attr('r',15);
 markers.append('text').attr('class','pin-number').text(m=>m.number);
 markers.append('text').attr('class','region-label').attr('x',m=>m.dx).attr('y',m=>m.dy).attr('text-anchor',m=>m.anchor).each(function(m){const text=d3.select(this);for(let i=0;i<m.label.length;i++)text.append('tspan').attr('x',m.dx).attr('dy',i?17:0).text(m.label[i]);});bind(markers);
 const inset=$('southeast-map'),southeast=byId.get('southeast-asia');
 inset.append('text').attr('class','inset-title').attr('x',13).attr('y',19).text('5 · SOUTHEAST ASIA · DETAIL');
 inset.append('g').attr('aria-hidden','true').selectAll('path').data(geo.inset.tiles.filter(t=>t[3]!=='VNM'&&t[3]!=='PHL')).join('path').attr('class','hex inset-hex').attr('fill','#c7c9b6').attr('d',t=>hex(t[0],t[1],geo.inset.radius));
 const insetLink=styleRegion(inset.append('a').attr('data-region','southeast-asia').attr('class','map-region').attr('href',CHAPTER_LINKS['southeast-asia']).attr('aria-label','5. Vietnam and Philippines. Shared coastal chapter preview.').attr('tabindex',0),southeast);
 insetLink.selectAll('path').data(geo.inset.tiles.filter(t=>['VNM','PHL'].includes(t[3]))).join('path').attr('class','inset-hex region-hex').attr('data-country',t=>t[3]).attr('d',t=>hex(t[0],t[1],geo.inset.radius));
 inset.selectAll('.inset-label').data(geo.insetLabels).join('text').attr('class','inset-label').attr('x',m=>m.point[0]+m.dx).attr('y',m=>m.point[1]+m.dy).attr('text-anchor',m=>m.anchor).text(m=>m.name);bind(insetLink);
 svg.attr('data-renderer','D3 '+d3.version).attr('data-hex-count',geo.tiles.length);inset.attr('data-renderer','D3 '+d3.version);
}catch(error){$('map-error').property('hidden',false);$('map-fallback').property('hidden',false);console.error('World map:',error);}
$('preview-link').on('click.world',()=>remember(active));
d3.selectAll('.map-marker').on('keydown.world',function(event){if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const peers=Array.from(document.querySelectorAll('.map-marker')),index=peers.indexOf(this),next=event.key==='Home'?0:event.key==='End'?peers.length-1:(index+(['ArrowUp','ArrowLeft'].includes(event.key)?-1:1)+peers.length)%peers.length;peers[next].focus();});
d3.select(document).on('keydown.world',event=>{if(event.key==='Escape')activate(idle);});
activate(idle);
})();

