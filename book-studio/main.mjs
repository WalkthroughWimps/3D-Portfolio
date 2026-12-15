import * as THREE from './vendor/three.module.js';
import {OrbitControls} from './vendor/OrbitControls.js';
import {configureBookDimensions} from './engine/page-geometry.mjs';
import {updateBookProgressLimit} from './engine/binding-model.mjs';
import {createSourceBook} from './engine/source-book-rig.mjs';
import {createFeltSurface} from './engine/felt-material.mjs';
import {PageTurnInput} from './engine/page-turn-input.mjs';
import {openPrintPdf,choosePrintBox} from './engine/print-import.mjs';
import {collectionLayout} from './engine/collection-layout.mjs';

const palette=[
  {name:'Cobalt',color:'#52677b'},{name:'Burgundy',color:'#762b3d'},{name:'Orange',color:'#b4662e'},
  {name:'Mustard',color:'#a88932'},{name:'Teal',color:'#287477'},{name:'Navy',color:'#263f61'},
  {name:'Purple',color:'#674575'},{name:'Black',color:'#262626'},{name:'White',color:'#f7f5ed'},
  {name:'Brown',color:'#70462f'},{name:'Forest green',color:'#355c42'},{name:'Red',color:'#9b3438'}
];
const defaults={width:1.42,height:2,sheets:9,pageThickness:.0015,coverThickness:.022,coverFlex:.22,bookFlex:.25,
  jointInset:.08,jointDepth:.45,spineRound:.55,spineLift:.35,spineMobility:.65,overhang:.025,spineType:'sewn',
  coverMaterial:'woven',pageMaterial:'paper',pageColor:'#f0eadb',coverStrength:.8,coverScale:1,coverInk:.9,pageStrength:1,pageScale:1,pageInk:1};
const randomCoverColor=(books=[])=>{const used=new Set(books.map(book=>book.coverColor)),available=palette.filter(item=>!used.has(item.color)),choices=available.length?available:palette;return choices[Math.floor(Math.random()*choices.length)].color;};
const makeStack=(id,name,color=null,settings={})=>{const cover=color||randomCoverColor();return {id,name,settings:{...defaults,...settings},books:[{id:`${id}-book-1`,coverColor:cover,edgeColor:cover,matchCoverEdge:true}]};};let stacks=[makeStack('stack-1','Stack 1')];
let currentStackId=stacks[0].id,entries=[],selected=null,view='spread',progress=-1,requestedProgress=-1;
let artTextures=new Map(),artUrls=[],pdfSources={interior:null,cover:null},sourceFiles={interior:null,cover:null,artwork:[],coverWrapImage:null,insideCoverImage:null},pdfPageAssets=new Map(),imagePageAssets=new Map(),genericArtworkKeys=new Set(),pendingPdfFiles=new Set(),pdfLoadOrder=[],activePdfFiles=new Set(),interiorPageOrder=[],pageThumbs=new Map(),coverPanels=null,coverWrapSource=null,insideCoverSource=null,coverImageInsideFromSource=false,spineArtworkBoundsInitialized=false,pageSurface=null,coverSurface=null,bookRoot=null,animationFrame=0,cameraMotion=null,pendingPageClick=null,pointerStart=null,pointerMoved=false,pageThumbnailJob=0;
let pageThumbnailQueue=[],pageThumbnailPending=new Map(),pageThumbnailRendering=false;
const turnInput=new PageTurnInput();
const canvas=document.querySelector('#scene'),renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(35,1,.03,100),controls=new OrbitControls(camera,canvas);
controls.enableDamping=true;controls.dampingFactor=.075;controls.target.set(0,0,0);controls.addEventListener('change',invalidate);
scene.add(new THREE.HemisphereLight(0xffffff,0x66717b,2));
const key=new THREE.DirectionalLight(0xffffff,2.4);key.position.set(-3,5,7);scene.add(key);
const fill=new THREE.DirectionalLight(0xe0eaff,1.1);fill.position.set(4,2,-3);scene.add(fill);

function activeStack(){return stacks.find(stack=>stack.id===currentStackId)||stacks[0];}
function resize(){const r=canvas.getBoundingClientRect(),w=Math.max(1,r.width),h=Math.max(1,r.height);renderer.setSize(w,h,false);const aspectChanged=Math.abs(camera.aspect-w/h)>.01;camera.aspect=w/h;camera.updateProjectionMatrix();if(aspectChanged&&selected===null&&entries.length)fit(false,true);invalidate();}
new ResizeObserver(resize).observe(canvas);
const blankCanvas=document.createElement('canvas');blankCanvas.width=blankCanvas.height=128;const blankContext=blankCanvas.getContext('2d');blankContext.fillStyle='#fff';blankContext.fillRect(0,0,128,128);blankContext.globalAlpha=.035;blankContext.fillStyle='#756d60';for(let i=0;i<250;i++)blankContext.fillRect(Math.random()*128,Math.random()*128,1,1);blankContext.globalAlpha=1;
const blankArtTexture=new THREE.CanvasTexture(blankCanvas);blankArtTexture.colorSpace=THREE.SRGBColorSpace;blankArtTexture.userData.placeholder=true;
function texture(file){return artTextures.get(file)||blankArtTexture;}
const previewMaxSize=()=>Math.min(Number(document.querySelector('#preview-resolution')?.value)||2000,renderer.capabilities.maxTextureSize||2800);
const unitToMm=()=>document.querySelector('#dimension-units').value==='in'?25.4:1;
const uiLengthToScene=value=>Number(value)*unitToMm()/100;
const sceneLengthToUi=value=>value*100/unitToMm();
function updateUnitBounds(){const factor=unitToMm(),ranges={width:[10,1000],height:[10,1000],'page-thickness':[.05,3],'cover-thickness':[.4,5],'joint-inset':[1.5,24],overhang:[.5,7]};for(const [id,[min,max]] of Object.entries(ranges)){const el=document.querySelector(`#${id}`);el.min=(min/factor).toFixed(3);el.max=(max/factor).toFixed(3);el.step=id==='width'||id==='height'?'0.1':id==='page-thickness'?'0.01':'0.1';}}
function pdfInsets(){return Object.fromEntries(['top','right','bottom','left'].map(side=>[side,Number(document.querySelector(`#inset-${side}`).value)||0]));}
function disposeBooks(){for(const entry of entries)entry.model.dispose();entries=[];if(pageSurface){pageSurface.dispose();pageSurface=null;}if(coverSurface){coverSurface.dispose();coverSurface=null;}if(bookRoot){scene.remove(bookRoot);bookRoot=null;}}
function makeBooks({animate=false,preserveView=false}={}){
  const previous=preserveView?{camera:camera.position.clone(),target:controls.target.clone(),selected,progress,requestedProgress}:null;
  const stack=activeStack();disposeBooks();configureBookDimensions({width:stack.settings.width,height:stack.settings.height,sheets:stack.settings.sheets});updateBookProgressLimit();
  pageSurface=createFeltSurface({type:stack.settings.pageMaterial,strength:stack.settings.pageStrength,scale:stack.settings.pageScale,ink:stack.settings.pageInk});
  coverSurface=createFeltSurface({type:stack.settings.coverMaterial,strength:stack.settings.coverStrength,scale:stack.settings.coverScale,ink:stack.settings.coverInk});
  bookRoot=new THREE.Group();bookRoot.userData.bookRoot=true;scene.add(bookRoot);
  entries=stack.books.map((record,index)=>{
    const model=createSourceBook({grade:index+1,pageSurface,coverSurface,texture,coverColor:record.coverColor,edgeColor:record.matchCoverEdge===false?record.edgeColor:record.coverColor,pageColor:stack.settings.pageColor,binding:stack.settings});
    model.group.userData.bookIndex=index;bookRoot.add(model.group);model.setArtwork(texture);model.update(-1);
    return {record,model,pose:null,rotation:new THREE.Quaternion(),flip:backsShown?Math.PI:0};
  });
  selected=previous&&previous.selected<entries.length?previous.selected:null;
  progress=selected===null?-1:Math.max(-1,Math.min(stack.settings.sheets+1,previous.progress));
  requestedProgress=selected===null?-1:Math.max(-1,Math.min(stack.settings.sheets+1,previous.requestedProgress));
  turnInput.setLimits(-1,stack.settings.sheets+1);turnInput.reset(requestedProgress);
  if(selected!==null)entries[selected].model.update(progress);
  poseBooks();
  if(previous){cameraMotion=null;camera.position.copy(previous.camera);controls.target.copy(previous.target);}
  else fit(animate);
  syncStackSelect();syncControlsFromSettings();updateAutoSpineWidth();applyCoverPanels();applyInsideCoverArtwork();renderPalette();updateLabels();invalidate();
}

const layoutControls = [...document.querySelectorAll('[data-layout]')];
const spreadHandle = document.querySelector('#spread-handle');
const backButton = document.querySelector('#book-backs');
const faceForward = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
const flipAxis = new THREE.Vector3(0, 0, 1);
const flipRotation = new THREE.Quaternion();
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let layout, spreadDrag = null, backsShown = false, lastFrame = 0;

function readLayout() {
  return Object.fromEntries(layoutControls.map(input => [
    input.dataset.layout,
    input.type === 'checkbox' ? input.checked : input.type === 'range' ? input.valueAsNumber : input.value,
  ]));
}

function syncLayoutControls() {
  const spread = view === 'spread';
  const collectionVisible = entries.length > 1 && selected === null;
  document.querySelector('#spread-tools').hidden = !spread || !collectionVisible;
  document.querySelector('#grid-tools').hidden = spread || !collectionVisible;
  document.querySelector('#contact-option').hidden = !spread || !collectionVisible;
  backButton.disabled = !entries.length;
  document.querySelector('#shape-amount').disabled = document.querySelector('#spread-layout').value === 'straight';
  for (const input of layoutControls) {
    if (input.type !== 'range') continue;
    const suffix = ['pitch', 'yaw', 'roll'].includes(input.dataset.layout) ? '°' : '%';
    input.nextElementSibling.value = input.value + suffix;
    input.setAttribute('aria-valuetext', input.value + suffix);
  }
}

function setBacks(show) {
  backsShown = show;
  backButton.setAttribute('aria-pressed', String(show));
  backButton.textContent = show ? 'Show fronts' : 'Show backs';
  updateLabels();
  invalidate();
}

function restoreLayout(ui) {
  const saved = ui.layout || {
    horizontal: ui.spreadLayout === 'row' ? 60 : undefined,
    vertical: ui.spreadLayout ? 4 : undefined,
    roll: ui.spreadLayout ? 3 : undefined,
    columns: ui.gridColumns,
  };
  for (const input of layoutControls) {
    const value = saved[input.dataset.layout];
    if (input.type === 'checkbox') input.checked = typeof value === 'boolean' ? value : input.defaultChecked;
    else if (input.type === 'range') input.value = Number.isFinite(value) ? value : input.defaultValue;
    else input.value = [...input.options].some(option => option.value === value) ? value : input.options[0].value;
  }
  setBacks(ui.backsShown === true);
}

function poseBooks(immediate = false) {
  const settings = readLayout();
  const { width, height } = activeStack().settings;
  const count = entries.length;
  const grid = view === 'grid';
  const columns = Math.max(1, Math.min(count, settings.columns === 'auto'
    ? (camera.aspect > 1.25 ? 3 : 2) : Number(settings.columns)));
  const halfSize = count ? new THREE.Vector3(...entries[0].model.closedBounds(1).max) : new THREE.Vector3();
  layout = collectionLayout({ count, width, height, halfSize, grid, columns, settings });
  const size = Math.max(width, height);
  entries.forEach((entry, index) => {
    const { group } = entry.model;
    const showingArtwork = selected === null || selected === index;
    entry.model.setArtworkEnabled(showingArtwork);
    const previous = entry.pose;
    if (selected === null) entry.pose = layout.poses[index];
    else if (selected === index) entry.pose = { position: new THREE.Vector3(), quaternion: faceForward, scale: 1 };
    else {
      const sibling = index < selected ? index : index - 1;
      const side = sibling % 2 === 0 ? -1 : 1;
      const pair = Math.floor(sibling / 2);
      const column = Math.floor(pair / 2);
      entry.pose = {
        position: new THREE.Vector3(side * width * (.94 + column * .44), (pair % 2 === 0 ? .2 : -.2) * height, -size * (.8 + column * .2)),
        quaternion: faceForward,
        scale: .34 / (1 + column * .12),
      };
    }
    if (immediate || !previous) {
      group.position.copy(entry.pose.position);
      entry.rotation.copy(entry.pose.quaternion);
      group.scale.setScalar(entry.pose.scale);
    }
  });
  syncLayoutControls();
  invalidate();
}

function animateBooks(seconds) {
  const mix = reduceMotion.matches ? 1 : 1 - Math.exp(-12 * seconds);
  let animating = false;
  for (const entry of entries) {
    const { group } = entry.model;
    const { position, quaternion, scale } = entry.pose;
    const flip = backsShown ? Math.PI : 0;
    const moving = group.position.distanceToSquared(position) > 1e-6
      || entry.rotation.angleTo(quaternion) > .001 || Math.abs(group.scale.x - scale) > .001
      || Math.abs(entry.flip - flip) > .002;
    const step = moving ? mix : 1;
    group.position.lerp(position, step);
    entry.rotation.slerp(quaternion, step);
    group.scale.setScalar(THREE.MathUtils.lerp(group.scale.x, scale, step));
    entry.flip = THREE.MathUtils.lerp(entry.flip, flip, step);
    group.quaternion.copy(entry.rotation).multiply(flipRotation.setFromAxisAngle(flipAxis, entry.flip));
    animating ||= moving && step < 1;
  }
  return animating;
}

function positionSpreadHandle() {
  const last = entries.at(-1);
  const visible = view === 'spread' && selected === null && entries.length > 1;
  spreadHandle.hidden = !visible;
  if (!visible) return;
  camera.updateMatrixWorld();
  const anchor = last.model.group.position.clone();
  anchor.x += last.pose.extent.x;
  const projected = anchor.project(camera);
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const x = (projected.x + 1) * width / 2 + 22, y = (1 - projected.y) * height / 2;
  spreadHandle.style.left = Math.min(width - 19, Math.max(19, x)) + 'px';
  spreadHandle.style.top = Math.min(height - 96, Math.max(105, y)) + 'px';
}

function fit(animate = true, preserveOrbit = false) {
  poseBooks();
  const { width, height } = activeStack().settings;
  const selectedBook = selected !== null;
  const size = Math.max(width, height);
  const target = new THREE.Vector3();
  const direction = new THREE.Vector3(0, 0, 1);
  if (preserveOrbit) direction.copy(camera.position).sub(controls.target).normalize();
  let distance = Math.max(.8, size * 2.5, width * 1.9 / camera.aspect);
  if (!selectedBook && entries.length) {
    layout.bounds.getCenter(target);
    const half = layout.bounds.getSize(new THREE.Vector3()).multiplyScalar(.5);
    const right = new THREE.Vector3(1, 0, 0);
    if (Math.abs(direction.y) < .9999) right.crossVectors(camera.up, direction).normalize();
    const up = new THREE.Vector3().crossVectors(direction, right).normalize();
    const radius = axis => Math.abs(axis.x) * half.x + Math.abs(axis.y) * half.y + Math.abs(axis.z) * half.z;
    const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    distance = Math.max(.8, radius(direction) + 1.38 * Math.max(radius(up) / tangent, radius(right) / (tangent * camera.aspect)));
  }
  controls.minDistance = Math.max(.2, distance * .48);
  controls.maxDistance = Math.max(28, distance * 3.5);
  camera.far = Math.max(100, distance * 6);
  camera.updateProjectionMatrix();
  const destination = target.clone().addScaledVector(direction, distance);
  if (animate && !reduceMotion.matches) {
    cameraMotion = {from:camera.position.clone(),to:destination,targetFrom:controls.target.clone(),targetTo:target,start:performance.now(),duration:420};
  } else {
    cameraMotion = null;
    camera.position.copy(destination);
    controls.target.copy(target);
    controls.update();
  }
  invalidate();
}

function pointerOnPlane(event, plane) {
  const rect = canvas.getBoundingClientRect();
  const pointer = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(pointer, camera);
  return raycaster.ray.intersectPlane(plane, new THREE.Vector3());
}

function bindCompositionControls() {
  for (const input of layoutControls) {
    input.addEventListener('input', () => poseBooks());
    input.addEventListener('change', () => fit(true, true));
  }
  backButton.addEventListener('click', () => {
    if (!backsShown && selected !== null) {
      clearTimeout(pendingPageClick);
      pendingPageClick = null;
      progress = requestedProgress = -1;
      turnInput.reset(-1);
      entries[selected].model.update(-1);
    }
    setBacks(!backsShown);
  });
  spreadHandle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || spreadDrag) return;
    const last = entries.at(-1);
    if (!last || entries.length < 2) return;
    cameraMotion = null;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), last.model.group.position);
    const start = pointerOnPlane(event, plane);
    if (!start) return;
    const lastPose = last.pose;
    spreadDrag = { id: event.pointerId, plane, start, settings: readLayout(), scale: lastPose.scale };
    controls.enabled = false;
    spreadHandle.setPointerCapture(event.pointerId);
  });
  spreadHandle.addEventListener('pointermove', event => {
    if (spreadDrag?.id !== event.pointerId) return;
    const { plane, start, settings, scale } = spreadDrag;
    const point = pointerOnPlane(event, plane);
    if (!point) return;
    const intervals = entries.length - 1;
    const { height } = activeStack().settings;
    const width = entries[0].model.closedBounds(1).max[0] * 2;
    document.querySelector('#spread-horizontal').value = settings.horizontal + (point.x - start.x) * 100 / (width * scale * intervals);
    document.querySelector('#spread-vertical').value = settings.vertical + (point.y - start.y) * 100 / (height * scale * intervals);
    poseBooks();
  });
  spreadHandle.addEventListener('lostpointercapture', () => {
    spreadDrag = null;
    controls.enabled = true;
    fit(true, true);
  });
}

function invalidate(){if(animationFrame)return;animationFrame=requestAnimationFrame(tick);}
function tick(now){animationFrame=0;const seconds=lastFrame?Math.min(.05,(now-lastFrame)/1000):1/60;lastFrame=now;let active=controls.update();if(cameraMotion){const t=Math.min(1,(performance.now()-cameraMotion.start)/cameraMotion.duration),e=t*t*(3-2*t);camera.position.lerpVectors(cameraMotion.from,cameraMotion.to,e);controls.target.lerpVectors(cameraMotion.targetFrom,cameraMotion.targetTo,e);camera.lookAt(controls.target);if(t>=1)cameraMotion=null;else active=true;}
  if(selected!==null){if(!turnInput.settle(performance.now()))requestedProgress=turnInput.target;const delta=requestedProgress-progress;if(Math.abs(delta)>.001){progress+=delta*Math.min(1,.22);active=true;}else progress=requestedProgress;entries[selected]?.model.update(progress);updateNearbyPdfArtwork();updateLabels();}
  active=animateBooks(seconds)||active;
  positionSpreadHandle();
  renderer.render(scene,camera);if(active)invalidate();else lastFrame=0;
}
function renderPalette(){const host=document.querySelector('#cover-colors');host.replaceChildren();for(const item of palette){const button=document.createElement('button');button.type='button';button.className='color-swatch';button.style.setProperty('--swatch',item.color);button.setAttribute('aria-label',item.name);button.title=item.name;button.textContent=item.name;button.addEventListener('click',()=>setCoverColor(item.color));host.append(button);}}
function drawImageRegion(source,x,width){
  const height=source.height||source.naturalHeight;return cropArtworkRegion(source,x,0,width,height);
}
function cropArtworkRegion(source,x,y,width,height){const maxSize=previewMaxSize(),scale=Math.min(1,maxSize/Math.max(width,height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));canvas.getContext('2d',{alpha:false}).drawImage(source,x,y,width,height,0,0,canvas.width,canvas.height);return canvas;}
function updateAutoSpineWidth(){if(!coverWrapSource||!document.querySelector('#auto-spine-width').checked)return;const settings=activeStack().settings,mm=settings.sheets*(settings.pageThickness+.0001)*100;document.querySelector('#spine-width-mm').value=mm.toFixed(1);}
function estimatedSpineArtworkBounds(width){const bookWidth=Number(document.querySelector('#width').value)*unitToMm(),spine=Math.max(.1,Number(document.querySelector('#spine-width-mm').value)||0),panelPx=width*bookWidth/(bookWidth*2+spine);return {left:panelPx/width*100,right:(width-panelPx)/width*100};}
function initializeSpineArtworkBounds(source){if(spineArtworkBoundsInitialized||!document.querySelector('#manual-spine-artwork').checked||!source)return;const width=source.width||source.naturalWidth,bounds=estimatedSpineArtworkBounds(width);document.querySelector('#spine-art-left').value=bounds.left.toFixed(2);document.querySelector('#spine-art-right').value=bounds.right.toFixed(2);spineArtworkBoundsInitialized=true;}
function applyCoverPanels(){
  const direction=document.querySelector('#cover-direction').value;
  if(coverWrapSource){
    const source=coverWrapSource.image,width=source.width||source.naturalWidth,bookWidth=Number(document.querySelector('#width').value)*unitToMm(),spine=Math.max(.1,Number(document.querySelector('#spine-width-mm').value)||0),estimatedPanelPx=width*bookWidth/(bookWidth*2+spine),manual=document.querySelector('#manual-spine-artwork').checked,leftEdge=manual?width*Number(document.querySelector('#spine-art-left').value)/100:estimatedPanelPx,rightEdge=manual?width*Number(document.querySelector('#spine-art-right').value)/100:width-estimatedPanelPx;
    if(!(leftEdge>0&&rightEdge>leftEdge&&rightEdge<width)){printStatus('Spine artwork edges must be ordered inside the wrap: left edge, spine, then right edge.');return;}
    const left=drawImageRegion(source,0,leftEdge),spineCanvas=drawImageRegion(source,leftEdge,rightEdge-leftEdge),right=drawImageRegion(source,rightEdge,width-rightEdge);
    if(!genericArtworkKeys.has('back.jpg'))setArtworkTexture('back.jpg',canvasTexture(direction==='ltr'?left:right));
    if(!genericArtworkKeys.has('spine.jpg'))setArtworkTexture('spine.jpg',canvasTexture(spineCanvas));
    if(!genericArtworkKeys.has('front.jpg'))setArtworkTexture('front.jpg',canvasTexture(direction==='ltr'?right:left));
  }else if(coverPanels){if(!genericArtworkKeys.has('back.jpg'))setArtworkTexture('back.jpg',canvasTexture(direction==='ltr'?coverPanels.left:coverPanels.right));if(!genericArtworkKeys.has('spine.jpg'))setArtworkTexture('spine.jpg',canvasTexture(coverPanels.spine));if(!genericArtworkKeys.has('front.jpg'))setArtworkTexture('front.jpg',canvasTexture(direction==='ltr'?coverPanels.right:coverPanels.left));}
}
function applyInsideCoverArtwork(){if(!insideCoverSource)return;const source=insideCoverSource.image,width=(source.width||source.naturalWidth)/2,direction=document.querySelector('#cover-direction').value,left=drawImageRegion(source,0,width),right=drawImageRegion(source,width,width);if(!genericArtworkKeys.has('inside-back.jpg'))setArtworkTexture('inside-back.jpg',canvasTexture(direction==='ltr'?left:right));if(!genericArtworkKeys.has('inside-front.jpg'))setArtworkTexture('inside-front.jpg',canvasTexture(direction==='ltr'?right:left));}
function activeBookRecord(){return selected===null?activeStack().books[0]:entries[selected]?.record;}
function syncCoverColorControls(){const record=activeBookRecord();document.querySelector('#cover-color').disabled=!record;document.querySelector('#cover-edge-color').disabled=!record||record.matchCoverEdge!==false;document.querySelector('#cover-edge-match').disabled=!record;if(!record)return;document.querySelector('#cover-color').value=record.coverColor;document.querySelector('#cover-edge-color').value=record.edgeColor||record.coverColor;document.querySelector('#cover-edge-match').checked=record.matchCoverEdge!==false;}
function setCoverColor(color){if(selected===null&&entries.length===0)addToStack();if(selected===null)focusBook(0);if(selected===null)return;const entry=entries[selected];entry.record.coverColor=color;entry.model.setCoverColor(color);if(entry.record.matchCoverEdge!==false)entry.model.setCoverEdgeColor(color);syncCoverColorControls();updatePaletteSelection();invalidate();}
function setCoverEdgeColor(color){if(selected===null)focusBook(0);if(selected===null)return;const entry=entries[selected];entry.record.edgeColor=color;entry.record.matchCoverEdge=false;entry.model.setCoverEdgeColor(color);syncCoverColorControls();invalidate();}
function setCoverEdgeMatch(matches){if(selected===null)focusBook(0);if(selected===null)return;const entry=entries[selected];entry.record.matchCoverEdge=matches;entry.model.setCoverEdgeColor(matches?entry.record.coverColor:(entry.record.edgeColor||entry.record.coverColor));syncCoverColorControls();invalidate();}
function updatePaletteSelection(){const color=selected===null?activeStack().books[0]?.coverColor:entries[selected]?.record.coverColor;document.querySelectorAll('.color-swatch').forEach(button=>button.setAttribute('aria-pressed',String(color===button.style.getPropertyValue('--swatch'))));}
function syncStackSelect(){const select=document.querySelector('#stack-select'),value=currentStackId;select.replaceChildren(...stacks.map(stack=>{const option=document.createElement('option');option.value=stack.id;option.textContent=stack.name;return option;}));select.value=value;document.querySelector('#book-list').dataset.signature='';}
function syncControlsFromSettings(){
  const settings=activeStack().settings,keys={'page-thickness':'pageThickness','cover-thickness':'coverThickness','cover-flex':'coverFlex','book-flex':'bookFlex','spine-type':'spineType','spine-round':'spineRound','spine-lift':'spineLift','spine-mobility':'spineMobility','joint-depth':'jointDepth','joint-inset':'jointInset','cover-material':'coverMaterial','page-material':'pageMaterial','page-color':'pageColor','cover-strength':'coverStrength','cover-scale':'coverScale','cover-ink':'coverInk','page-strength':'pageStrength','page-scale':'pageScale','page-ink':'pageInk'};
  for(const id of ['width','height','sheets','page-thickness','cover-thickness','cover-flex','book-flex','spine-type','spine-round','spine-lift','spine-mobility','joint-depth','joint-inset','overhang','cover-material','page-material','page-color','cover-strength','cover-scale','cover-ink','page-strength','page-scale','page-ink']){
    const element=document.getElementById(id),key=keys[id]||id;
    if(['width','height','page-thickness','cover-thickness','joint-inset','overhang'].includes(id))element.value=sceneLengthToUi(settings[key]);
    else element.value=settings[key];
    if(element.type==='range')element.nextElementSibling.textContent=Number(element.value).toFixed(2);
  }
}
function readSettings(){
  const number=id=>Number(document.getElementById(id).value),world=id=>uiLengthToScene(number(id));
  return {width:world('width'),height:world('height'),sheets:number('sheets'),pageThickness:world('page-thickness'),coverThickness:world('cover-thickness'),coverFlex:number('cover-flex'),bookFlex:number('book-flex'),spineType:document.querySelector('#spine-type').value,spineRound:number('spine-round'),spineLift:number('spine-lift'),spineMobility:number('spine-mobility'),jointDepth:number('joint-depth'),jointInset:world('joint-inset'),overhang:world('overhang'),coverMaterial:document.querySelector('#cover-material').value,pageMaterial:document.querySelector('#page-material').value,pageColor:document.querySelector('#page-color').value,coverStrength:number('cover-strength'),coverScale:number('cover-scale'),coverInk:number('cover-ink'),pageStrength:number('page-strength'),pageScale:number('page-scale'),pageInk:number('page-ink')};
}
function renderBookList(){const host=document.querySelector('#book-list'),stack=activeStack(),signature=`${stack.id}|${selected}|${stack.books.map(book=>`${book.id}:${book.coverColor}`).join(',')}`;if(host.dataset.signature===signature)return;host.dataset.signature=signature;host.replaceChildren();if(!stack.books.length){const empty=document.createElement('p');empty.className='book-list-empty';empty.textContent='No books yet. Add a book to this stack.';host.append(empty);return;}stack.books.forEach((book,index)=>{const button=document.createElement('button');button.type='button';button.className='book-list-item';button.setAttribute('role','option');button.setAttribute('aria-selected',String(selected===index));button.setAttribute('aria-pressed',String(selected===index));const swatch=document.createElement('span');swatch.className='book-list-swatch';swatch.style.backgroundColor=book.coverColor;const name=document.createElement('span');name.textContent=`Book ${index+1}`;button.append(swatch,name);button.addEventListener('click',()=>focusBook(index));host.append(button);});}
function syncMoveBookStack(){const select=document.querySelector('#move-book-stack'),signature=`${currentStackId}|${stacks.map(stack=>stack.id).join(',')}`;if(select.dataset.signature!==signature){select.dataset.signature=signature;select.replaceChildren(...stacks.filter(stack=>stack.id!==currentStackId).map(stack=>{const option=document.createElement('option');option.value=stack.id;option.textContent=stack.name;return option;}));}select.disabled=selected===null||stacks.length<2;document.querySelector('#move-book').disabled=select.disabled;}
function updateLabels(){const stack=activeStack(),entry=selected===null?null:entries[selected];document.querySelector('#page-position').textContent=entry?(progress<0?(backsShown?'Back cover':'Front cover'):progress>=stack.settings.sheets+1?'Back cover':`Page ${Math.min(stack.settings.sheets*2,Math.max(1,Math.round(progress*2)))}`):`${entries.length} ${entries.length===1?'book':'books'} · ${stack.name}`;document.querySelector('#put-away').hidden=selected===null;document.querySelector('#previous').disabled=selected===null;document.querySelector('#next').disabled=selected===null;document.querySelector('#stack-count').textContent=`${entries.length} ${entries.length===1?'book':'books'} in this stack`;document.querySelector('#remove-book').disabled=selected===null;document.querySelector('#notice').textContent=selected===null?'Click a book to focus it. Drag to rotate the camera; scroll to zoom.':'Click a page to turn it. Double-click a page to close; double-click the background to reset rotation.';renderBookList();syncMoveBookStack();syncCoverColorControls();updatePaletteSelection();}
function chooseStack(id){currentStackId=id;makeBooks({animate:true});}
function focusBook(index){if(!entries[index]||selected===index)return;clearTimeout(pendingPageClick);pendingPageClick=null;selected=index;progress=-1;requestedProgress=-1;turnInput.setLimits(-1,activeStack().settings.sheets+1);turnInput.reset(-1);entries.forEach(entry=>entry.model.update(-1));fit(true);updateLabels();invalidate();}
function putAway(){clearTimeout(pendingPageClick);pendingPageClick=null;selected=null;requestedProgress=-1;progress=-1;turnInput.reset(-1);entries.forEach(entry=>entry.model.update(-1));poseBooks();fit(true);updateLabels();invalidate();}
function turn(direction){if(selected===null)return;if(backsShown)setBacks(false);const maximum=activeStack().settings.sheets+1;requestedProgress=Math.max(-1,Math.min(maximum,Math.round(requestedProgress)+direction));turnInput.reset(requestedProgress);invalidate();}
function resetRotation(){if(reduceMotion.matches){fit(false);return;}const target=controls.target.clone(),distance=camera.position.distanceTo(controls.target),destination=new THREE.Vector3(0,0,Math.max(.8,distance));cameraMotion={from:camera.position.clone(),to:destination,targetFrom:controls.target.clone(),targetTo:target,start:performance.now(),duration:380};invalidate();}
function rayHit(event){const rect=canvas.getBoundingClientRect(),pointer=new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),ray=new THREE.Raycaster();ray.setFromCamera(pointer,camera);const meshes=[];bookRoot?.traverseVisible(node=>{if(node.isMesh)meshes.push(node);});const hits=ray.intersectObjects(meshes,false);if(!hits.length)return null;let node=hits[0].object;while(node&&!Number.isInteger(node.userData.bookIndex))node=node.parent;return node?{index:node.userData.bookIndex,object:hits[0].object,point:hits[0].point,local:node.worldToLocal(hits[0].point.clone())}:null;}
function addToStack(){const stack=activeStack(),color=randomCoverColor(stack.books),copy={id:`${stack.id}-book-${Date.now()}`,coverColor:color,edgeColor:color,matchCoverEdge:true};stack.books.push(copy);makeBooks({animate:true});document.querySelector('#notice').textContent='New book added. Choose it from the list to edit.';}
function newStack(){const n=stacks.length+1,stack=makeStack(`stack-${Date.now()}`,`Stack ${n}`,null,activeStack().settings);stacks.push(stack);currentStackId=stack.id;makeBooks({animate:true});document.querySelector('#notice').textContent=`Created ${stack.name} with one book.`;}
function moveBook(){if(selected===null)return;const source=activeStack(),target=stacks.find(stack=>stack.id===document.querySelector('#move-book-stack').value);if(!target)return;const [book]=source.books.splice(selected,1);target.books.push(book);currentStackId=target.id;makeBooks({animate:true});document.querySelector('#notice').textContent=`Moved the book to ${target.name}.`;}
function removeBook(){if(selected===null)return;const stack=activeStack();stack.books.splice(selected,1);makeBooks({animate:true});document.querySelector('#notice').textContent='Book removed from this stack.';}

document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{view=button.dataset.view;document.querySelectorAll('[data-view]').forEach(item=>item.setAttribute('aria-pressed',String(item.dataset.view===view)));putAway();}));
document.querySelector('#stack-select').addEventListener('change',event=>chooseStack(event.target.value));

bindCompositionControls();
document.querySelector('#new-stack').addEventListener('click',newStack);document.querySelector('#add-to-stack').addEventListener('click',addToStack);document.querySelector('#remove-book').addEventListener('click',removeBook);document.querySelector('#move-book').addEventListener('click',moveBook);
document.querySelector('#put-away').addEventListener('click',putAway);document.querySelector('#previous').addEventListener('click',()=>turn(-1));document.querySelector('#next').addEventListener('click',()=>turn(1));
canvas.addEventListener('pointerdown',event=>{pointerStart=[event.clientX,event.clientY];pointerMoved=false;});
canvas.addEventListener('pointermove',event=>{if(pointerStart&&Math.hypot(event.clientX-pointerStart[0],event.clientY-pointerStart[1])>7)pointerMoved=true;});
canvas.addEventListener('pointerup',()=>{pointerStart=null;setTimeout(()=>{pointerMoved=false;},0);});
canvas.addEventListener('click',event=>{if(pointerMoved)return;const hit=rayHit(event);if(!hit)return;if(hit.index!==selected){focusBook(hit.index);return;}clearTimeout(pendingPageClick);pendingPageClick=setTimeout(()=>{turn(hit.local.x>=0?1:-1);pendingPageClick=null;},260);});
canvas.addEventListener('dblclick',event=>{if(selected===null){resetRotation();return;}clearTimeout(pendingPageClick);pendingPageClick=null;const hit=rayHit(event);if(hit?.index===selected)putAway();else resetRotation();});
document.addEventListener('keydown',event=>{if(event.defaultPrevented||event.target.closest('input, select, textarea, button, [contenteditable]'))return;if(event.key==='Escape'&&selected!==null)putAway();if(selected!==null&&(event.key==='ArrowRight'||event.key==='ArrowLeft'))turn(event.key==='ArrowRight'?1:-1);});
document.querySelector('#cover-color').addEventListener('input',event=>setCoverColor(event.target.value));
document.querySelector('#cover-edge-color').addEventListener('input',event=>setCoverEdgeColor(event.target.value));
document.querySelector('#cover-edge-match').addEventListener('change',event=>setCoverEdgeMatch(event.target.checked));
let settingsTimer=0;
const liveSettings=[...document.querySelectorAll('#width,#height,#sheets,#page-thickness,#cover-thickness,#cover-flex,#book-flex,#spine-type,#spine-round,#spine-lift,#spine-mobility,#joint-depth,#joint-inset,#overhang,#cover-material,#page-material,#page-color,#cover-strength,#cover-scale,#cover-ink,#page-strength,#page-scale,#page-ink')];
const setupTabs=[...document.querySelectorAll('[data-setup-tab]')];
let setupTab='books';
function activateSetupTab(name,focus=false){
  setupTab=name;
  for(const tab of setupTabs){const active=tab.dataset.setupTab===name;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;document.querySelector(`#${tab.getAttribute('aria-controls')}`).hidden=!active;if(active&&focus)tab.focus();}
}
setupTabs.forEach((tab,index)=>{
  tab.addEventListener('click',()=>activateSetupTab(tab.dataset.setupTab));
  tab.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?setupTabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+setupTabs.length)%setupTabs.length;activateSetupTab(setupTabs[next].dataset.setupTab,true);});
});
activateSetupTab('books');
function applyLiveSettings(){
  settingsTimer=0;
  if(!liveSettings.every(control=>control.checkValidity()))return;
  const next=readSettings();
  try{configureBookDimensions(next);activeStack().settings=next;makeBooks({preserveView:true});}
  catch(error){document.querySelector('#notice').textContent=error.message;}
}
function scheduleLiveSettings(immediate=false){
  clearTimeout(settingsTimer);
  if(immediate)applyLiveSettings();
  else settingsTimer=setTimeout(applyLiveSettings,120);
}
for(const control of liveSettings){
  control.addEventListener('input',event=>{
    if(event.target.type==='range')event.target.nextElementSibling.textContent=Number(event.target.value).toFixed(2);
    scheduleLiveSettings();
  });
  control.addEventListener('change',()=>scheduleLiveSettings(true));
}
document.querySelector('#dimension-units').addEventListener('change',()=>{updateUnitBounds();syncControlsFromSettings();});
document.querySelector('#print-format').addEventListener('change',event=>{
  if(event.target.value==='custom')return;
  const [widthMm,heightMm]=event.target.value.split(',').map(Number),factor=unitToMm();
  document.querySelector('#width').value=(widthMm/factor).toFixed(2);document.querySelector('#height').value=(heightMm/factor).toFixed(2);scheduleLiveSettings(true);
});
for(const id of ['width','height'])document.querySelector(`#${id}`).addEventListener('input',()=>{document.querySelector('#print-format').value='custom';updateBookSizeSource('Custom physical dimensions. Imported pages will be fitted to this size; import an interior PDF to match its trim dimensions again.');});

function printStatus(message){document.querySelector('#print-import-status').textContent=message;}
function fileSizeLabel(bytes){if(!Number.isFinite(bytes))return 'Unknown size';const units=['B','KB','MB','GB'];let value=bytes,index=0;while(value>=1024&&index<units.length-1){value/=1024;index++;}return `${value.toFixed(index?1:0)} ${units[index]}`;}
function updateArtworkSlot(slot,files){const host=document.querySelector(`#${slot}-file-name`);if(!host)return;const list=Array.isArray(files)?files.filter(Boolean):[files].filter(Boolean);host.textContent=list.length?list.length===1?list[0].name:`${list.length} files · ${list[0].name}${list.length>1?'…':''}`:slot==='pages'?'Choose files':'Choose a file';host.title=list.map(file=>file.name).join('\n');host.closest('.artwork-slot')?.classList.toggle('has-file',list.length>0);}
function updateArtworkInfo(title,files,dimensions=null,detail=''){const panel=document.querySelector('#asset-info'),list=(Array.isArray(files)?files:[files]).filter(Boolean);if(!list.length){panel.hidden=true;return;}const sourceBytes=list.reduce((sum,file)=>sum+(file.size||0),0),lines=[`${list.length===1?list[0].name:`${list.length} files`}`,`Source size: ${fileSizeLabel(sourceBytes)}`];if(dimensions?.width&&dimensions?.height){const scale=Math.min(1,previewMaxSize()/Math.max(dimensions.width,dimensions.height)),decoded=Math.round(dimensions.width*scale)*Math.round(dimensions.height*scale)*4*(dimensions.count||1);lines.push(`${dimensions.width.toLocaleString()} × ${dimensions.height.toLocaleString()} px`);lines.push(`Estimated preview memory: ${fileSizeLabel(decoded)} RGBA`);}if(detail)lines.push(detail);lines.push('Original files stay local; previews are downsampled for display.');document.querySelector('#asset-info-title').textContent=title;document.querySelector('#asset-info-content').textContent=lines.join('\n');panel.hidden=false;}
function isPdfFile(file){return file?.type==='application/pdf'||/\.pdf$/i.test(file?.name||'');}
function isImageFile(file){return ['image/png','image/jpeg','image/webp','image/avif'].includes(file?.type)||/\.(png|jpe?g|webp|avif)$/i.test(file?.name||'');}
function updateBookSizeSource(message){document.querySelector('#book-size-source').textContent=message;}
function describeBookSizeSource(){
  const source=pdfSources.interior;
  if(!source||!interiorPageOrder.length)return;
  const first=interiorPageOrder[0],info=source.pageInfo[first.index],size=pageRegionSize(info,first.region),box=pageBoxFor(info),label=box==='media'&&!info.explicit.trim?'MediaBox (no TrimBox declared)':`${box[0].toUpperCase()}${box.slice(1)}Box`;
  updateBookSizeSource(`Book size matched to ${label}: ${size.width.toFixed(1)} × ${size.height.toFixed(1)} mm · ${interiorPageOrder.length} pages. Change the PDF box or dimensions if your printer specifies another trim size.`);
}
function setPhysicalControl(id,valueMm){document.querySelector(`#${id}`).value=(valueMm/unitToMm()).toFixed(2);}
function canvasTexture(canvas){const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=renderer.capabilities.getMaxAnisotropy();map.userData.placeholder=false;return map;}
async function imageFileTexture(file){
  const maxSize=previewMaxSize();
  if(typeof createImageBitmap==='function'){
    const source=await createImageBitmap(file,{imageOrientation:'flipY'}),scale=Math.min(1,maxSize/Math.max(source.width,source.height));
    let bitmap=source;if(scale<1){bitmap=await createImageBitmap(source,{resizeWidth:Math.max(1,Math.round(source.width*scale)),resizeHeight:Math.max(1,Math.round(source.height*scale)),resizeQuality:'high'});source.close();}
    const map=new THREE.Texture(bitmap);map.needsUpdate=true;map.userData.sourceBitmap=bitmap;map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=renderer.capabilities.getMaxAnisotropy();map.userData.placeholder=false;return map;
  }
  const url=URL.createObjectURL(file);artUrls.push(url);const image=new Image();image.src=url;await image.decode();
  const scale=Math.min(1,maxSize/Math.max(image.naturalWidth,image.naturalHeight));let map;
  if(scale<1){const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));canvas.getContext('2d',{alpha:true}).drawImage(image,0,0,canvas.width,canvas.height);map=new THREE.CanvasTexture(canvas);}
  else{map=new THREE.Texture(image);map.needsUpdate=true;}
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=renderer.capabilities.getMaxAnisotropy();map.userData.placeholder=false;return map;
}
async function decodeArtworkSource(file){
  if(typeof createImageBitmap==='function'){
    const source=await createImageBitmap(file),scale=Math.min(1,previewMaxSize()*2/source.width,previewMaxSize()/source.height);if(scale===1)return source;
    const bitmap=await createImageBitmap(source,{resizeWidth:Math.max(1,Math.round(source.width*scale)),resizeHeight:Math.max(1,Math.round(source.height*scale)),resizeQuality:'high'});source.close();return bitmap;
  }
  const url=URL.createObjectURL(file);artUrls.push(url);const image=new Image();image.src=url;await image.decode();const scale=Math.min(1,previewMaxSize()*2/image.naturalWidth,previewMaxSize()/image.naturalHeight);if(scale===1)return image;
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);return canvas;
}
async function decodeFullArtworkSource(file){
  if(typeof createImageBitmap==='function')return await createImageBitmap(file);
  const url=URL.createObjectURL(file);artUrls.push(url);const image=new Image();image.src=url;await image.decode();return image;
}
function releaseArtworkSource(source){source?.image?.close?.();}
function setArtworkTexture(file,map){const previous=artTextures.get(file);if(previous&&previous!==map){previous.dispose();previous.userData.sourceBitmap?.close?.();}artTextures.set(file,map);for(const entry of entries)entry.model.setArtworkFile(file,map);invalidate();}
function clearArtworkTexture(file){const previous=artTextures.get(file);if(previous){previous.dispose();previous.userData.sourceBitmap?.close?.();}artTextures.delete(file);for(const entry of entries)entry.model.setArtworkFile(file,blankArtTexture);}
function clearPdfKind(kind){
  const source=pdfSources[kind];
  if(source)for(const [file,asset] of [...pdfPageAssets])if(asset.source===source){pdfPageAssets.delete(file);clearArtworkTexture(file);}
  if(kind==='cover'){for(const file of ['front.jpg','back.jpg','spine.jpg'])clearArtworkTexture(file);coverPanels=null;releaseArtworkSource(coverWrapSource);coverWrapSource=null;sourceFiles.coverWrapImage=null;if(coverImageInsideFromSource){releaseArtworkSource(insideCoverSource);insideCoverSource=null;sourceFiles.insideCoverImage=null;coverImageInsideFromSource=false;}}
  if(kind==='interior'){interiorPageOrder=[];pageThumbs.clear();document.querySelector('#interior-page-grid').hidden=true;document.querySelector('#page-grid').replaceChildren();}
  pdfLoadOrder=pdfLoadOrder.filter(file=>pdfPageAssets.has(file)||imagePageAssets.has(file));source?.destroy();pdfSources[kind]=null;sourceFiles[kind]=null;
}
function clearImportedArtwork(){
  clearPdfKind('interior');clearPdfKind('cover');artUrls.forEach(URL.revokeObjectURL);artUrls=[];
  for(const [file,map] of artTextures){map.dispose();map.userData.sourceBitmap?.close?.();for(const entry of entries)entry.model.setArtworkFile(file,blankArtTexture);}
  artTextures=new Map();pdfPageAssets.clear();imagePageAssets.clear();genericArtworkKeys.clear();pdfLoadOrder=[];coverPanels=null;releaseArtworkSource(coverWrapSource);releaseArtworkSource(insideCoverSource);coverWrapSource=null;insideCoverSource=null;coverImageInsideFromSource=false;sourceFiles={interior:null,cover:null,artwork:[],coverWrapImage:null,insideCoverImage:null};entries.forEach(entry=>entry.model.setArtwork(texture));
  document.querySelector('#artwork').value='';document.querySelector('#interior-pdf').value='';document.querySelector('#cover-pdf').value='';document.querySelector('#cover-wrap-image').value='';document.querySelector('#inside-cover-image').value='';for(const slot of ['cover','inside','pages'])updateArtworkSlot(slot,[]);document.querySelector('#asset-info').hidden=true;invalidate();
}
function pageBoxOptions(info){return {box:choosePrintBox(info,document.querySelector('#pdf-box').value),insets:pdfInsets(),dpi:Number(document.querySelector('#render-dpi').value)};}
function trimSizeMm(info,box,insets){const rect=info[box]||info.trim,inc=72/25.4,w=rect.width-(insets.left+insets.right)*inc,h=rect.height-(insets.top+insets.bottom)*inc,rotated=Math.abs(info.rotation)%180===90;return rotated?{width:h*25.4/72,height:w*25.4/72}:{width:w*25.4/72,height:h*25.4/72};}
function dimensionsWarning(source,box,insets){
  const reference=trimSizeMm(source.pageInfo[0],box,insets),different=source.pageInfo.slice(1).filter(info=>{const size=trimSizeMm(info,choosePrintBox(info,document.querySelector('#pdf-box').value),insets);return Math.abs(size.width-reference.width)>.5||Math.abs(size.height-reference.height)>.5;}).length;
  return different?` ${different} page(s) have different page dimensions.`:'';
}
function pageBoxFor(info){return choosePrintBox(info,document.querySelector('#pdf-box').value);}
function pageRegionSize(info,region){const box=pageBoxFor(info),insets=pdfInsets(),size=trimSizeMm(info,box,insets),fraction=region[1]-region[0];return {width:size.width*fraction,height:size.height};}
function createPageOrder(source,layout=document.querySelector('#pdf-layout').value){
  const pages=[];for(let index=0;index<source.pageInfo.length;index++){
    if(layout==='spreads'){pages.push({id:`${index}:left`,index,region:[0,.5],label:`PDF ${index+1} · left`},{id:`${index}:right`,index,region:[.5,1],label:`PDF ${index+1} · right`});}
    else pages.push({id:`${index}:page`,index,region:[0,1],label:`PDF page ${index+1}`});
  }return pages;
}
function applyInteriorPageOrder({refreshGrid=true,resizeBook=true}={}){
  const source=pdfSources.interior;if(!source)return;
  for(const [file,asset] of [...pdfPageAssets])if(asset.source===source){pdfPageAssets.delete(file);clearArtworkTexture(file);}
  const insets=pdfInsets(),boxControl=document.querySelector('#pdf-box').value,dpi=Number(document.querySelector('#render-dpi').value),faces=interiorPageOrder.length,leaves=Math.ceil(faces/2),first=interiorPageOrder[0],size=pageRegionSize(source.pageInfo[first.index],first.region),physicalWidth=uiLengthToScene(size.width/unitToMm()),physicalHeight=uiLengthToScene(size.height/unitToMm());
  document.querySelector('#sheets').value=leaves;setPhysicalControl('width',size.width);setPhysicalControl('height',size.height);document.querySelector('#print-format').value='custom';
  interiorPageOrder.forEach((descriptor,index)=>pdfPageAssets.set(`page-${String(index+1).padStart(2,'0')}.jpg`,{source,index:descriptor.index,region:descriptor.region,box:boxControl,insets,dpi,kind:'interior'}));
  if(resizeBook||Math.abs(activeStack().settings.width-physicalWidth)>1e-6||Math.abs(activeStack().settings.height-physicalHeight)>1e-6)scheduleLiveSettings(true);document.querySelector('#interior-page-grid').hidden=false;document.querySelector('#page-grid-count').textContent=`${faces} pages`;describeBookSizeSource();
  if(refreshGrid)renderInteriorPageGrid();updateNearbyPdfArtwork();
}
function renderInteriorPageGrid(){
  const host=document.querySelector('#page-grid');host.replaceChildren();
  const movePage=(from,to)=>{if(to<0||to>=interiorPageOrder.length)return;const [moved]=interiorPageOrder.splice(from,1);interiorPageOrder.splice(to,0,moved);applyInteriorPageOrder({resizeBook:false});printStatus(`Moved ${moved.label} to position ${to+1}.`);};
  interiorPageOrder.forEach((descriptor,index)=>{const card=document.createElement('div');card.className='page-card';card.setAttribute('role','listitem');card.draggable=true;card.tabIndex=0;card.dataset.pageIndex=index;const image=document.createElement('img');image.alt='';image.src=pageThumbs.get(descriptor.id)||'';const caption=document.createElement('span');caption.textContent=`${index+1} · ${descriptor.label}`;const controls=document.createElement('div');controls.className='page-card-controls';for(const [label,delta] of [['Move earlier',-1],['Move later',1]]){const button=document.createElement('button');button.type='button';button.textContent=delta<0?'←':'→';button.setAttribute('aria-label',`${label}: ${descriptor.label}`);button.disabled=index+delta<0||index+delta>=interiorPageOrder.length;button.addEventListener('click',()=>movePage(index,index+delta));controls.append(button);}card.append(image,caption,controls);
    card.addEventListener('keydown',event=>{if(event.altKey&&event.key==='ArrowLeft'){event.preventDefault();movePage(index,index-1);}if(event.altKey&&event.key==='ArrowRight'){event.preventDefault();movePage(index,index+1);}});card.addEventListener('dragstart',event=>{event.dataTransfer.setData('text/plain',String(index));event.dataTransfer.effectAllowed='move';card.classList.add('dragging');});card.addEventListener('dragend',()=>card.classList.remove('dragging'));card.addEventListener('dragover',event=>{event.preventDefault();event.dataTransfer.dropEffect='move';});card.addEventListener('drop',event=>{event.preventDefault();const from=Number(event.dataTransfer.getData('text/plain')),to=Number(card.dataset.pageIndex);if(!Number.isInteger(from)||from===to)return;movePage(from,to);});host.append(card);});
}
async function renderPageThumbnails(source){
  pageThumbnailJob++;pageThumbnailQueue=[];pageThumbnailPending.clear();pageThumbs.clear();renderInteriorPageGrid();queueVisiblePageThumbnails(source);
}
function queueVisiblePageThumbnails(source=pdfSources.interior){
  if(!source||source!==pdfSources.interior)return;
  const host=document.querySelector('#page-grid'),panel=host.closest('.panel'),hostRect=host.getBoundingClientRect(),panelRect=panel.getBoundingClientRect(),top=Math.max(0,hostRect.top-120,panelRect.top-120),bottom=Math.min(window.innerHeight,hostRect.bottom+120,panelRect.bottom+120),job=pageThumbnailJob;
  if(bottom<=top)return;
  for(const card of host.querySelectorAll('.page-card')){
    const rect=card.getBoundingClientRect();if(rect.bottom<top||rect.top>bottom)continue;
    const index=Number(card.dataset.pageIndex),descriptor=interiorPageOrder[index];if(!descriptor||pageThumbs.has(descriptor.id)||pageThumbnailPending.get(descriptor.id)===job)continue;
    pageThumbnailPending.set(descriptor.id,job);pageThumbnailQueue.push({source,job,index,descriptor});
  }
  if(!pageThumbnailRendering)void drainPageThumbnailQueue();
}
async function drainPageThumbnailQueue(){
  pageThumbnailRendering=true;
  while(pageThumbnailQueue.length){
    const item=pageThumbnailQueue.shift();
    try{
      if(item.source!==pdfSources.interior||item.job!==pageThumbnailJob)continue;
      const rendered=await item.source.renderPage(item.descriptor.index,{box:pageBoxFor(item.source.pageInfo[item.descriptor.index]),insets:pdfInsets(),dpi:24,region:item.descriptor.region});
      if(item.source!==pdfSources.interior||item.job!==pageThumbnailJob){rendered.canvas.width=rendered.canvas.height=1;continue;}
      const dataUrl=rendered.canvas.toDataURL('image/jpeg',.65);pageThumbs.set(item.descriptor.id,dataUrl);rendered.canvas.width=rendered.canvas.height=1;
      document.querySelector(`.page-card[data-page-index="${item.index}"] img`)?.setAttribute('src',dataUrl);
    }catch{if(item.source===pdfSources.interior&&item.job===pageThumbnailJob)pageThumbs.set(item.descriptor.id,'');}
    finally{if(pageThumbnailPending.get(item.descriptor.id)===item.job)pageThumbnailPending.delete(item.descriptor.id);}
    await new Promise(resolve=>requestAnimationFrame(resolve));
  }
  pageThumbnailRendering=false;
  if(pageThumbnailQueue.length)void drainPageThumbnailQueue();
}
document.querySelector('#page-grid').addEventListener('scroll',()=>queueVisiblePageThumbnails(),{passive:true});
document.querySelector('.panel').addEventListener('scroll',()=>queueVisiblePageThumbnails(),{passive:true});
window.addEventListener('resize',()=>queueVisiblePageThumbnails());
async function loadPdfArtwork(file){
  const asset=pdfPageAssets.get(file);if(!asset||pendingPdfFiles.has(file)||artTextures.has(file))return;
  pendingPdfFiles.add(file);
  try{
    const info=asset.source.pageInfo[asset.index],box=choosePrintBox(info,asset.box);
    const rendered=await asset.source.renderPage(asset.index,{box,insets:asset.insets,dpi:asset.dpi,region:asset.region});
    if(pdfPageAssets.get(file)===asset){setArtworkTexture(file,canvasTexture(rendered.canvas));pdfLoadOrder.push(file);prunePdfTextures();}
    else rendered.canvas.width=rendered.canvas.height=1;
  }catch(error){printStatus(`Could not render ${file}: ${error.message}`);}
  finally{pendingPdfFiles.delete(file);}
}
async function loadImageArtwork(file){
  const imageFile=imagePageAssets.get(file);if(!imageFile||pendingPdfFiles.has(file)||artTextures.has(file))return;
  pendingPdfFiles.add(file);
  try{const map=await imageFileTexture(imageFile);if(imagePageAssets.get(file)===imageFile){setArtworkTexture(file,map);pdfLoadOrder.push(file);prunePdfTextures();}else{map.dispose();map.userData.sourceBitmap?.close?.();}}
  catch(error){printStatus(`Could not decode ${imageFile.name}: ${error.message}`);}
  finally{pendingPdfFiles.delete(file);}
}
function prunePdfTextures(){
  const bytes=()=>pdfLoadOrder.reduce((sum,file)=>{const image=artTextures.get(file)?.image;return sum+(image?image.width*image.height*4:0);},0);
  let loaded=pdfLoadOrder.filter(file=>artTextures.has(file));
  while(loaded.length>24||bytes()>192*1024*1024){const index=pdfLoadOrder.findIndex(file=>loaded.includes(file)&&!activePdfFiles.has(file));if(index<0)break;const [file]=pdfLoadOrder.splice(index,1);clearArtworkTexture(file);loaded=pdfLoadOrder.filter(name=>artTextures.has(name));}
}
function updateNearbyPdfArtwork(){
  activePdfFiles.clear();if(selected===null)return;
  const leaves=activeStack().settings.sheets;if(progress<0||progress>leaves)return;
  const center=Math.max(0,Math.min(leaves-1,Math.floor(Math.max(0,progress)))),start=Math.max(0,center-2),end=Math.min(leaves,center+4);
  for(let leaf=start;leaf<end;leaf++)for(let side=0;side<2;side++){
    const page=leaf*2+side;
    const file=`page-${String(page+1).padStart(2,'0')}.jpg`;
    if(pdfPageAssets.has(file)){activePdfFiles.add(file);if(!artTextures.has(file))loadPdfArtwork(file);}
    else if(imagePageAssets.has(file)){activePdfFiles.add(file);if(!artTextures.has(file))loadImageArtwork(file);}
  }
  prunePdfTextures();
}
async function importInteriorPdf(file){
  if(!file)return;const button=document.querySelector('#interior-pdf');button.disabled=true;
  try{
    clearPdfKind('interior');
    for(const key of [...imagePageAssets.keys()])clearArtworkTexture(key);imagePageAssets.clear();pdfLoadOrder=pdfLoadOrder.filter(key=>artTextures.has(key));
    for(const key of [...artTextures.keys()])if(/^page-\d+\.jpg$/.test(key))clearArtworkTexture(key);
    const source=await openPrintPdf(file);if(source.pageInfo.length<1)throw new Error('This PDF has no pages.');if(source.pageInfo.length>828)throw new Error('This viewer supports up to 828 PDF page faces (414 leaves).');
    const order=createPageOrder(source);if(order.length>828)throw new Error('This viewer supports up to 828 book pages (414 leaves). Choose page mode or split a smaller PDF.');pdfSources.interior=source;sourceFiles.interior=file;interiorPageOrder=order;
    applyInteriorPageOrder();const first=interiorPageOrder[0],size=pageRegionSize(source.pageInfo[first.index],first.region),layout=document.querySelector('#pdf-layout').value,box=pageBoxFor(source.pageInfo[first.index]);
    const absent=box==='media'&&!source.pageInfo[0].explicit.trim,warning=absent?'No TrimBox on page 1; verify the selected box and insets.':'';
    const summary=`Imported ${source.pageInfo.length} PDF ${layout==='spreads'?'spreads':'pages'} as ${interiorPageOrder.length} book pages · book page size ${size.width.toFixed(1)} × ${size.height.toFixed(1)} mm from ${box} box. ${warning}${dimensionsWarning(source,box,pdfInsets())}`;
    printStatus(`${summary} Page previews load as you scroll through the page list.`);updateArtworkSlot('pages',file);updateArtworkInfo('Interior PDF',file,null,`${interiorPageOrder.length} pages render as needed at ${document.querySelector('#render-dpi').value} dpi.`);
    renderPageThumbnails(source);return true;
  }catch(error){printStatus(`Interior PDF import failed: ${error.message}`);}
  finally{button.disabled=false;}
  return false;
}
async function importCoverPdf(file){
  if(!file)return;const button=document.querySelector('#cover-pdf');button.disabled=true;
  try{
    clearPdfKind('cover');clearGenericArtworkKeys(['front.jpg','back.jpg','spine.jpg']);document.querySelector('#cover-wrap-image').value='';const source=await openPrintPdf(file);if(source.pageInfo.length!==1)throw new Error('A cover-wrap PDF should contain one full-wrap page.');
    const info=source.pageInfo[0];if(Math.abs(info.rotation)%180===90)throw new Error('Rotate the cover-wrap page to landscape before importing.');
    const options=pageBoxOptions(info),box=choosePrintBox(info,document.querySelector('#pdf-box').value),rendered=await source.renderPage(0,{...options,box});
    if(rendered.canvas.width<=rendered.canvas.height)throw new Error('The selected cover box is not a landscape wrap. Choose the box that contains the full back, spine, and front.');
    let spineMm=Number(document.querySelector('#spine-width-mm').value)||0;
    if(spineMm<=0){spineMm=activeStack().settings.sheets*(activeStack().settings.pageThickness+.0001)*100;document.querySelector('#spine-width-mm').value=spineMm.toFixed(1);document.querySelector('#auto-spine-width').checked=true;}
    const panelRatio=activeStack().settings.width*100/(activeStack().settings.width*200+spineMm);if(panelRatio<=0||panelRatio>=.5)throw new Error('Spine width leaves no usable cover panels. Check the spine width.');
    coverPanels=null;coverWrapSource={image:rendered.canvas};
    pdfSources.cover=source;sourceFiles.cover=file;
    if(!pdfSources.interior){const width=(rendered.widthMm-spineMm)/2;setPhysicalControl('width',width);setPhysicalControl('height',rendered.heightMm);document.querySelector('#print-format').value='custom';scheduleLiveSettings(true);updateBookSizeSource(`Cover-derived estimate: about ${width.toFixed(1)} × ${rendered.heightMm.toFixed(1)} mm per panel, subtracting the ${spineMm.toFixed(1)} mm spine from the selected ${box} box. Confirm against the printer’s trim specification.`);}
    applyCoverPanels();
    const warning=!info.explicit.trim&&document.querySelector('#pdf-box').value==='auto'?' No TrimBox is declared; verify the selected box and manual insets.':'';
    printStatus(`Imported cover wrap · ${box} box ${rendered.widthMm.toFixed(1)} × ${rendered.heightMm.toFixed(1)} mm · spine ${spineMm.toFixed(1)} mm.${warning}`);updateArtworkSlot('cover',file);updateArtworkInfo('Cover PDF',file,{width:rendered.canvas.width,height:rendered.canvas.height});return true;
  }catch(error){printStatus(`Cover PDF import failed: ${error.message}`);}
  finally{button.disabled=false;}
  return false;
}
document.querySelector('#interior-pdf').addEventListener('change',event=>{const files=[...event.target.files];if(!files.length)return;if(files.length===1&&isPdfFile(files[0]))importInteriorPdf(files[0]);else if(files.every(isImageFile))importImageFiles(files);else printStatus('Choose either one PDF or only PNG, JPEG, WebP, or AVIF page images.');});
document.querySelector('#cover-pdf').addEventListener('change',event=>{const file=event.target.files[0];if(file)(isPdfFile(file)?importCoverPdf(file):importCoverWrapImage(file));});
async function importCoverWrapImage(file){
  if(!file)return;
  try{
    const layout=document.querySelector('#cover-image-layout').value,supported=['image/png','image/jpeg','image/webp','image/avif'].includes(file.type)||/\.(png|jpe?g|webp|avif)$/i.test(file.name);if(!supported)throw new Error('Choose a PNG, JPEG, WebP, or AVIF image.');
    clearPdfKind('cover');clearGenericArtworkKeys(['front.jpg','back.jpg','spine.jpg','inside-back.jpg','inside-front.jpg']);document.querySelector('#cover-pdf').value='';
    const full=layout==='stacked'?await decodeFullArtworkSource(file):await decodeArtworkSource(file),width=full.width||full.naturalWidth,height=full.height||full.naturalHeight;
    if(layout==='stacked'){
      const half=height/2;if(height<=width||width<=half)throw new Error('Choose a portrait sheet with a landscape outside wrap on top and a landscape inside-cover spread on the bottom.');
      const outside=cropArtworkRegion(full,0,0,width,half),inside=cropArtworkRegion(full,0,half,width,height-half);releaseArtworkSource({image:full});coverWrapSource={image:outside};insideCoverSource={image:inside};coverImageInsideFromSource=true;
      document.querySelector('#auto-spine-width').checked=true;updateAutoSpineWidth();initializeSpineArtworkBounds(outside);applyCoverPanels();applyInsideCoverArtwork();
      printStatus('Imported stacked cover sheet. The top half supplies the adjustable outside wrap; the bottom half supplies the inside-cover spread.');
    }else if(layout==='inside'){
      if(width<=height)throw new Error('Choose a landscape inside-cover spread with inside back on the left and inside front on the right.');
      releaseArtworkSource(insideCoverSource);insideCoverSource={image:full};coverImageInsideFromSource=true;applyInsideCoverArtwork();
      printStatus('Imported inside-cover spread. Left half maps to inside back; right half maps to inside front.');
    }else{
      if(width<=height)throw new Error('Choose a landscape wrap image that runs back cover, spine, then front cover (or the reverse).');
      coverWrapSource={image:full};coverPanels=null;document.querySelector('#auto-spine-width').checked=true;updateAutoSpineWidth();initializeSpineArtworkBounds(full);applyCoverPanels();
      printStatus('Imported continuous cover wrap. The outside panels and spine are fitted to the current book size and spine width; auto spine width is on.');
    }
    sourceFiles.coverWrapImage=file;sourceFiles.insideCoverImage=null;updateArtworkSlot('cover',file);updateArtworkSlot('inside',[]);updateArtworkInfo('Cover image',file,{width,height});invalidate();return true;
  }catch(error){printStatus(`Cover-wrap image import failed: ${error.message}`);return false;}
}
async function importInsideCoverPdf(file){
  if(!file)return false;let source=null;
  try{source=await openPrintPdf(file);if(source.pageInfo.length!==1)throw new Error('Choose a one-page landscape spread PDF.');const info=source.pageInfo[0];if(Math.abs(info.rotation)%180===90)throw new Error('Rotate the spread page to landscape before importing.');const rendered=await source.renderPage(0,pageBoxOptions(info));if(rendered.canvas.width<=rendered.canvas.height)throw new Error('The selected print box is not a landscape spread.');releaseArtworkSource(insideCoverSource);insideCoverSource={image:rendered.canvas};sourceFiles.insideCoverImage=file;coverImageInsideFromSource=false;applyInsideCoverArtwork();printStatus(`Imported inside-cover spread PDF · ${rendered.widthMm.toFixed(1)} × ${rendered.heightMm.toFixed(1)} mm.`);updateArtworkSlot('inside',file);updateArtworkInfo('Inside-cover PDF',file,{width:rendered.canvas.width,height:rendered.canvas.height});return true;}
  catch(error){printStatus(`Inside-cover PDF import failed: ${error.message}`);return false;}
  finally{source?.destroy();}
}
async function importInsideCoverFile(file){return isPdfFile(file)?importInsideCoverPdf(file):importInsideCoverImage(file);}async function importInsideCoverImage(file){
  if(!file)return;
  try{
    clearGenericArtworkKeys(['inside-back.jpg','inside-front.jpg']);const supported=['image/png','image/jpeg','image/webp','image/avif'].includes(file.type)||/\.(png|jpe?g|webp|avif)$/i.test(file.name);if(!supported)throw new Error('Choose a PNG, JPEG, WebP, or AVIF image.');
    const image=await decodeArtworkSource(file);if(image.width<=image.height)throw new Error('Choose a landscape spread image with inside back on the left and inside front on the right.');releaseArtworkSource(insideCoverSource);insideCoverSource={image};sourceFiles.insideCoverImage=file;coverImageInsideFromSource=false;applyInsideCoverArtwork();printStatus('Imported inside-cover spread. Left half maps to inside back; right half maps to inside front.');updateArtworkSlot('inside',file);updateArtworkInfo('Inside-cover image',file,{width:image.width,height:image.height});return true;
  }catch(error){printStatus(`Inside-cover image import failed: ${error.message}`);return false;}
}
function clearGenericArtwork(){
  for(const file of genericArtworkKeys){imagePageAssets.delete(file);clearArtworkTexture(file);}
  genericArtworkKeys.clear();pdfLoadOrder=pdfLoadOrder.filter(file=>artTextures.has(file));
  if(pdfSources.interior)applyInteriorPageOrder({refreshGrid:true,resizeBook:false});
  applyCoverPanels();applyInsideCoverArtwork();
}
function clearGenericArtworkKeys(keys){
  for(const file of keys)if(genericArtworkKeys.has(file)){genericArtworkKeys.delete(file);imagePageAssets.delete(file);clearArtworkTexture(file);}
  pdfLoadOrder=pdfLoadOrder.filter(file=>artTextures.has(file));if(pdfSources.interior)applyInteriorPageOrder({refreshGrid:true,resizeBook:false});applyCoverPanels();applyInsideCoverArtwork();
}
async function importImageFiles(files){
  files=[...files];
  sourceFiles.artwork=files;const sheets=activeStack().settings.sheets,layout=document.querySelector('#image-layout').value,readingOrder=['front.jpg','inside-front.jpg',...Array.from({length:sheets*2},(_,i)=>`page-${String(i+1).padStart(2,'0')}.jpg`),'inside-back.jpg','back.jpg','spine.jpg'],names=layout==='pages'?Array.from({length:sheets*2},(_,i)=>`page-${String(i+1).padStart(2,'0')}.jpg`):layout==='front-cover'?['front.jpg']:readingOrder;
  try{
    clearGenericArtwork();
    const supported=files.filter(file=>['image/png','image/jpeg','image/webp','image/avif'].includes(file.type)||/\.(png|jpe?g|webp|avif)$/i.test(file.name));if(supported.length!==files.length)throw new Error('Choose PNG, JPEG, WebP, or AVIF image files.');
    const count=Math.min(files.length,names.length);
    let ratioNote='';
    if(count&&document.querySelector('#image-size-from-ratio').checked&&!pdfSources.interior){
      const dimensions=await imageDimensions(files[0]);
      if(dimensions.width>0&&dimensions.height>0){const heightMm=Number(document.querySelector('#height').value)*unitToMm(),widthMm=heightMm*dimensions.width/dimensions.height;setPhysicalControl('width',widthMm);document.querySelector('#print-format').value='custom';scheduleLiveSettings(true);ratioNote=` Estimated ${widthMm.toFixed(1)} mm width from the first image ratio while keeping the current ${heightMm.toFixed(1)} mm height; image pixels do not define print size.`;}
    }
    for(let i=0;i<count;i++){const name=names[i];genericArtworkKeys.add(name);if(name.startsWith('page-')){pdfPageAssets.delete(name);imagePageAssets.set(name,files[i]);}else{const map=await imageFileTexture(files[i]);setArtworkTexture(name,map);}}
    for(const entry of entries)entry.model.setArtwork(texture);updateNearbyPdfArtwork();applyCoverPanels();applyInsideCoverArtwork();
    const ignored=files.length-count?` ${files.length-count} extra image(s) were not used.`:'';
    const layoutName=layout==='pages'?'interior page':layout==='front-cover'?'front cover':'reading-order';printStatus(`Imported ${count} ${layoutName} image(s). Preview textures are limited to ${previewMaxSize()} px per side.${ratioNote}${ignored}`);updateArtworkSlot('pages',files);const dims=count?await imageDimensions(files[0]):null;updateArtworkInfo('Interior image set',files,dims?{...dims,count}:null,`${count} page images at ${previewMaxSize()} px maximum.`);if(ratioNote)updateBookSizeSource(`Estimated proportions from the first raster image; preserved its previous height. Enter a physical size or import an interior PDF for exact print dimensions.`);invalidate();return true;
  }
  catch(error){printStatus(`Image import failed: ${error.message}`);}
  return false;
}
async function imageDimensions(file){
  if(typeof createImageBitmap==='function'){const bitmap=await createImageBitmap(file);const dimensions={width:bitmap.width,height:bitmap.height};bitmap.close();return dimensions;}
  const url=URL.createObjectURL(file);try{const image=new Image();image.src=url;await image.decode();return {width:image.naturalWidth,height:image.naturalHeight};}finally{URL.revokeObjectURL(url);}
}
document.querySelector('#artwork').addEventListener('change',event=>importImageFiles(event.target.files));
document.querySelector('#clear-artwork').addEventListener('click',()=>{clearImportedArtwork();printStatus('Artwork cleared.');});document.querySelector('#asset-info-close').addEventListener('click',()=>{document.querySelector('#asset-info').hidden=true;});
document.querySelector('#cover-wrap-image').addEventListener('change',event=>importCoverWrapImage(event.target.files[0]));
document.querySelector('#cover-image-layout').addEventListener('change',()=>{if(sourceFiles.coverWrapImage)importCoverWrapImage(sourceFiles.coverWrapImage);});
document.querySelector('#inside-cover-image').addEventListener('change',event=>{const file=event.target.files[0];if(file)importInsideCoverFile(file);});
document.querySelector('#image-layout').addEventListener('change',()=>{if(sourceFiles.artwork.length)importImageFiles(sourceFiles.artwork);});
document.querySelector('#cover-direction').addEventListener('change',()=>{applyCoverPanels();applyInsideCoverArtwork();});
document.querySelector('#manual-spine-artwork').addEventListener('change',event=>{document.querySelector('#spine-artwork-bounds').hidden=!event.target.checked;if(event.target.checked)initializeSpineArtworkBounds(coverWrapSource?.image);applyCoverPanels();});
document.querySelector('#preview-resolution').addEventListener('change',()=>{if(sourceFiles.artwork.length)importImageFiles(sourceFiles.artwork);if(sourceFiles.coverWrapImage)importCoverWrapImage(sourceFiles.coverWrapImage);if(sourceFiles.insideCoverImage&&!isPdfFile(sourceFiles.insideCoverImage))importInsideCoverImage(sourceFiles.insideCoverImage);});
for(const id of ['spine-art-left','spine-art-right'])document.querySelector(`#${id}`).addEventListener('input',()=>{spineArtworkBoundsInitialized=true;applyCoverPanels();});
document.querySelector('#spine-width-mm').addEventListener('input',()=>{document.querySelector('#auto-spine-width').checked=false;applyCoverPanels();});
document.querySelector('#spine-width-mm').addEventListener('change',applyCoverPanels);
document.querySelector('#auto-spine-width').addEventListener('change',()=>{updateAutoSpineWidth();applyCoverPanels();});
document.addEventListener('contextmenu',event=>{
  event.preventDefault();const heading=event.target.closest('.panel details > summary');if(!heading)return;
  const sections=[...heading.closest('.panel').querySelectorAll('details')],expand=sections.some(section=>!section.open);sections.forEach(section=>{section.open=expand;});
});
for(const control of document.querySelectorAll('#pdf-box,#inset-top,#inset-right,#inset-bottom,#inset-left,#render-dpi'))control.addEventListener('change',()=>{
  const source=pdfSources.interior;if(source){applyInteriorPageOrder({refreshGrid:false});const first=interiorPageOrder[0],size=pageRegionSize(source.pageInfo[first.index],first.region),box=pageBoxFor(source.pageInfo[first.index]);printStatus(`Updated print box/insets on all pages · book page size ${size.width.toFixed(1)} × ${size.height.toFixed(1)} mm · ${box} box.${dimensionsWarning(source,box,pdfInsets())} Page previews refresh as you scroll.`);renderPageThumbnails(source);return;}
  if(sourceFiles.cover)importCoverPdf(sourceFiles.cover);
});
document.querySelector('#pdf-layout').addEventListener('change',()=>{const source=pdfSources.interior;if(!source)return;const order=createPageOrder(source);if(order.length>828){printStatus('That layout exceeds 828 book pages. Choose individual page mode or a smaller PDF.');return;}interiorPageOrder=order;applyInteriorPageOrder();renderPageThumbnails(source);printStatus(`PDF interpreted as ${interiorPageOrder.length} book pages; book size is ${document.querySelector('#width').value} × ${document.querySelector('#height').value} ${document.querySelector('#dimension-units').value}.`);});

function fileToBase64(file){if(!file)return Promise.resolve(null);return file.arrayBuffer().then(buffer=>{const bytes=new Uint8Array(buffer);let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return {name:file.name,type:file.type||'application/octet-stream',data:btoa(binary)};});}
function fileFromBase64(record){if(!record||typeof record.name!=='string'||typeof record.data!=='string')throw new Error('The project contains an unreadable source file.');const binary=atob(record.data),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return new File([bytes],record.name,{type:record.type||'application/octet-stream'});}
function projectUi(){return {layout:readLayout(),backsShown,setupTab,previewResolution:document.querySelector('#preview-resolution').value,units:document.querySelector('#dimension-units').value,pdfLayout:document.querySelector('#pdf-layout').value,imageLayout:document.querySelector('#image-layout').value,imageSizeFromRatio:document.querySelector('#image-size-from-ratio').checked,coverImageLayout:document.querySelector('#cover-image-layout').value,pdfBox:document.querySelector('#pdf-box').value,insets:pdfInsets(),dpi:Number(document.querySelector('#render-dpi').value),printFormat:document.querySelector('#print-format').value,coverDirection:document.querySelector('#cover-direction').value,spineWidth:Number(document.querySelector('#spine-width-mm').value)||0,autoSpineWidth:document.querySelector('#auto-spine-width').checked,manualSpineArtwork:document.querySelector('#manual-spine-artwork').checked,spineArtworkBoundsInitialized,spineArtworkLeft:Number(document.querySelector('#spine-art-left').value)||0,spineArtworkRight:Number(document.querySelector('#spine-art-right').value)||0};}
async function saveProject(){
  const button=document.querySelector('#save-project');button.disabled=true;document.querySelector('#notice').textContent='Preparing a local project file…';
  try{
    const files={interior:await fileToBase64(sourceFiles.interior),cover:await fileToBase64(sourceFiles.cover),artwork:await Promise.all(sourceFiles.artwork.map(fileToBase64)),coverWrapImage:await fileToBase64(sourceFiles.coverWrapImage),insideCoverImage:await fileToBase64(sourceFiles.insideCoverImage)};
    const project={format:'book-studio-project',version:1,savedAt:new Date().toISOString(),stacks:JSON.parse(JSON.stringify(stacks)),currentStackId,view,selected,progress,requestedProgress,camera:{position:camera.position.toArray(),target:controls.target.toArray()},ui:projectUi(),interiorPageOrder:interiorPageOrder.map(page=>page.id),files};
    const blob=new Blob([JSON.stringify(project)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='book-studio-project.bookstudio';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    document.querySelector('#notice').textContent='Project saved to your device. Your source artwork was not uploaded.';
  }catch(error){document.querySelector('#notice').textContent=`Could not save project: ${error.message}`;}
  finally{button.disabled=false;}
}
function normalizeProject(project){
  if(project?.format!=='book-studio-project'||project.version!==1||!Array.isArray(project.stacks)||!project.stacks.length||project.stacks.length>50)throw new Error('That is not a supported Book Studio project.');
  const restored=project.stacks.map((stack,index)=>{
    if(!Array.isArray(stack.books)||stack.books.length>1000)throw new Error(`Stack ${index+1} has an invalid book list.`);
    const settings={...defaults,...(stack.settings||{})};configureBookDimensions(settings);
    return {id:String(stack.id||`stack-${index+1}`),name:String(stack.name||`Stack ${index+1}`).slice(0,80),settings,books:stack.books.map((book,i)=>{const coverColor=/^#[\da-f]{6}$/i.test(book.coverColor)?book.coverColor:randomCoverColor();return {id:String(book.id||`book-${i+1}`),coverColor,edgeColor:/^#[\da-f]{6}$/i.test(book.edgeColor)?book.edgeColor:coverColor,matchCoverEdge:book.matchCoverEdge!==false};})};
  });
  return restored;
}
async function openProject(file){
  if(!file)return;const button=document.querySelector('#open-project-button');button.disabled=true;
  try{
    const project=JSON.parse(await file.text()),restoredStacks=normalizeProject(project),savedSettings=restoredStacks.map(stack=>JSON.parse(JSON.stringify(stack.settings))),source=project.files||{},ui=project.ui||{};
    const interior=source.interior?fileFromBase64(source.interior):null,cover=source.cover?fileFromBase64(source.cover):null,coverWrapImage=source.coverWrapImage?fileFromBase64(source.coverWrapImage):null,insideCoverImage=source.insideCoverImage?fileFromBase64(source.insideCoverImage):null,images=Array.isArray(source.artwork)?source.artwork.map(fileFromBase64):[];
    document.querySelector('#notice').textContent='Opening project and restoring its local artwork…';clearImportedArtwork();
    stacks=restoredStacks;currentStackId=stacks.some(stack=>stack.id===project.currentStackId)?project.currentStackId:stacks[0].id;
    document.querySelector('#dimension-units').value=ui.units==='in'?'in':'mm';
    restoreLayout(ui);
    activateSetupTab(setupTabs.some(tab=>tab.dataset.setupTab===ui.setupTab)?ui.setupTab:'books');
    for(const [id,value] of [['preview-resolution',ui.previewResolution],['pdf-layout',ui.pdfLayout],['image-layout',ui.imageLayout],['cover-image-layout',ui.coverImageLayout],['pdf-box',ui.pdfBox],['render-dpi',String(ui.dpi)],['print-format',ui.printFormat],['cover-direction',ui.coverDirection]])if(value&&document.querySelector(`#${id} option[value="${CSS.escape(String(value))}"]`))document.querySelector(`#${id}`).value=String(value);document.querySelector('#image-size-from-ratio').checked=ui.imageSizeFromRatio!==false;
    document.querySelector('#manual-spine-artwork').checked=Boolean(ui.manualSpineArtwork);document.querySelector('#spine-artwork-bounds').hidden=!ui.manualSpineArtwork;document.querySelector('#spine-art-left').value=Number.isFinite(Number(ui.spineArtworkLeft))&&ui.spineArtworkLeft>0?ui.spineArtworkLeft:49.5;document.querySelector('#spine-art-right').value=Number.isFinite(Number(ui.spineArtworkRight))&&ui.spineArtworkRight>0?ui.spineArtworkRight:50.5;spineArtworkBoundsInitialized=Boolean(ui.spineArtworkBoundsInitialized||ui.manualSpineArtwork);
    if(ui.insets)for(const side of ['top','right','bottom','left'])document.querySelector(`#inset-${side}`).value=Math.max(0,Number(ui.insets[side])||0);
    document.querySelector('#spine-width-mm').value=Math.max(0,Number(ui.spineWidth)||0);document.querySelector('#auto-spine-width').checked=ui.autoSpineWidth!==false;updateUnitBounds();syncControlsFromSettings();
    if(images.length&&!await importImageFiles(images))throw new Error('The image artwork could not be restored.');
    if(interior&&!await importInteriorPdf(interior))throw new Error('The interior PDF could not be restored.');
    if(interior&&Array.isArray(project.interiorPageOrder)&&project.interiorPageOrder.length){const byId=new Map(interiorPageOrder.map(page=>[page.id,page]));const reordered=project.interiorPageOrder.map(id=>byId.get(id)).filter(Boolean);if(reordered.length===interiorPageOrder.length){interiorPageOrder=reordered;applyInteriorPageOrder({refreshGrid:true,resizeBook:false});}}
    if(cover&&!await importCoverPdf(cover))throw new Error('The cover PDF could not be restored.');
    if(coverWrapImage&&!await importCoverWrapImage(coverWrapImage))throw new Error('The cover-wrap image could not be restored.');
    if(insideCoverImage&&!await importInsideCoverFile(insideCoverImage))throw new Error('The inside-cover image could not be restored.');
    restoredStacks.forEach((stack,index)=>{stack.settings=savedSettings[index];});document.querySelector('#spine-width-mm').value=Math.max(0,Number(ui.spineWidth)||0);document.querySelector('#auto-spine-width').checked=ui.autoSpineWidth!==false;
    view=project.view==='grid'?'grid':'spread';
    syncControlsFromSettings();makeBooks({animate:false});document.querySelectorAll('[data-view]').forEach(control=>control.setAttribute('aria-pressed',String(control.dataset.view===view)));
    if(Number.isInteger(project.selected)&&project.selected>=0&&project.selected<entries.length){selected=project.selected;progress=Number.isFinite(project.progress)?project.progress:-1;requestedProgress=Number.isFinite(project.requestedProgress)?project.requestedProgress:progress;turnInput.setLimits(-1,activeStack().settings.sheets+1);turnInput.reset(requestedProgress);entries[selected].model.update(progress);}
    poseBooks(true);const position=project.camera?.position,target=project.camera?.target;if(Array.isArray(position)&&position.length===3&&position.every(Number.isFinite)){camera.position.fromArray(position);controls.target.fromArray(Array.isArray(target)&&target.length===3&&target.every(Number.isFinite)?target:[0,0,0]);controls.update();}else fit(false);
    syncStackSelect();updateLabels();invalidate();document.querySelector('#notice').textContent='Project opened. Files and artwork stayed on this device.';
  }catch(error){document.querySelector('#notice').textContent=`Could not open project: ${error.message}`;}
  finally{button.disabled=false;document.querySelector('#open-project').value='';}
}
document.querySelector('#save-project').addEventListener('click',saveProject);
document.querySelector('#open-project-button').addEventListener('click',()=>document.querySelector('#open-project').click());
document.querySelector('#open-project').addEventListener('change',event=>openProject(event.target.files[0]));
updateUnitBounds();resize();makeBooks();fit(false);invalidate();
