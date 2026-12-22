import * as THREE from 'three';

const el = id => document.getElementById(id);
const tour = el('virtual-tour');
const canvas = el('tour-canvas');
const scene = new THREE.Scene();
let renderer, camera, sphere, frame, active = false, current = 'hall', requestId = 0;
let yaw = 0, pitch = 0, targetYaw = 0, targetPitch = 0, targetFov = 72;
let targetPosition = new THREE.Vector3(), depthAvailable = false;
let dragging = false, previous = null, lastPinch = 0, pointers = new Map(), wasPlaying = false;
const cache = new Map();
const loader = new THREE.TextureLoader();
const rooms = {
  hall: {name:{ar:'المدخل',en:'Entrance',fr:'Entrée',zh:'入口'},links:[{to:'living',u:.265,v:.49},{to:'majlis',u:.80,v:.49},{to:'bedroom',u:.44,v:.49},{to:'guest',u:.44,v:.57},{to:'service',u:.045,v:.49}]},
  living: {name:{ar:'الصالة العائلية',en:'Living room',fr:'Salon',zh:'家庭客厅'},links:[{to:'kitchen',u:.075,v:.5},{to:'hall',u:.93,v:.49}]},
  majlis: {name:{ar:'المجلس',en:'Majlis',fr:'Majlis',zh:'会客厅'},links:[{to:'hall',u:.71,v:.49},{to:'living',u:.81,v:.49}]},
  kitchen: {name:{ar:'المطبخ',en:'Kitchen',fr:'Cuisine',zh:'厨房'},links:[{to:'living',u:.80,v:.49},{to:'hall',u:.93,v:.49}]},
  bedroom: {name:{ar:'غرفة النوم الرئيسية',en:'Primary bedroom',fr:'Chambre principale',zh:'主卧'},links:[{to:'hall',u:.15,v:.49},{to:'bathroom',u:.30,v:.49}]},
  bathroom: {name:{ar:'الحمام',en:'Bathroom',fr:'Salle de bains',zh:'浴室'},links:[{to:'bedroom',u:.73,v:.49}]},
  guest: {name:{ar:'غرفة نوم إضافية',en:'Secondary bedroom',fr:'Chambre secondaire',zh:'次卧'},links:[{to:'hall',u:.94,v:.49}]},
  service: {name:{ar:'غرفة الخدمة',en:'Service room',fr:'Chambre de service',zh:'服务房'},links:[{to:'hall',u:.19,v:.49}]}
};
const strings = {
  ar:{enter:'ادخل الشقة بنفسك',back:'← العودة للشقة',hint:'اسحب للنظر • ↑ ↓ للمشي • W A S D • انقر على الغرف للتنقل',rooms:'استكشف الغرف',loading:'جاري تحميل المشهد…',error:'تعذر تحميل المشهد، حاول مرة أخرى'},
  en:{enter:'Enter the apartment',back:'← Back to apartment',hint:'Drag to look • ↑ ↓ or WASD to step • Click rooms to travel',rooms:'Explore rooms',loading:'Loading room…',error:'Unable to load room. Try again.'},
  fr:{enter:'Entrer dans l’appartement',back:'← Retour',hint:'Glissez pour regarder • Cliquez pour changer de pièce',rooms:'Explorer les pièces',loading:'Chargement…',error:'Impossible de charger la pièce.'},
  zh:{enter:'进入公寓',back:'← 返回公寓',hint:'拖动查看周围 • 点击热点移动',rooms:'探索房间',loading:'正在加载房间…',error:'无法加载房间，请重试。'}
};
const activeLanguage = () => document.documentElement.lang || 'ar';
const text = key => (strings[activeLanguage()] || strings.ar)[key];
const roomName = key => rooms[key].name[activeLanguage()] || rooms[key].name.en;
let order = ['hall','living','majlis','kitchen','bedroom','bathroom','guest','service'];
function translate() {
  document.querySelectorAll('[data-tour]').forEach(node=>node.textContent=text(node.dataset.tour));
  if(active){el('tour-room').textContent=roomName(current);renderNodes();renderHotspots();}
}
function init() {
  if(renderer)return;
  renderer = new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  camera=new THREE.PerspectiveCamera(72,1,.1,100);
  const geometry=new THREE.SphereGeometry(1,256,128);
  const material=new THREE.ShaderMaterial({side:THREE.BackSide,uniforms:{map:{value:null},depthMap:{value:null},useDepth:{value:0},opacity:{value:1}},vertexShader:`
    uniform sampler2D depthMap;
    uniform float useDepth;
    varying vec3 direction;
    const float PI=3.14159265359;
    void main(){
      direction=position;
      vec3 d=normalize(position);
      vec2 uv=vec2(atan(d.x,-d.z)/(2.0*PI)+0.5,asin(clamp(d.y,-1.0,1.0))/PI+0.5);
      float inverseDepth=texture2D(depthMap,uv).r;
      float radius=mix(15.0,2.2+(1.0-inverseDepth)*6.0,useDepth);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(d*radius,1.0);
    }`,fragmentShader:`
    uniform sampler2D map;
    uniform float opacity;
    varying vec3 direction;
    const float PI=3.14159265359;
    void main(){
      vec3 d=normalize(direction);
      vec2 uv=vec2(atan(d.x,-d.z)/(2.0*PI)+0.5,asin(clamp(d.y,-1.0,1.0))/PI+0.5);
      vec4 color=texture2D(map,uv);
      gl_FragColor=vec4(color.rgb*opacity,1.0);
      #include <colorspace_fragment>
    }`});
  sphere=new THREE.Mesh(geometry,material);scene.add(sphere);
  new ResizeObserver(resize).observe(tour);
}
function baseFov(){return canvas.clientWidth/canvas.clientHeight<.8?105:72;}
function resize(){if(!renderer||tour.hidden)return;const w=canvas.clientWidth,h=canvas.clientHeight;if(w&&h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}}
function textureFor(key){
  if(cache.has(key)){const existing=cache.get(key);cache.delete(key);cache.set(key,existing);return existing;}
  const max=renderer.capabilities.maxTextureSize;
  const mobile = matchMedia('(pointer: coarse)').matches || navigator.connection?.saveData;
  const size=max>=8192&&!mobile?'8k':'4k';
  const promise=loader.loadAsync(`assets/pano-${key}-${size}.jpg`).catch(()=>loader.loadAsync(`assets/pano-${key}-4k.jpg`)).then(texture=>{texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;texture.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);return texture;});
  cache.set(key,promise);
  promise.catch(()=>cache.delete(key));
  return promise;
}
function trimCache(){while(cache.size>2){const [key,promise]=cache.entries().next().value;if(key===current){cache.delete(key);cache.set(key,promise);continue;}cache.delete(key);promise.then(texture=>{if(sphere?.material.uniforms.map.value!==texture)texture.dispose();}).catch(()=>{});}}
function renderNodes(){const host=el('tour-nodes');host.replaceChildren();for(const key of order){const button=document.createElement('button');button.textContent=roomName(key);button.classList.toggle('active',key===current);button.onclick=()=>openRoom(key);host.append(button);}}
function renderHotspots(){const host=el('tour-hotspots');host.replaceChildren();for(const link of rooms[current].links.filter(link=>order.includes(link.to))){const button=document.createElement('button');button.className='tour-hotspot';button.textContent=roomName(link.to);button.onclick=()=>openRoom(link.to);button.dataset.u=link.u;button.dataset.v=link.v;host.append(button);}}
function vectorFor(u,v){const longitude=(u-.5)*Math.PI*2,latitude=(.5-v)*Math.PI;return new THREE.Vector3(Math.sin(longitude)*Math.cos(latitude),Math.sin(latitude),-Math.cos(longitude)*Math.cos(latitude)).multiplyScalar(13);}
function animate(){if(!active)return;frame=requestAnimationFrame(animate);yaw+=(targetYaw-yaw)*.17;pitch+=(targetPitch-pitch)*.17;camera.fov+=(targetFov-camera.fov)*.18;camera.updateProjectionMatrix();camera.position.lerp(targetPosition,.14);camera.lookAt(camera.position.x+Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z-Math.cos(yaw)*Math.cos(pitch));camera.updateMatrixWorld();renderer.render(scene,camera);
  const forward=new THREE.Vector3();camera.getWorldDirection(forward);
  for(const node of el('tour-hotspots').children){const point=vectorFor(Number(node.dataset.u),Number(node.dataset.v));const visible=point.clone().normalize().dot(forward)>.15;point.project(camera);node.hidden=!visible||Math.abs(point.x)>1.05||Math.abs(point.y)>1.05;if(!node.hidden){node.style.left=`${(point.x+1)*50}%`;node.style.top=`${(1-point.y)*50}%`;}}
}
async function openRoom(key){if(!rooms[key]||!order.includes(key))return;const id=++requestId;el('tour-loading').textContent=text('loading');canvas.style.opacity='.2';try{const [texture,depth]=await Promise.all([textureFor(key),loader.loadAsync(`assets/pano-${key}-depth.png`).catch(()=>null)]);if(id!==requestId||!active){depth?.dispose();return;}current=key;sphere.material.uniforms.map.value=texture;const previousDepth=sphere.material.uniforms.depthMap.value;if(previousDepth)previousDepth.dispose();sphere.material.uniforms.depthMap.value=depth;sphere.material.uniforms.useDepth.value=depth?1:0;depthAvailable=!!depth;sphere.material.uniforms.opacity.value=1;targetYaw=yaw=key==='hall'?-1.05:0;targetPitch=pitch=0;targetFov=baseFov();camera.fov=targetFov;targetPosition.set(0,0,0);camera.position.set(0,0,0);el('tour-room').textContent=roomName(key);el('tour-quality').textContent=`${texture.image.width} × ${texture.image.height} · ${depthAvailable?'3D Depth':'360°'}`;renderNodes();renderHotspots();el('tour-loading').textContent='';canvas.style.opacity='1';trimCache();}catch(error){if(id===requestId){el('tour-loading').textContent=text('error');canvas.style.opacity='1';}}}
function setUnderlyingInert(value){document.querySelector('body > header').inert=value;document.querySelector('main').inert=value;el('transport').inert=value;}
function closeTour(){active=false;requestId++;cancelAnimationFrame(frame);tour.hidden=true;pointers.clear();dragging=false;setUnderlyingInert(false);if(wasPlaying)el('film').play().catch(()=>{});else el('film').pause();el('enter-tour').focus();}
async function startTour(){try{init();}catch(error){el('status').textContent=text('error');return;}const film=el('film');wasPlaying=!film.paused;film.pause();tour.hidden=false;active=true;setUnderlyingInert(true);el('tour-exit').focus();order=currentUnit==='A'||currentUnit==='C'?['hall','living','majlis','kitchen','bedroom','bathroom','guest','service']:['hall','living','kitchen','bedroom','bathroom','guest','service'];el('tour-unit').textContent=el('unit-title').textContent;translate();resize();await openRoom('hall');cancelAnimationFrame(frame);animate();}
function moveRoom(delta){const index=order.indexOf(current);openRoom(order[(index+delta+order.length)%order.length]);}
function zoom(delta){targetFov=THREE.MathUtils.clamp(targetFov+delta,35,115);}
function turn(x,y){targetYaw+=x;targetPitch=THREE.MathUtils.clamp(targetPitch+y,-1.35,1.35);}
function step(forward,side=0){if(!depthAvailable)return;if(forward)targetPosition.add(new THREE.Vector3(Math.sin(targetYaw)*forward,0,-Math.cos(targetYaw)*forward));if(side)targetPosition.add(new THREE.Vector3(Math.cos(targetYaw)*side,0,Math.sin(targetYaw)*side));if(targetPosition.length()>.8)targetPosition.setLength(.8);}
function forwardRoom(){const links=rooms[current].links.filter(l=>order.includes(l.to));if(!links.length){moveRoom(1);return;}const nearest=links.reduce((best,link)=>{const angle=Math.atan2(Math.sin((link.u-.5)*Math.PI*2-targetYaw),Math.cos((link.u-.5)*Math.PI*2-targetYaw));return Math.abs(angle)<best.distance?{link,distance:Math.abs(angle)}:best;},{link:null,distance:Infinity});if(nearest.link)openRoom(nearest.link.to);}
canvas.addEventListener('pointerdown',event=>{pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});canvas.setPointerCapture(event.pointerId);dragging=true;previous={x:event.clientX,y:event.clientY};lastPinch=0;});
canvas.addEventListener('pointermove',event=>{if(!pointers.has(event.pointerId))return;pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});if(pointers.size===2){const [a,b]=[...pointers.values()];const distance=Math.hypot(a.x-b.x,a.y-b.y);if(lastPinch)zoom((lastPinch-distance)*.11);lastPinch=distance;previous=null;return;}if(!dragging)return;if(previous){turn((previous.x-event.clientX)*.004,(event.clientY-previous.y)*.004);}previous={x:event.clientX,y:event.clientY};});
function endPointer(event){pointers.delete(event.pointerId);dragging=pointers.size>0;previous=null;lastPinch=0;}
canvas.addEventListener('pointerup',endPointer);canvas.addEventListener('pointercancel',endPointer);canvas.addEventListener('wheel',event=>{if(active){event.preventDefault();zoom(event.deltaY*.045);}},{passive:false});
document.addEventListener('keydown',event=>{if(!active)return;const key=event.key.toLowerCase();if(['w','s','a','d','arrowup','arrowdown','arrowleft','arrowright','escape','+','-',' '].includes(key)){event.preventDefault();event.stopImmediatePropagation();}if(key==='escape')closeTour();else if(key===' ')forwardRoom();else if(key==='w')step(.12);else if(key==='s')step(-.12);else if(key==='a')step(0,-.12);else if(key==='d')step(0,.12);else if(key==='arrowleft')turn(-.16,0);else if(key==='arrowright')turn(.16,0);else if(key==='arrowup')turn(0,.12);else if(key==='arrowdown')turn(0,-.12);else if(key==='+')zoom(-8);else if(key==='-')zoom(8);},true);
el('enter-tour').onclick=startTour;el('tour-exit').onclick=closeTour;el('tour-left').onclick=()=>turn(-.22,0);el('tour-right').onclick=()=>turn(.22,0);el('tour-up').onclick=()=>step(.28);el('tour-down').onclick=()=>step(-.28);el('tour-center').onclick=()=>{targetYaw=targetPitch=0;targetFov=baseFov();targetPosition.set(0,0,0);};el('tour-prev').onclick=()=>moveRoom(-1);el('tour-next').onclick=()=>moveRoom(1);el('tour-zoom-in').onclick=()=>zoom(-8);el('tour-zoom-out').onclick=()=>zoom(8);el('tour-fullscreen').onclick=()=>document.fullscreenElement?document.exitFullscreen():tour.requestFullscreen?.();el('language').addEventListener('change',translate);translate();
