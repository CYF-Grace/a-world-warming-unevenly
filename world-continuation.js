/* Both continuation links use the same actual Part 4 page; there is no cloned cover. */
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
for(const gate of document.querySelectorAll('[data-world-next]')){
 gate.querySelector('[data-explore-regions]').addEventListener('click',()=>{
  const map=document.querySelector('#region-picker .world-map, #world-map');
  if(map){map.scrollIntoView({behavior:reduced()?'instant':'smooth',block:'start'});map.querySelector('[tabindex="0"],a,button')?.focus({preventScroll:true});}
  else location.hash='part3';
 });
}
