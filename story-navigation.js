/* Reuse each region's actual time controls in one fixed navigation row. */
(()=>{
 'use strict';
 function mount(){
  const bar=document.querySelector('body[data-regional-return] > .regional-return');
  if(!bar)return;
  const region=document.body.dataset.editionRegion;
  const selector={brazil:'.controls',california:'.controls',india:'.timeline'}[region];
  const control=selector?document.querySelector(selector):null;
  bar.setAttribute('aria-label',control?'Regional navigation and time controls':'Regional story navigation');
  let docked=false,observer;
  function measure(){document.body.style.setProperty('--regional-return-height',Math.ceil(bar.getBoundingClientRect().height)+'px');}
  function rank(el){
   if(el.matches('.range-wrap,input[type="range"]'))return 1;
   if(el.matches('.shortcuts,.options,[data-window]'))return 2;
   if(el.matches('#play,#play-future,#play-periods'))return 3;
   if(el.matches('.speed'))return 4;
   return 0;
  }
  function dock(){
   if(!control||docked||control.closest('[hidden]')||getComputedStyle(control).display==='none')return;
   const row=control.querySelector(':scope > .toolbar')||control;
   const period=row.querySelector(':scope > strong,:scope > label:not(.sr-only)');
   if(period){
    // Keep the full wording and values; only the prefix is visually omitted on phones.
    for(const node of [...period.childNodes])if(node.nodeType===Node.TEXT_NODE&&node.textContent.trim()){
     const prefix=document.createElement('span');prefix.className='regional-period-prefix';node.replaceWith(prefix);prefix.append(node);
    }
   }
   row.append(...[...row.children].map((el,i)=>({el,i})).sort((a,b)=>rank(a.el)-rank(b.el)||a.i-b.i).map(item=>item.el));
   control.classList.add('regional-time-controls');row.classList.add('regional-time-row');
   const slot=document.createElement('div');slot.className='regional-time-slot';slot.setAttribute('role','group');slot.setAttribute('aria-label','Time period controls; scroll horizontally for more controls on a narrow screen');
   slot.append(control);bar.append(slot);docked=true;observer?.disconnect();measure();
  }
  if(control){observer=new MutationObserver(dock);observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['hidden']});dock();}
  measure();window.addEventListener('resize',measure,{passive:true});
  if(window.ResizeObserver)new ResizeObserver(measure).observe(bar);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
