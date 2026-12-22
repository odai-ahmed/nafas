const additions = {
  ar:{catalog:'الوحدات',finishes:'التشطيبات',compare:'قارن',share:'نسخ الرابط',clear:'مسح',export:'تصدير المواصفات',selected:'مختار',options:'خيار',added:'تمت الإضافة',copied:'تم نسخ الرابط',sourceNote:'8K و4K محسّنتان محليًا. يُستخدم 4K تلقائيًا عندما لا يدعم الجهاز HEVC.'},
  en:{catalog:'Residences',finishes:'Finishes',compare:'Compare',share:'Copy link',clear:'Clear',export:'Export specification',selected:'Selected',options:'options',added:'Added',copied:'Link copied',sourceNote:'Locally enhanced 8K and 4K. Falls back to 4K when HEVC is unsupported.'},
  fr:{catalog:'Logements',finishes:'Finitions',compare:'Comparer',share:'Copier le lien',clear:'Effacer',export:'Exporter les spécifications',selected:'Sélectionné',options:'options',added:'Ajouté',copied:'Lien copié',sourceNote:'8K et 4K améliorées localement. Repli automatique vers la 4K sans HEVC.'},
  zh:{catalog:'住宅',finishes:'装修选材',compare:'比较',share:'复制链接',clear:'清除',export:'导出规格',selected:'已选择',options:'选项',added:'已添加',copied:'链接已复制',sourceNote:'本地增强8K和4K。不支持HEVC时自动切换至4K。'}
};
for (const key of Object.keys(additions)) Object.assign(translations[key],additions[key]);
const langIndex = {ar:1,en:2,fr:3,zh:4};
const units = [];
for (let n=1;n<=5;n++) for (const id of ['A','B','C','D']) units.push({floor:n,id,key:`${n}${id}`,...variants[kind(id)]});
const readStored = (key,fallback) => { try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; } };
let comparison = new Set(readStored('nafas-compare',[]));
let finishSelections = readStored('nafas-finishes',{});
let categoryIndex = 0;
let planScale = 1;
let planOffset = {x:0,y:0};
let planPointer = null;
for (let n=1;n<=5;n++) { const option = document.createElement('option'); option.value=n; option.textContent=`0${n}`; $('catalog-floor').append(option); }
function notify(message) {
  status.textContent = message;
  setTimeout(() => { if (status.textContent === message) status.textContent = ''; },2500);
}
function addCompare(key) {
  if (comparison.has(key)) comparison.delete(key);
  else if (comparison.size < 4) comparison.add(key);
  localStorage.setItem('nafas-compare',JSON.stringify([...comparison]));
  renderCatalog(); renderComparison();
}
function renderCatalog() {
  const query = $('catalog-search').value.trim().toLowerCase();
  const level = $('catalog-floor').value;
  const beds = $('catalog-beds').value;
  const sort = $('catalog-sort').value;
  const filtered = units.filter(unit => (!query || `${unit.key} ${t(kind(unit.id))}`.toLowerCase().includes(query)) && (level === 'all' || unit.floor === Number(level)) && (beds === 'all' || unit.beds === Number(beds)));
  if (sort === 'area') filtered.sort((a,b)=>a.area-b.area);
  if (sort === 'area-desc') filtered.sort((a,b)=>b.area-a.area);
  $('catalog-results').replaceChildren();
  for (const unit of filtered) {
    const card=document.createElement('article'); card.className='catalog-card';
    const label=document.createElement('button'); label.className='catalog-open'; label.innerHTML=`<strong>${unit.key}</strong><span>${t(kind(unit.id))}</span><small>${unit.area} ${t('sqm')} · ${unit.beds} ${t('beds')}</small>`;
    label.onclick=()=>{ $('catalog-dialog').close(); floor=unit.floor; openUnit(unit.id); };
    const toggle=document.createElement('button'); toggle.className='secondary'; toggle.textContent=comparison.has(unit.key)?'✓': '+'; toggle.setAttribute('aria-label',`${t('compare')} ${unit.key}`); toggle.onclick=()=>addCompare(unit.key);
    card.append(label,toggle); $('catalog-results').append(card);
  }
}
function renderComparison() {
  $('compare-list').replaceChildren();
  for (const key of comparison) {
    const unit=units.find(item=>item.key===key); if (!unit) continue;
    const card=document.createElement('article'); card.className='compare-card';
    card.innerHTML=`<h3>${t('unit')} ${key}</h3><p>${unit.area} ${t('sqm')}</p><p>${unit.beds} ${t('beds')} · 3 ${t('baths')}</p><p>${t(kind(unit.id)+'Desc')}</p>`;
    const remove=document.createElement('button'); remove.className='secondary'; remove.textContent='×'; remove.onclick=()=>addCompare(key);
    card.append(remove); $('compare-list').append(card);
  }
}
function currentFinishes() { return finishSelections[unitKey()] || {}; }
function renderFinishes() {
  $('finish-unit').textContent=`${t('unit')} ${unitKey()} · 266 ${t('options')}`;
  $('finish-categories').replaceChildren();
  for (const [index,category] of finishCategories.entries()) {
    const button=document.createElement('button'); button.className=categoryIndex===index?'selected':'';
    button.textContent=`${category[langIndex[language]]} ${currentFinishes()[category[0]]!==undefined?'✓':''}`;
    button.onclick=()=>{categoryIndex=index;renderFinishes();}; $('finish-categories').append(button);
  }
  const category=finishCategories[categoryIndex];
  $('finish-options').replaceChildren();
  category[5].forEach((name,index)=>{
    const button=document.createElement('button'); button.className='finish-option';
    if (currentFinishes()[category[0]]===index) button.classList.add('selected');
    const swatch=document.createElement('i'); swatch.style.background=finishPalette[index];
    const label=document.createElement('span'); label.textContent=name;
    button.append(swatch,label); button.onclick=()=>{
      const selections={...currentFinishes(),[category[0]]:index};
      finishSelections[unitKey()]=selections; localStorage.setItem('nafas-finishes',JSON.stringify(finishSelections)); renderFinishes();
    }; $('finish-options').append(button);
  });
  const selected=Object.entries(currentFinishes());
  $('finish-summary').textContent=`${selected.length}/14 ${t('selected')}`;
}
function exportSpecification() {
  const selected=currentFinishes();
  const unit={id:unitKey(),floor, ...variants[kind(currentUnit)],brand:'Nafas', conceptual:true, finishes:finishCategories.filter(category=>selected[category[0]]!==undefined).map(category=>({category:category[2],choice:category[5][selected[category[0]]]}))};
  const url=URL.createObjectURL(new Blob([JSON.stringify(unit,null,2)],{type:'application/json'}));
  const link=document.createElement('a'); link.href=url; link.download=`nafas-${unitKey()}-specification.json`; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function updatePlanTransform() { $('plan-drawing').style.transform=`translate(${planOffset.x}px,${planOffset.y}px) scale(${planScale})`; }
function resetPlanTransform() { planScale=1; planOffset={x:0,y:0}; updatePlanTransform(); }
function zoomPlan(value) { planScale=Math.max(.7,Math.min(2.5,planScale+value)); updatePlanTransform(); }
$('zoom-in').onclick=()=>zoomPlan(.2);
$('zoom-out').onclick=()=>zoomPlan(-.2);
$('reset-plan').addEventListener('click',resetPlanTransform);
$('plan-btn').addEventListener('click',resetPlanTransform);
const viewport=document.querySelector('.plan-viewport');
viewport.addEventListener('wheel',event=>{event.preventDefault();zoomPlan(event.deltaY<0?.1:-.1);},{passive:false});
viewport.addEventListener('pointerdown',event=>{if(event.target.closest('.room'))return;planPointer={x:event.clientX,y:event.clientY,offset:{...planOffset}};viewport.setPointerCapture(event.pointerId);});
viewport.addEventListener('pointermove',event=>{if(!planPointer)return;planOffset={x:planPointer.offset.x+event.clientX-planPointer.x,y:planPointer.offset.y+event.clientY-planPointer.y};updatePlanTransform();});
viewport.addEventListener('pointerup',()=>planPointer=null);
viewport.addEventListener('pointercancel',()=>planPointer=null);
$('catalog-toggle').onclick=()=>{renderCatalog();$('catalog-dialog').showModal();};
for (const id of ['catalog-search','catalog-floor','catalog-beds','catalog-sort']) $(id).addEventListener('input',renderCatalog);
$('open-compare').onclick=()=>{$('catalog-dialog').close();renderComparison();$('compare-dialog').showModal();};
$('compare-unit').onclick=()=>{if(!comparison.has(unitKey()))addCompare(unitKey());renderComparison();$('compare-dialog').showModal();};
$('clear-compare').onclick=()=>{comparison.clear();localStorage.removeItem('nafas-compare');renderComparison();renderCatalog();};
$('finish-toggle').onclick=()=>{renderFinishes();$('finish-dialog').showModal();};
$('reset-finishes').onclick=()=>{delete finishSelections[unitKey()];localStorage.setItem('nafas-finishes',JSON.stringify(finishSelections));renderFinishes();};
$('export-finishes').onclick=exportSpecification;
$('share-unit').onclick=async()=>{const url=new URL(location.href);url.hash=`unit/${unitKey()}`;try{await navigator.clipboard.writeText(url.href);notify(t('copied'));}catch{window.prompt(t('share'),url.href);}};
document.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>$(button.dataset.close).close());
$('language').addEventListener('change',()=>{renderCatalog();renderComparison();renderFinishes();});
changeLanguage(language);
const deepLink=location.hash.match(/^#unit\/([1-5])([A-D])$/);
if(deepLink){floor=Number(deepLink[1]);openUnit(deepLink[2]);}
