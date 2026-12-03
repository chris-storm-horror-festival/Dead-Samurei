const $ = (id) => document.getElementById(id);
const stage = $('stage');
const svg = $('annotationSvg');
const regionsLayer = $('regionsLayer');
const draftLine = $('draftLine');
const imageEl = $('backgroundImage');
const kikoMarker = $('kikoMarker');
const kikoHost = $('kiko3d');
const state = {
  imageFile: null, imageUrl: null, imageWidth: 0, imageHeight: 0,
  regions: [], selectedId: null, drawMode: false, draftPoints: [], undo: [],
  lighting: null, zoom: 1, kiko: {x: 50, y: 66, height: 1.8, visible: true},
  modelReady: false, model: null, mixer: null, clock: null, renderer: null,
};
const types = {
  floor: {label:'Bodenfläche', color:'#80c75a', hint:'Grün = begehbare Zone. Figuren dürfen sich hier bewegen.', walkable:true, collision:false},
  wall: {label:'Wand', color:'#7093d8', hint:'Blaue Fläche = Wand. Blockiert die Bewegung.', walkable:false, collision:true},
  object: {label:'Objekt / Möbel', color:'#c56b60', hint:'Rot = Möbel oder sichtbares Objekt. Kann Kollision und Interaktion haben.', walkable:false, collision:true},
  door: {label:'Tür / Übergang', color:'#d7a24f', hint:'Orange = Tür oder Übergang. Kann als Raumwechsel markiert werden.', walkable:false, collision:true},
  window: {label:'Fenster', color:'#65bdcb', hint:'Türkis = Fenster. In der Regel nicht begehbar, kann Lichtquelle sein.', walkable:false, collision:true},
  obstacle: {label:'Hindernis', color:'#cf79c2', hint:'Magenta = Hindernis / feste Kollisionszone.', walkable:false, collision:true},
  light: {label:'Lichtquelle', color:'#f0d56f', hint:'Gelb = sichtbare oder angenommene Lichtquelle. Wird in die Lichtanalyse übernommen.', walkable:false, collision:false},
  ceiling: {label:'Decke', color:'#aaaeb0', hint:'Grau = Deckenfläche. Nur als Raum- und Lichtmetadatum.', walkable:false, collision:false},
  stairs: {label:'Treppe', color:'#a68ad6', hint:'Violett = Treppe. Für Höhenwechsel und Stufen-Kollisionen.', walkable:true, collision:false},
  interactable: {label:'Interaktionspunkt', color:'#df9d60', hint:'Hellorange = Punkt, an dem Kiko etwas untersuchen oder benutzen kann.', walkable:false, collision:false},
};
const defaultDescription = {
  floor:'Begehbare Bodenfläche für Kiko.', wall:'Feste Wand. Bewegung und Sicht sollen hier begrenzt werden.',
  object:'Raumobjekt. Kollision prüfen und bei Bedarf Interaktion ergänzen.', door:'Türübergang. Kann beim Interagieren einen anderen Raum laden.',
  window:'Fensterfläche. Nicht begehbar; mögliches Lichtfeld.', obstacle:'Feste Kollisionszone.', light:'Lichtquelle für die spätere Beleuchtungsberechnung.',
  ceiling:'Deckenfläche des Raumes.', stairs:'Begehbare Treppe mit Höhenwechsel.', interactable:'Interaktionspunkt für Kiko.'
};

function setStatus(message) { $('appStatus').textContent = message; }
function setTab(tab) {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tab}`));
  if (tab === 'export') updateExportSummary();
}
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function safeName(value) {
  return String(value || 'level').trim().toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'level';
}
function setImageFile(file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { alert('Bitte ein JPG-, PNG- oder WEBP-Bild auswählen.'); return; }
  state.imageFile = file;
  if (state.imageUrl) URL.revokeObjectURL(state.imageUrl);
  state.imageUrl = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    state.imageWidth = image.naturalWidth; state.imageHeight = image.naturalHeight;
    imageEl.src = state.imageUrl;
    stage.style.aspectRatio = `${state.imageWidth} / ${state.imageHeight}`;
    stage.classList.remove('hidden'); $('emptyCanvas').classList.add('hidden');
    const ratio = state.imageWidth / state.imageHeight;
    $('stageDimensions').textContent = `${state.imageWidth} × ${state.imageHeight} PX`;
    $('imageInfo').textContent = `${file.name} · ${state.imageWidth} × ${state.imageHeight}px · ${(file.size/1024/1024).toFixed(2)} MB`;
    $('toolbarLevelName').textContent = $('levelName').value.toUpperCase();
    $('stage').style.width = '';
    renderRegions(); renderKikoPosition(); fitStage(); updateExportSummary();
    setStatus(`Hintergrund geladen · ${state.imageWidth} × ${state.imageHeight}px`);
    if (state.lighting) { state.lighting = null; $('analysisStatus').textContent = 'Bild geändert – bitte Lichtanalyse erneut ausführen.'; $('lightingResults').innerHTML = '<div class="empty-state compact">Die Analyse erscheint hier.</div>'; }
  };
  image.onerror = () => alert('Das Bild konnte nicht geladen werden.');
  image.src = state.imageUrl;
}
$('imageInput').addEventListener('change', e => setImageFile(e.target.files[0]));
$('emptyUploadBtn').addEventListener('click', () => $('imageInput').click());
$('loadSampleBtn').addEventListener('click', loadSample);
async function loadSample() {
  try {
    const response = await fetch('assets/sample_green_room.webp');
    if (!response.ok) throw new Error('Beispielbild nicht gefunden');
    const blob = await response.blob();
    setImageFile(new File([blob], 'secret-tales-green-room-example.webp', {type:'image/webp'}));
    $('levelName').value = 'Green Room'; $('roomName').value = 'Geheimes Zimmer'; $('levelDescription').value = 'Beispielszene aus Secret Tales. Markiere Boden, Wände, Regale, Tür und Lichtquellen.';
    $('toolbarLevelName').textContent = 'GREEN ROOM';
  } catch (error) { alert(`Beispiel konnte nicht geladen werden: ${error.message}`); }
}

function pointFromEvent(event) {
  const rect = svg.getBoundingClientRect();
  return {x: Math.max(0, Math.min(1000, (event.clientX - rect.left) / rect.width * 1000)), y: Math.max(0, Math.min(1000, (event.clientY - rect.top) / rect.height * 1000))};
}
function pushUndo() {
  state.undo.push(JSON.stringify({regions:state.regions, selectedId:state.selectedId}));
  if (state.undo.length > 35) state.undo.shift();
}
function setDrawMode(on) {
  state.drawMode = on;
  stage.classList.toggle('draw-mode', on);
  $('drawToggle').textContent = on ? '✓ Zeichnen beenden' : '＋ Freiform zeichnen';
  $('drawToggle').classList.toggle('primary', on);
  $('drawInstruction').classList.toggle('on', on);
  $('drawInstruction').textContent = on ? 'Zeichne mit gedrückter Maustaste eine Fläche. Beim Loslassen wird das Polygon gespeichert.' : 'Zeichenmodus aus. Aktiviere ihn und ziehe mit gedrückter Maustaste eine Fläche auf.';
  $('modeLabel').textContent = on ? 'FREIFORM ZEICHNEN' : 'AUSWAHL';
  if (!on) { state.draftPoints = []; draftLine.setAttribute('points',''); }
}
$('drawToggle').addEventListener('click', () => setDrawMode(!state.drawMode));
svg.addEventListener('pointerdown', event => {
  if (!state.drawMode || !state.imageFile) return;
  event.preventDefault(); svg.setPointerCapture(event.pointerId);
  state.draftPoints = [pointFromEvent(event)];
  draftLine.setAttribute('points', state.draftPoints.map(p=>`${p.x},${p.y}`).join(' '));
});
svg.addEventListener('pointermove', event => {
  if (!state.drawMode || !state.draftPoints.length) return;
  const p = pointFromEvent(event); const last = state.draftPoints[state.draftPoints.length-1];
  if (Math.hypot(p.x-last.x,p.y-last.y) > 3.2) state.draftPoints.push(p);
  draftLine.setAttribute('points', state.draftPoints.map(q=>`${q.x},${q.y}`).join(' '));
});
svg.addEventListener('pointerup', event => {
  if (!state.drawMode || !state.draftPoints.length) return;
  const pts = state.draftPoints.slice(); state.draftPoints = []; draftLine.setAttribute('points','');
  if (pts.length < 3) { setStatus('Fläche zu klein – mindestens 3 Punkte zeichnen.'); return; }
  pushUndo();
  const type = $('regionType').value;
  const region = {id:`zone-${Date.now()}-${Math.floor(Math.random()*999)}`, type, name:`${types[type].label} ${state.regions.length+1}`, description:defaultDescription[type], points:pts.map(p=>({x:+p.x.toFixed(2),y:+p.y.toFixed(2)})), walkable:types[type].walkable, collision:types[type].collision, collisionHeight: type==='object'||type==='wall'||type==='obstacle'?1.8:0, createdAt:new Date().toISOString()};
  state.regions.push(region); state.selectedId=region.id; renderRegions(); showRegionEditor(); updateExportSummary(); setStatus(`${types[type].label} markiert · ${pts.length} Stützpunkte`);
});
svg.addEventListener('pointercancel', () => { state.draftPoints=[]; draftLine.setAttribute('points',''); });

function renderRegions() {
  regionsLayer.innerHTML = '';
  for (const region of state.regions) {
    const type = types[region.type] || types.object;
    const poly = document.createElementNS('http://www.w3.org/2000/svg','polygon');
    poly.setAttribute('points',region.points.map(p=>`${p.x},${p.y}`).join(' '));
    poly.setAttribute('fill',type.color); poly.setAttribute('stroke',type.color); poly.setAttribute('class',`region-shape${region.id===state.selectedId?' selected':''}`); poly.dataset.id=region.id;
    poly.addEventListener('click', e => { if(state.drawMode)return; e.stopPropagation(); state.selectedId=region.id; renderRegions(); showRegionEditor(); });
    regionsLayer.appendChild(poly);
    const center = polygonCenter(region.points);
    const label = document.createElementNS('http://www.w3.org/2000/svg','text'); label.setAttribute('x',center.x); label.setAttribute('y',center.y); label.setAttribute('text-anchor','middle'); label.setAttribute('class','region-label'); label.textContent=region.name.slice(0,26); regionsLayer.appendChild(label);
  }
  $('regionCount').textContent=state.regions.length; $('stageRegionCount').textContent=`${state.regions.length} ZONEN`;
  $('regionList').innerHTML = state.regions.length ? '' : '<div class="empty-state compact">Noch keine Zonen.</div>';
  for (const region of state.regions) {
    const item=document.createElement('button'); item.type='button'; item.className=`region-item${region.id===state.selectedId?' selected':''}`;
    item.innerHTML=`<span class="swatch" style="background:${types[region.type].color}"></span><span><b>${escapeHtml(region.name)}</b><small>${escapeHtml(types[region.type].label)} · ${region.points.length} Punkte</small></span>`;
    item.addEventListener('click',()=>{state.selectedId=region.id;renderRegions();showRegionEditor();}); $('regionList').appendChild(item);
  }
  updateExportSummary();
}
function polygonCenter(points){return {x:points.reduce((s,p)=>s+p.x,0)/points.length,y:points.reduce((s,p)=>s+p.y,0)/points.length};}
function showRegionEditor() {
  const region=state.regions.find(r=>r.id===state.selectedId);
  $('emptySelection').classList.toggle('hidden',!!region); $('regionEditor').classList.toggle('hidden',!region);
  if(!region)return;
  $('regionName').value=region.name; $('regionDescription').value=region.description; $('regionWalkable').value=region.walkable===null?'auto':region.walkable?'yes':'no'; $('regionHeight').value=region.collisionHeight ?? 0;
  $('regionMeta').textContent=`${types[region.type].label} · ${region.points.length} Punkte · ID ${region.id}`;
}
function updateSelected(field,value){const r=state.regions.find(x=>x.id===state.selectedId);if(!r)return;pushUndo();r[field]=value;renderRegions();showRegionEditor();}
$('regionName').addEventListener('change',e=>updateSelected('name',e.target.value||'Zone'));
$('regionDescription').addEventListener('change',e=>updateSelected('description',e.target.value));
$('regionWalkable').addEventListener('change',e=>updateSelected('walkable',e.target.value==='auto'?types[state.regions.find(r=>r.id===state.selectedId)?.type||'object'].walkable:e.target.value==='yes'));
$('regionHeight').addEventListener('change',e=>updateSelected('collisionHeight',Math.max(0,Number(e.target.value)||0)));
$('regionType').addEventListener('change',e=>{const t=types[e.target.value];$('typeHint').innerHTML=`<span class="swatch" style="background:${t.color}"></span><span><b>${t.label}</b><small>${t.hint}</small></span>`;});
$('undoBtn').addEventListener('click',()=>{const prev=state.undo.pop();if(!prev)return;const parsed=JSON.parse(prev);state.regions=parsed.regions;state.selectedId=parsed.selectedId;renderRegions();showRegionEditor();setStatus('Letzte Änderung rückgängig gemacht.');});
$('deleteSelectedBtn').addEventListener('click',()=>{if(!state.selectedId)return;pushUndo();state.regions=state.regions.filter(r=>r.id!==state.selectedId);state.selectedId=null;renderRegions();showRegionEditor();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')setDrawMode(false);if((e.key==='Delete'||e.key==='Backspace')&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName))$('deleteSelectedBtn').click();});

// Kiko GLB preview: the model is only a scale/location reference and is omitted from level exports.
let threeCamera, threeScene, threeLight, kikoAnimationFrame;
async function initKikoRenderer(){
  let THREE, GLTFLoader;
  try {
    const modules = await Promise.all([import('three'), import('three/addons/loaders/GLTFLoader.js')]);
    THREE = modules[0]; GLTFLoader = modules[1].GLTFLoader;
  } catch (error) {
    console.warn('Three.js could not be loaded. The editor remains usable without the 3D Kiko preview.', error);
    $('kikoLoadState').innerHTML='<span class="status-dot"></span><span>3D-Vorschau offline – Internetverbindung erforderlich</span>';
    return;
  }
  state.clock = new THREE.Clock();
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true}); renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2)); renderer.setClearColor(0x000000,0); renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  kikoHost.appendChild(renderer.domElement); state.renderer=renderer;
  threeScene=new THREE.Scene(); threeCamera=new THREE.PerspectiveCamera(32,1,0.1,100); threeCamera.position.set(0,1.35,4.4); threeCamera.lookAt(0,0.92,0);
  threeScene.add(new THREE.HemisphereLight(0xdfe9d7,0x353a30,2.1));
  threeLight=new THREE.DirectionalLight(0xffedcf,2.3); threeLight.position.set(-2.2,4,3); threeLight.castShadow=true; threeScene.add(threeLight);
  const fill=new THREE.DirectionalLight(0xa6c0a1,.8); fill.position.set(2,2,-2); threeScene.add(fill);
  const loader=new GLTFLoader();
  loader.load('assets/kiko_rigged.glb',gltf=>{
    const root=gltf.scene; root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true; if(o.material){o.material.side=THREE.DoubleSide;}}});
    const box=new THREE.Box3().setFromObject(root); const size=box.getSize(new THREE.Vector3()); const center=box.getCenter(new THREE.Vector3());
    root.position.x-=center.x; root.position.z-=center.z; root.position.y-=box.min.y;
    root.userData.baseHeight=Math.max(.01,size.y); state.model=root; threeScene.add(root);
    if(gltf.animations?.length){state.mixer=new THREE.AnimationMixer(root); const idle=gltf.animations.find(a=>/idel|idle/i.test(a.name))||gltf.animations[0]; state.mixer.clipAction(idle).play();}
    state.modelReady=true; $('kikoLoadState').innerHTML='<span class="status-dot ready"></span><span>Kiko GLB geladen · Größenreferenz aktiv</span>';
    resizeKiko(); setKikoScale(); setStatus(`Kiko-Modell geladen · ${gltf.animations?.length||0} Animationsclips`);
  },undefined,error=>{
    console.warn('Kiko GLB load failed',error); $('kikoLoadState').innerHTML='<span class="status-dot"></span><span>GLB konnte nicht geladen werden – Internet/Datei prüfen</span>';
  });
  function render(){kikoAnimationFrame=requestAnimationFrame(render);const dt=state.clock ? state.clock.getDelta() : 0;if(state.mixer)state.mixer.update(dt);renderer.render(threeScene,threeCamera);} render();
  window.addEventListener('resize',resizeKiko);
}
function resizeKiko(){if(!state.renderer||!kikoHost.clientWidth||!kikoHost.clientHeight)return;state.renderer.setSize(kikoHost.clientWidth,kikoHost.clientHeight,false);threeCamera.aspect=kikoHost.clientWidth/kikoHost.clientHeight;threeCamera.updateProjectionMatrix();}
function setKikoScale(){if(!state.model)return;const desired=Number($('kikoHeight').value);const base=state.model.userData.baseHeight||1.8;const scale=desired/base;state.model.scale.setScalar(scale);$('kikoHeightLabel').textContent=`${desired.toFixed(2).replace('.',',')} m`;const roomH=Math.max(1,Number($('roomHeight').value)||2.4);const pxFactor=desired/roomH;const height=Math.max(90,Math.min(290,stage.clientHeight*pxFactor*.58));kikoMarker.style.height=`${height}px`;kikoMarker.style.width=`${height*.47}px`;resizeKiko();}
function renderKikoPosition(){kikoMarker.style.left=`${state.kiko.x}%`;kikoMarker.style.top=`${state.kiko.y}%`;kikoMarker.style.display=state.kiko.visible?'flex':'none';$('kikoX').value=Math.round(state.kiko.x);$('kikoY').value=Math.round(state.kiko.y);setKikoScale();}
$('kikoHeight').addEventListener('input',e=>{state.kiko.height=Number(e.target.value);setKikoScale();});
$('kikoX').addEventListener('change',e=>{state.kiko.x=Math.max(0,Math.min(100,Number(e.target.value)||0));renderKikoPosition();});
$('kikoY').addEventListener('change',e=>{state.kiko.y=Math.max(0,Math.min(100,Number(e.target.value)||0));renderKikoPosition();});
$('showKiko').addEventListener('change',e=>{state.kiko.visible=e.target.checked;renderKikoPosition();});
let kikoDrag=null;
kikoMarker.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();kikoDrag={x:e.clientX,y:e.clientY,startX:state.kiko.x,startY:state.kiko.y};kikoMarker.classList.add('dragging');kikoMarker.setPointerCapture(e.pointerId);});
kikoMarker.addEventListener('pointermove',e=>{if(!kikoDrag)return;const rect=stage.getBoundingClientRect();state.kiko.x=Math.max(0,Math.min(100,kikoDrag.startX+(e.clientX-kikoDrag.x)/rect.width*100));state.kiko.y=Math.max(0,Math.min(100,kikoDrag.startY+(e.clientY-kikoDrag.y)/rect.height*100));kikoMarker.style.left=`${state.kiko.x}%`;kikoMarker.style.top=`${state.kiko.y}%`;$('kikoX').value=Math.round(state.kiko.x);$('kikoY').value=Math.round(state.kiko.y);});
kikoMarker.addEventListener('pointerup',()=>{kikoDrag=null;kikoMarker.classList.remove('dragging');});
kikoMarker.addEventListener('pointercancel',()=>{kikoDrag=null;kikoMarker.classList.remove('dragging');});

function fitStage(){if(!state.imageWidth)return;const wrap=$('canvasWrap');const maxW=wrap.clientWidth-56;const maxH=wrap.clientHeight-56;let w=maxW,h=w/(state.imageWidth/state.imageHeight);if(h>maxH){h=maxH;w=h*(state.imageWidth/state.imageHeight);}stage.style.width=`${Math.max(220,w*state.zoom)}px`;stage.style.maxHeight='none';$('stageZoom').textContent=`${Math.round(state.zoom*100)}%`;setKikoScale();}
$('zoomIn').addEventListener('click',()=>{state.zoom=Math.min(2.5,state.zoom+.1);fitStage();});$('zoomOut').addEventListener('click',()=>{state.zoom=Math.max(.4,state.zoom-.1);fitStage();});$('fitBtn').addEventListener('click',()=>{state.zoom=1;fitStage();});window.addEventListener('resize',()=>{if(state.imageWidth)fitStage();});
$('levelName').addEventListener('input',e=>{$('toolbarLevelName').textContent=e.target.value.toUpperCase();});

// Local image luminance analysis; no external AI service is called.
function runLightingAnalysis(){
  if(!state.imageFile){alert('Bitte zuerst ein Raumfoto laden.');return null;}
  const image=new Image(); image.src=state.imageUrl;
  return new Promise(resolve=>{image.onload=()=>{
    const canvas=document.createElement('canvas');canvas.width=96;canvas.height=96;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,96,96);const data=ctx.getImageData(0,0,96,96).data;
    let total=0,bright=0,brightX=0,brightY=0,brightN=0;const cells=[];const cellSize=12;
    for(let cy=0;cy<8;cy++)for(let cx=0;cx<8;cx++){let sum=0,n=0;for(let y=cy*cellSize;y<(cy+1)*cellSize;y++)for(let x=cx*cellSize;x<(cx+1)*cellSize;x++){const i=(y*96+x)*4;const lum=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];sum+=lum;n++;total+=lum;if(lum>205){bright++;brightX+=x;brightY+=y;brightN++;}}cells.push({x:cx,y:cy,brightness:sum/n});}
    const average=total/(96*96);const top=cells.slice().sort((a,b)=>b.brightness-a.brightness).slice(0,4);let sx=0,sy=0;top.forEach(c=>{sx+=c.x+.5;sy+=c.y+.5;});const lightCenter={x:sx/top.length/8,y:sy/top.length/8};
    const markedLights=state.regions.filter(r=>r.type==='light').map(r=>({name:r.name,center:polygonCenter(r.points),description:r.description}));
    const dx=lightCenter.x-.5,dy=lightCenter.y-.5;let shadowDirection='mehrere Lichtbereiche / weich';if(Math.abs(dx)+Math.abs(dy)>.12){if(Math.abs(dx)>Math.abs(dy))shadowDirection=dx<0?'Schatten tendenziell nach rechts':'Schatten tendenziell nach links';else shadowDirection=dy<0?'Schatten tendenziell nach unten':'Schatten tendenziell nach oben';}
    const result={method:'lokale Helligkeitsanalyse + regelbasierte Auswertung',generatedAt:new Date().toISOString(),averageLuminance:+average.toFixed(1),brightPixelShare:+(bright/(96*96)*100).toFixed(2),estimatedBrightRegion:{x:+(lightCenter.x*100).toFixed(1),y:+(lightCenter.y*100).toFixed(1)},brightestImageCells:top.map(c=>({gridX:c.x,gridY:c.y,luminance:+c.brightness.toFixed(1)})),markedLightZones:markedLights,shadowDirectionHint:shadowDirection,ambientLight:Number($('ambientLight').value),shadowStrength:Number($('shadowStrength').value),colorTemperature:$('lightTemp').value,room:{width:Number($('roomWidth').value),depth:Number($('roomDepth').value),height:Number($('roomHeight').value)},limitations:'Keine echte Objektsegmentierung und keine 3D-Rekonstruktion. Die Helligkeitszentren sind Vorschläge; Lichtquellen bitte anhand des Fotos prüfen.'};
    state.lighting=result;
    $('analysisStatus').textContent=`Analyse fertig · Ø Helligkeit ${average.toFixed(0)}/255 · ${markedLights.length} markierte Lichtzone(n).`;
    $('lightingResults').innerHTML=`<div class="result-card"><b>Helligkeit im Bild</b><p>Durchschnitt ${average.toFixed(1)} / 255 · helle Pixel ${result.brightPixelShare}%</p></div><div class="result-card"><b>Hellster Bildbereich</b><p>Ungefähr bei X ${result.estimatedBrightRegion.x}% / Y ${result.estimatedBrightRegion.y}%</p></div><div class="result-card"><b>Schatten-Hinweis</b><p>${shadowDirection}. Richtung prüfen und Lichtzonen nach Bedarf manuell markieren.</p></div><div class="result-card"><b>Raum-Lichtzonen</b><p>${markedLights.length?markedLights.map(x=>escapeHtml(x.name)).join(', '):'Keine manuell markiert. Du kannst im Tab Markieren gelbe Lichtquellen einzeichnen.'}</p></div>`;
    setStatus('Lokale Licht- und Schattenanalyse abgeschlossen.');resolve(result);
  };image.onerror=()=>resolve(null);});
}
$('analyzeBtn').addEventListener('click',async()=>{ $('analyzeBtn').disabled=true;$('analyzeBtn').textContent='Analysiere …';try{await runLightingAnalysis();}finally{$('analyzeBtn').disabled=false;$('analyzeBtn').textContent='✦ Licht & Schatten analysieren';}});
$('ambientLight').addEventListener('input',e=>{$('ambientLabel').textContent=`${e.target.value}%`;if(state.lighting)state.lighting.ambientLight=Number(e.target.value);});$('shadowStrength').addEventListener('input',e=>{$('shadowLabel').textContent=`${e.target.value}%`;if(state.lighting)state.lighting.shadowStrength=Number(e.target.value);});$('lightTemp').addEventListener('change',e=>{if(state.lighting)state.lighting.colorTemperature=e.target.value;});

function collectLevelData(){
  const room={name:$('roomName').value,levelName:$('levelName').value,description:$('levelDescription').value,dimensionsMeters:{width:Number($('roomWidth').value),depth:Number($('roomDepth').value),height:Number($('roomHeight').value)}};
  const regions=state.regions.map(r=>({...r,center:polygonCenter(r.points),bounds:{minX:Math.min(...r.points.map(p=>p.x)),maxX:Math.max(...r.points.map(p=>p.x)),minY:Math.min(...r.points.map(p=>p.y)),maxY:Math.max(...r.points.map(p=>p.y))},walkable:r.walkable,collision:{enabled:!!r.collision||r.type==='wall'||r.type==='object'||r.type==='obstacle'||r.type==='door',heightMeters:Number(r.collisionHeight)||0}}));
  return {format:'secret-tales-pre-render-level',schemaVersion:'1.0.0',createdAt:new Date().toISOString(),room,background:{file:state.imageFile?.name||'background-image',widthPixels:state.imageWidth,heightPixels:state.imageHeight,renderMode:'fixed-camera-pre-render',coordinateSystem:'polygon vertices normalized from 0 to 1000 in image space'},regions,levelBuild:{walkableRegions:regions.filter(r=>r.walkable).map(r=>r.id),collisionRegions:regions.filter(r=>r.collision?.enabled).map(r=>r.id),doors:regions.filter(r=>r.type==='door').map(r=>r.id),interactables:regions.filter(r=>r.type==='interactable'||r.type==='door').map(r=>r.id)},kikoReference:{includedInLevel:false,positionPercent:{x:+state.kiko.x.toFixed(2),y:+state.kiko.y.toFixed(2)},referenceHeightMeters:+Number($('kikoHeight').value).toFixed(2),note:'Kiko dient ausschließlich als Größen- und Positionsreferenz im Editor. Das GLB-Modell wird nicht in den Level-Export übernommen.'},lighting:state.lighting||null};
}
function buildOverlaySvg(){
  let content=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">`;
  for(const r of state.regions){const t=types[r.type];content+=`<polygon points="${r.points.map(p=>`${p.x},${p.y}`).join(' ')}" fill="${t.color}" fill-opacity=".30" stroke="${t.color}" stroke-width="2.5"/><text x="${polygonCenter(r.points).x}" y="${polygonCenter(r.points).y}" text-anchor="middle" font-family="monospace" font-size="20" fill="white" stroke="#111" stroke-width="4" paint-order="stroke">${escapeHtml(r.name)}</text>`;}
  return content+'</svg>';
}
function buildReadme(data){
  const lines=[`# ${data.room.levelName || 'Secret Tales Level'}`,'',`**Raum:** ${data.room.name || 'Nicht angegeben'}`,`**Exportdatum:** ${new Date().toLocaleString('de-DE')}`,'', '## Raumbeschreibung',data.room.description||'Keine Beschreibung hinterlegt.','', '## Abmessungen',`- Breite: ${data.room.dimensionsMeters.width} m`,`- Tiefe: ${data.room.dimensionsMeters.depth} m`,`- Höhe: ${data.room.dimensionsMeters.height} m`,'', '## Markierte Flächen'];
  if(!data.regions.length)lines.push('Noch keine Flächen markiert.');
  data.regions.forEach((r,i)=>{lines.push(`### ${i+1}. ${r.name}`,`- Typ: ${types[r.type].label}`,`- Begehbar: ${r.walkable?'Ja':'Nein'}`,`- Kollisionshöhe: ${r.collision.heightMeters} m`,`- Polygonpunkte: ${r.points.length}`,`- Beschreibung: ${r.description||'Keine Beschreibung'}`,'');});
  lines.push('## Kiko-Größenreferenz',`- Referenzgröße: ${data.kikoReference.referenceHeightMeters} m`,`- Position auf dem Hintergrund: X ${data.kikoReference.positionPercent.x}% / Y ${data.kikoReference.positionPercent.y}%`,'- Das Kiko-GLB wurde absichtlich NICHT in den Level-Export aufgenommen. Es diente nur zum Prüfen der Größenverhältnisse.','');
  lines.push('## Licht & Schatten');if(data.lighting){lines.push(`- Methode: ${data.lighting.method}`,`- Durchschnittliche Bildhelligkeit: ${data.lighting.averageLuminance}/255`,`- Erkannte helle Pixel: ${data.lighting.brightPixelShare}%`,`- Heller Bildbereich: X ${data.lighting.estimatedBrightRegion.x}% / Y ${data.lighting.estimatedBrightRegion.y}%`,`- Schatten-Hinweis: ${data.lighting.shadowDirectionHint}`,`- Umgebungslicht: ${data.lighting.ambientLight}%`,`- Schattenstärke: ${data.lighting.shadowStrength}%`,`- Farbtemperatur: ${data.lighting.colorTemperature}`);}else lines.push('Noch keine Lichtanalyse ausgeführt.');
  lines.push('','## Exportstruktur','- `background/`: Original-Hintergrundbild (falls ausgewählt)','- `level/level.json`: Raum-, Polygon-, Begehbarkeits- und Kollisionsdaten','- `lighting/lighting-analysis.json`: Analysewerte (falls ausgewählt)','- `preview/regions.svg`: Markierungs-Vorschau (falls ausgewählt)','','## Technische Hinweise','- Die Kameraansicht ist ein festes Pre-Render-Bild. Polygone liegen in normierten Bildkoordinaten (0–1000).','- Bodenflächen definieren mögliche Laufzonen. Wand-, Objekt-, Hindernis- und Türflächen sind Kollisionskandidaten.','- Die Zonen müssen im Spiel-Engine-Import ggf. in 3D-Geometrie / Navigationsdaten übersetzt werden.','- Die Lichtanalyse ist eine lokale Helligkeitsheuristik, keine generative KI und keine automatische 3D-Rekonstruktion. Bitte Vorschläge anhand des realen Raums kontrollieren.','');
  return lines.join('\n');
}
function updateExportSummary(){const selected=['expImage','expJson','expLighting','expSvg','expReadme','expKiko'].filter(id=>$(id)?.checked).length;$('exportSummary').textContent=`${state.regions.length} Zonen · ${state.imageFile?`${state.imageWidth} × ${state.imageHeight}px`:'Hintergrund noch nicht geladen'} · ${selected} Exportdateien ausgewählt`;}
document.querySelectorAll('.export-check input').forEach(el=>el.addEventListener('change',updateExportSummary));
async function exportZip(){
  if(!state.imageFile){alert('Bitte zuerst ein Hintergrundbild laden.');return;}
  const wanted=['expImage','expJson','expLighting','expSvg','expReadme','expKiko'].some(id=>$(id).checked);if(!wanted){alert('Bitte mindestens eine Exportdatei auswählen.');return;}
  $('exportBtn').disabled=true;$('exportBtn').textContent='ZIP wird erstellt …';$('exportStatus').textContent='Dateien werden vorbereitet …';
  try{
    if($('expLighting').checked&&!state.lighting)await runLightingAnalysis();
    const zip=new JSZip();const root=zip.folder(safeName($('levelName').value));const data=collectLevelData();
    if($('expImage').checked)root.folder('background').file(state.imageFile.name.replace(/[\\/:*?"<>|]/g,'_'),state.imageFile);
    if($('expJson').checked)root.folder('level').file('level.json',JSON.stringify(data,null,2));
    if($('expLighting').checked)root.folder('lighting').file('lighting-analysis.json',JSON.stringify(state.lighting||{status:'not-run'},null,2));
    if($('expSvg').checked)root.folder('preview').file('regions.svg',buildOverlaySvg());
    if($('expReadme').checked)root.file('README.md',buildReadme(data));
    if($('expKiko').checked)root.folder('reference').file('kiko-scale-reference.json',JSON.stringify(data.kikoReference,null,2));
    $('exportStatus').textContent='ZIP wird komprimiert …';
    const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:6}},meta=>{$('exportStatus').textContent=`ZIP wird erstellt … ${Math.round(meta.percent)}%`;});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`${safeName($('levelName').value)}-pre-render-level.zip`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
    $('exportStatus').textContent=`Fertig · ${(blob.size/1024/1024).toFixed(2)} MB · Download gestartet.`;setStatus('Level-ZIP erfolgreich erstellt.');
  }catch(error){console.error(error);$('exportStatus').textContent=`Exportfehler: ${error.message}`;alert(`ZIP-Export fehlgeschlagen: ${error.message}`);}finally{$('exportBtn').disabled=false;$('exportBtn').textContent='ZIP erstellen und herunterladen ↓';}
}
$('exportBtn').addEventListener('click',exportZip);$('exportTopBtn').addEventListener('click',()=>{setTab('export');exportZip();});

// Default sample room loads immediately so the editor opens ready to explore.
initKikoRenderer();
loadSample();
setTimeout(()=>fitStage(),400);
