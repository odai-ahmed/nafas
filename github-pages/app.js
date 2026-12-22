const $ = id => document.getElementById(id);
const film = $('film');
const status = $('status');
const media = { exterior: 'assets/exterior.mp4', cutaway: 'assets/cutaway.mp4', east: 'assets/east.mp4', west: 'assets/west.mp4' };
const variants = { east: { area:218, beds:3 }, west: { area:242, beds:4 } };
const stages = ['welcome','exterior','level','unit','plan'];
let language = localStorage.getItem('nafas-language') || 'ar';
if (!translations[language]) language = 'ar';
let floor = 5, currentUnit = 'A', filmStage = '', currentStage = 'welcome', gesture = null;
const connection = navigator.connection;
const defaultQuality = connection?.saveData || ['slow-2g','2g','3g'].includes(connection?.effectiveType) ? 'native' : matchMedia('(pointer: coarse)').matches ? '4k' : film.canPlayType('video/mp4; codecs="hvc1"') ? '8k' : '4k';
let qualityMode = ['native','4k','8k'].includes(localStorage.getItem('nafas-quality')) ? localStorage.getItem('nafas-quality') : defaultQuality;
let pendingTime = 0;
const sceneMemory = new Map();
const navigationStack = [];
let restoring = false;
function sceneId(stage = currentStage) {
  if (stage === 'level') return `level-${floor}`;
  if (stage === 'unit' || stage === 'plan') return `unit-${floor}${currentUnit}`;
  return 'exterior';
}
let favoriteKeys;
try { favoriteKeys = new Set(JSON.parse(localStorage.getItem('nafas-favorites') || '[]')); } catch { favoriteKeys = new Set(); }
const t = key => translations[language][key] || key;
const kind = unit => ['A','C'].includes(unit) ? 'east' : 'west';
const unitKey = () => `${floor}${currentUnit}`;
function snapshot() { return {stage:currentStage,floor,unit:currentUnit,time:film.currentTime,playing:!film.paused}; }
function show(stage, previous = snapshot()) {
  if (stage !== currentStage && !restoring) {
    navigationStack.push(previous);
    if (navigationStack.length > 100) navigationStack.shift();
  }
  currentStage = stage;
  document.querySelectorAll('main section').forEach(section => {
    section.classList.toggle('active', section.id === stage);
    section.inert = section.id !== stage;
  });
  $('transport').style.visibility = stage === 'plan' ? 'hidden' : 'visible';
  $('prev-scene').disabled = stage === 'welcome';
  $('next-scene').disabled = stage === 'plan';
}
function playClip(key, restart = false, resumeTime = null) {
  const source = qualityMode !== 'native' ? media[key].replace('.mp4',`-${qualityMode}.mp4`) : media[key];
  const desired = new URL(source, location.href).href;
  if (filmStage !== key || film.src !== desired) {
    filmStage = key;
    pendingTime = resumeTime ?? 0;
    film.classList.add('switching');
    film.src = source;
  } else if (resumeTime !== null) seek(resumeTime);
  else if (restart && Number.isFinite(film.duration)) film.currentTime = 0;
  film.playbackRate = Number($('speed').value);
  film.play().catch(() => { film.classList.remove('switching'); });
}
film.addEventListener('loadedmetadata', () => { if (pendingTime > 0) seek(pendingTime); pendingTime = 0; });
function seek(seconds) {
  if (Number.isFinite(film.duration)) film.currentTime = Math.min(film.duration, Math.max(0, seconds));
}
function togglePlayback() {
  if (film.paused) { if (film.ended) seek(0); film.play().catch(() => {}); } else film.pause();
}
function updateTransport() {
  const format = time => `${Math.floor((time || 0)/60)}:${String(Math.floor((time || 0)%60)).padStart(2,'0')}`;
  const duration = Number.isFinite(film.duration) ? film.duration : 0;
  $('timeline').value = duration ? film.currentTime / duration * 1000 : 0;
  $('time').textContent = `${format(film.currentTime)} / ${format(duration)}`;
  $('play-pause').textContent = film.paused ? '▶' : 'Ⅱ';
  const height = film.videoHeight;
  $('quality').textContent = height >= 4320 ? '8K' : height >= 2160 ? '4K' : height >= 1080 ? '1080p' : height ? `${height}p` : '—';
  $('quality-description').textContent = height ? `${film.videoWidth} × ${height}` : '—';
}
for (const event of ['timeupdate','loadedmetadata','play','pause','ended']) film.addEventListener(event, updateTransport);
film.addEventListener('playing', () => { status.textContent = ''; film.classList.remove('switching'); });
film.addEventListener('error', () => {
  if (qualityMode !== 'native') {
    qualityMode = qualityMode === '8k' ? '4k' : 'native';
    $('quality-mode').value = qualityMode;
    playClip(filmStage,false,pendingTime || 0);
  } else {
    status.textContent = t('missing');
    film.classList.remove('switching');
  }
});
film.addEventListener('ended', () => { if (currentStage === 'welcome') show('exterior'); });
document.querySelectorAll('#welcome,#exterior,#level,#unit').forEach(section => {
  section.addEventListener('pointerdown', event => {
    if (event.target.closest('button,select,a,input,label') || !Number.isFinite(film.duration)) return;
    gesture = {x:event.clientX, time:film.currentTime, moved:false, wasPlaying:!film.paused};
    section.setPointerCapture(event.pointerId);
  });
  section.addEventListener('pointermove', event => {
    if (!gesture) return;
    const distance = gesture.x - event.clientX;
    if (Math.abs(distance) < 6 && !gesture.moved) return;
    gesture.moved = true;
    film.pause();
    seek(gesture.time + distance / innerWidth * film.duration);
  });
  section.addEventListener('pointerup', () => {
    if (!gesture) return;
    if (!gesture.moved) togglePlayback();
    gesture = null;
  });
  section.addEventListener('pointercancel', () => { gesture = null; });
});
function renderFloors() {
  $('floors').replaceChildren();
  for (let n = 5; n >= 1; n--) {
    const button = document.createElement('button');
    button.innerHTML = `<span>${t('floor')}</span><b>0${n}</b>`;
    button.onclick = () => openFloor(n);
    $('floors').append(button);
  }
}
function renderUnits() {
  $('level-title').textContent = `${t('floor')} 0${floor}`;
  $('units').replaceChildren();
  for (const id of ['A','B','C','D']) {
    const type = variants[kind(id)];
    if ($('bed-filter').value !== 'all' && Number($('bed-filter').value) !== type.beds) continue;
    const card = document.createElement('button');
    card.className = 'unit-card';
    card.innerHTML = `<b>${floor}${id}${favoriteKeys.has(`${floor}${id}`) ? ' ♥' : ''}</b><span>${t(kind(id))}</span><small>${type.area} ${t('sqm')} · ${type.beds} ${t('beds')}</small>`;
    card.onclick = () => openUnit(id);
    $('units').append(card);
  }
}
function rememberScene() { if (filmStage && Number.isFinite(film.duration)) sceneMemory.set(sceneId(),film.currentTime); }
function openFloor(n) { const previous = snapshot(); rememberScene(); floor = n; renderUnits(); show('level',previous); playClip('cutaway',true); }
function renderUnit() {
  const type = variants[kind(currentUnit)];
  $('unit-title').textContent = `${t('unit')} ${unitKey()}`;
  $('unit-desc').textContent = t(kind(currentUnit)+'Desc');
  $('stats').innerHTML = `<div><b>${type.area} ${t('sqm')}</b><small>${t('area')}</small></div><div><b>${type.beds}</b><small>${t('beds')}</small></div><div><b>3</b><small>${t('baths')}</small></div>`;
  $('save-unit').textContent = favoriteKeys.has(unitKey()) ? '♥' : '♡';
}
function openUnit(id) { const previous = snapshot(); rememberScene(); currentUnit = id; renderUnit(); show('unit',previous); playClip(kind(id),true); }
function renderPlan() {
  const type = variants[kind(currentUnit)];
  $('plan-note').textContent = `${t('unit')} ${unitKey()} · ${t('concept')}, ${type.area} ${t('sqm')}`;
  const rooms = [
    [t('master'),28,1,3,1,3],[`${t('bed')} 2`,18,3,5,1,3],[`${t('bed')} 3`,18,5,7,1,3],
    [type.beds === 4 ? `${t('bed')} 4` : t('majlis'),22,1,3,3,5],[t('living'),38,3,5,3,5],[t('kitchen'),18,5,7,3,4],
    [`${t('bath')} 1`,5,5,6,4,5],[`${t('bath')} 2`,5,6,7,4,5],[t('maid'),10,1,3,5,7],[t('hall'),0,3,5,5,7],[`${t('bath')} 3`,6,5,7,5,7]
  ];
  $('plan-drawing').replaceChildren();
  for (const [name,area,c1,c2,r1,r2] of rooms) {
    const room = document.createElement('button');
    room.className = 'room';
    room.style.gridColumn = `${c1}/${c2}`;
    room.style.gridRow = `${r1}/${r2}`;
    room.innerHTML = `${name}<small>${area ? `${area} ${t('sqm')}` : ''}</small>`;
    room.onclick = () => {
      document.querySelectorAll('.room').forEach(cell => cell.classList.toggle('selected',cell === room));
      $('room-detail').textContent = `${t('roomSelected')}: ${name}${area ? ` · ${area} ${t('sqm')}` : ''}`;
    };
    $('plan-drawing').append(room);
  }
  $('room-detail').textContent = '';
}
function openPlan() { const previous = snapshot(); rememberScene(); renderPlan(); film.pause(); show('plan',previous); }
function navigate(stage) {
  if (!restoring) rememberScene();
  const time = sceneMemory.get(sceneId(stage)) ?? 0;
  if (stage === 'welcome' || stage === 'exterior') { show(stage); playClip('exterior',false,stage === 'welcome' ? 0 : time); }
  if (stage === 'level') { renderUnits(); show(stage); playClip('cutaway',false,time); }
  if (stage === 'unit') { renderUnit(); show(stage); playClip(kind(currentUnit),false,time); }
  if (stage === 'plan') openPlan();
}
function goBack() {
  const previous = navigationStack.pop();
  if (!previous) { if (currentStage !== 'welcome') navigate(stages[stages.indexOf(currentStage)-1]); return; }
  restoring = true;
  floor = previous.floor;
  currentUnit = previous.unit;
  navigate(previous.stage);
  if (previous.stage !== 'plan') {
    if (film.readyState >= 1) seek(previous.time); else pendingTime = previous.time;
    if (!previous.playing) film.pause();
  }
  restoring = false;
}
function changeStage(delta) {
  const next = stages[stages.indexOf(currentStage)+delta];
  if (next) navigate(next);
}
function saveFavorites() {
  localStorage.setItem('nafas-favorites',JSON.stringify([...favoriteKeys]));
  $('fav-count').textContent = favoriteKeys.size;
  renderUnit();
  renderUnits();
  renderFavorites();
}
function renderFavorites() {
  const list = $('favorite-list');
  list.replaceChildren();
  if (!favoriteKeys.size) { list.textContent = t('empty'); return; }
  for (const key of favoriteKeys) {
    const row = document.createElement('div');
    row.className = 'favorite-row';
    const go = document.createElement('button');
    go.textContent = `${t('unit')} ${key}`;
    go.onclick = () => { floor = Number(key[0]); $('favorites').close(); openUnit(key[1]); };
    const remove = document.createElement('button');
    remove.textContent = '×';
    remove.onclick = () => { favoriteKeys.delete(key); saveFavorites(); };
    row.append(go,remove);
    list.append(row);
  }
}
function changeLanguage(value) {
  language = value;
  localStorage.setItem('nafas-language',value);
  document.documentElement.lang = value;
  document.documentElement.dir = value === 'ar' ? 'rtl' : 'ltr';
  $('language').value = value;
  document.querySelectorAll('[data-i18n]').forEach(element => { element.textContent = t(element.dataset.i18n); });
  renderFloors(); renderUnits(); renderUnit(); renderPlan(); renderFavorites();
}
$('start').onclick = () => navigate('exterior');
$('replay').onclick = () => playClip('exterior',true);
$('restart').onclick = () => navigate('welcome');
$('brand').onclick = event => { event.preventDefault(); navigate('welcome'); };
$('language').onchange = event => changeLanguage(event.target.value);
$('bed-filter').onchange = renderUnits;
$('plan-btn').onclick = openPlan;
$('reset-plan').onclick = renderPlan;
$('save-unit').onclick = () => { if (favoriteKeys.has(unitKey())) favoriteKeys.delete(unitKey()); else favoriteKeys.add(unitKey()); saveFavorites(); };
$('fav-toggle').onclick = () => { renderFavorites(); $('favorites').showModal(); };
$('close-favorites').onclick = () => $('favorites').close();
$('quality').onclick = () => { updateTransport(); $('quality-dialog').showModal(); };
$('close-quality').onclick = () => $('quality-dialog').close();
$('quality-mode').value = qualityMode;
$('quality-mode').onchange = event => {
  const time = film.currentTime;
  const paused = film.paused;
  qualityMode = event.target.value;
  localStorage.setItem('nafas-quality',qualityMode);
  playClip(filmStage,false,time);
  if (paused) film.pause();
};
$('history-back').onclick = goBack;
$('timeline').oninput = event => { film.pause(); seek(Number(event.target.value)/1000*film.duration); };
$('play-pause').onclick = togglePlayback;
$('rewind').onclick = () => seek(film.currentTime-2);
$('forward').onclick = () => seek(film.currentTime+2);
$('prev-scene').onclick = goBack;
$('next-scene').onclick = () => changeStage(1);
$('speed').onchange = event => { film.playbackRate = Number(event.target.value); };
$('fullscreen').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); };
document.querySelectorAll('[data-back]').forEach(button => button.onclick = () => {
  if (navigationStack.at(-1)?.stage === button.dataset.back) goBack(); else navigate(button.dataset.back);
});
document.addEventListener('keydown', event => {
  if (event.target.closest('input,button,select,dialog') || document.querySelector('dialog[open]')) return;
  if (event.code === 'Space') { event.preventDefault(); togglePlayback(); }
  if (event.code === 'ArrowLeft') { event.preventDefault(); seek(film.currentTime-2); }
  if (event.code === 'ArrowRight') { event.preventDefault(); seek(film.currentTime+2); }
  if (event.code === 'Escape' && currentStage !== 'welcome') goBack();
});
changeLanguage(language);
$('fav-count').textContent = favoriteKeys.size;
show('welcome');
playClip('exterior');
