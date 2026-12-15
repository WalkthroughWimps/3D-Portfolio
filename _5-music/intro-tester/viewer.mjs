import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createIntroAudio } from './audio.mjs';
import { ensureAudioConsentPrompt, isAudioAllowed } from '../../_7-shared-scripts/audio-consent.js';
import { createPianoIntroConstructor, loadIntroSettings } from './constructor.mjs';
import { initPanelShell } from '../../debug/panel-shell.js';

const host = document.querySelector('#scene');
const status = document.querySelector('#status');
const play = document.querySelector('#play');
const silent = document.querySelector('#silent');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.001, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
host.append(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x344339, 2.2));
const light = new THREE.DirectionalLight(0xffffff, 2); light.position.set(2, 4, 5); scene.add(light);
const orbit = new OrbitControls(camera, renderer.domElement); orbit.enableDamping = true;
const audio = createIntroAudio();
let piano, model, keyboard, backing, top, tabletStand, keys = [], shapeMeshes = [], leftParts = [], rightParts = [], startMs = null, lastMs = 0, sound = false, played = new Set(), baseKeyboardWidth = 1;
let settings = loadIntroSettings();
const shell = initPanelShell();
const constructor = createPianoIntroConstructor({shell,settings,onChange:next=>{settings=next;},onAudition:midi=>{void audio.unlock().then(ok=>{if(ok)audio.noteOn(midi);});}});
shell.openConstructor('piano'); shell.toggleSettings();
const replayControls = document.querySelector('#tester-playback-controls');
replayControls.hidden = false;
constructor.element.append(replayControls);
const clamp = x => Math.min(1, Math.max(0, x));
const ease = x => { x = clamp(x); return x*x*(3-2*x); };
function resize(){const w=host.clientWidth,h=host.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
new ResizeObserver(resize).observe(host); resize();
function run(withSound){
  if(!piano)return;
  audio.stop(); audio.setSettings({clusters:Object.fromEntries(Object.entries(settings.clangs).map(([name,value])=>[name,value.notes]))}); sound=withSound; played=new Set(); startMs=performance.now(); lastMs=0;
  for(const key of keys)if(key.userData.midi>=62 && key.userData.midi<=65)played.add(`key:${key.userData.midi}`);
  for(const key of keys){key.position.y=key.userData.homeY;key.userData.pressUntil=0;}
  status.textContent=withSound?'Playing the introduction.':'Playing silently.';
}
async function begin(withSound){if(withSound && !isAudioAllowed()){await ensureAudioConsentPrompt({requestAfterDeny:true});if(!isAudioAllowed()){status.textContent='Sound is off. You can play silently.';return;}}if(withSound && !await audio.unlock()){status.textContent='Sound is blocked. Select Play with sound again, or play silently.';return;}run(withSound);}
play.addEventListener('click',()=>void begin(true)); silent.addEventListener('click',()=>void begin(false));
function cue(id, fn){if(!played.has(id)){played.add(id);if(sound)fn();}}
function pressKeys(notes, at){for(const key of keys)if(notes.includes(key.userData.midi))key.userData.pressUntil=Math.max(key.userData.pressUntil||0,at+.18);}
function moveWorldY(object, worldY){const point=object.getWorldPosition(new THREE.Vector3());point.y=worldY;object.position.copy(object.parent.worldToLocal(point));}
function alignSides(){
  if(!keyboard||!backing)return;
  piano.updateMatrixWorld(true);
  const body=new THREE.Box3().setFromObject(backing,true);
  const keybed=new THREE.Box3().setFromObject(keyboard,true),bedWidth=keybed.max.x-keybed.min.x,bodyWidth=body.max.x-body.min.x;
  if(bedWidth>0){keyboard.scale.x*=bodyWidth/bedWidth;piano.updateMatrixWorld(true);const fitted=new THREE.Box3().setFromObject(keyboard,true),target=(body.min.x+body.max.x)/2,current=(fitted.min.x+fitted.max.x)/2,point=keyboard.getWorldPosition(new THREE.Vector3());point.x+=target-current;keyboard.position.copy(keyboard.parent.worldToLocal(point));piano.updateMatrixWorld(true);}
  for(const [parts,edge] of [[leftParts,body.min.x],[rightParts,body.max.x]])for(const part of parts){
    const bounds=new THREE.Box3().setFromObject(part,true),center=bounds.getCenter(new THREE.Vector3());
    // Keep the inner face of each side at the case edge throughout the morph.
    const target=edge+(parts===leftParts?-1:1)*bounds.getSize(new THREE.Vector3()).x*.5;
    const point=part.getWorldPosition(new THREE.Vector3());point.x+=target-center.x;
    part.position.copy(part.parent.worldToLocal(point));
  }
  return body;
}
function tick(now){
  requestAnimationFrame(tick); orbit.update();
  if(piano && startMs!==null){
    const t=(now-startMs)/1000, d=settings.timing, settle=d.settle/1000, entrance=Math.max(.01,d.entrance/1000), left=Math.max(.01,d.leftExtend/1000), bounce=Math.max(.01,d.bounce/1000), right=Math.max(.01,d.rightExtend/1000);
    const wallTime=settle+entrance, dropDuration=Math.max(.08,d.firstImpact/1000), impact=wallTime+dropDuration, leftStart=impact, leftEnd=leftStart+left, rightStart=leftEnd+bounce, end=rightStart+right;
    const ep=ease((t-settle)/entrance), lp=ease((t-leftStart)/left), rp=ease((t-rightStart)/right), drop=ease((t-wallTime)/dropDuration);
    piano.position.x=piano.userData.homeX+(1-ep)*piano.userData.width*.9+Math.sin(clamp((t-leftEnd)/bounce)*Math.PI)*piano.userData.width*.045;
    for(const mesh of shapeMeshes){const isTablet=/tablet|screen/i.test(mesh.userData.part);const width=settings.tablet.startWidth+(settings.tablet.endWidth-settings.tablet.startWidth)*(lp+rp)/2;if(mesh.morphTargetInfluences.length>0)mesh.morphTargetInfluences[0]=isTablet?clamp(width):lp;if(mesh.morphTargetInfluences.length>1)mesh.morphTargetInfluences[1]=isTablet?clamp(width):rp;}
    piano.updateMatrixWorld(true);
    if(top)moveWorldY(top,top.userData.landedY+piano.userData.dropHeight*(1-drop));
    if(tabletStand)moveWorldY(tabletStand,tabletStand.userData.landedY+piano.userData.dropHeight*(1-drop));
    const keyboardBounds=alignSides();
    if(keyboardBounds){const width=keyboardBounds.max.x-keyboardBounds.min.x;
      for(const key of keys){const point=key.getWorldPosition(new THREE.Vector3());point.x=keyboardBounds.min.x+key.userData.fraction*width;key.position.copy(key.parent.worldToLocal(point));key.scale.x=key.userData.homeScaleX*width/baseKeyboardWidth;}
    }
    if(t>=impact && lastMs<impact)pressKeys(keys.map(key=>key.userData.midi),t);
    if(t>=impact && settings.clangs.first.enabled)cue('first',()=>audio.cluster('first',{duration:settings.clangs.first.duration}));
    if(t>=leftEnd && lastMs<leftEnd)pressKeys(keys.map(key=>key.userData.midi),t);
    if(t>=leftEnd && settings.clangs.left.enabled)cue('left',()=>audio.cluster('left',{duration:settings.clangs.left.duration}));
    for(const key of keys){const fraction=(key.userData.midi-21)/87; const visible=fraction<.5 ? fraction>=.5-lp*.5 : fraction<=.5+rp*.5;key.visible=visible;
      if(visible && t>=leftStart && settings.revealNotes && !played.has(`key:${key.userData.midi}`)){cue(`key:${key.userData.midi}`,()=>audio.noteOn(key.userData.midi,{velocity:.28}));key.userData.pressUntil=t+.12;}
      key.position.y=key.userData.homeY-(key.userData.pressUntil>t ? piano.userData.width*.002 : 0);
    }
    if(settings.rippleNotes && t>=leftEnd && lastMs<leftEnd){for(let n=21;n<=64;n++)cue(`ripple:${n}`,()=>audio.noteOn(n,{velocity:.2,delay:(n-21)*settings.timing.leftRipple/43000}));}
    if(settings.ending==='ascend' && t>=rightStart && lastMs<rightStart){for(let n=21;n<=108;n++)cue(`ascending:${n}`,()=>audio.noteOn(n,{velocity:.15,delay:(n-21)*(right+settings.timing.ending/1000)/87}));}
    if(t>=end && lastMs<end){if(settings.ending==='final-clang' && settings.clangs.final.enabled)cue('final',()=>audio.cluster('final',{duration:settings.clangs.final.duration}));status.textContent='Finished. Use Play to replay.';startMs=null;}
    lastMs=t;
  }
  renderer.render(scene,camera);
}
requestAnimationFrame(tick);
new GLTFLoader().load('./piano-shapes.glb',gltf=>{
  piano=gltf.scene;scene.add(piano);
  for(const child of piano.children)if(!child.name.startsWith('Wooden_Piano_for_Kids'))child.visible=false;
  piano.traverse(o=>{if(/^noteSticker|^noteAccidental|Stuffed_Toy|Wooden_Cat/.test(o.name))o.visible=false;});
  model=piano.children.find(o=>o.visible);
  piano.traverse(o=>{if(o.isMesh && o.morphTargetInfluences){o.userData.part=o.parent?.name+' '+o.name;shapeMeshes.push(o);}const m=/^(\d{3})_/.exec(o.name||'');if(m && o.isMesh){o.userData.midi=Number(m[1]);o.userData.homeY=o.position.y;keys.push(o);}if(/piano_leftLeg\.008|piano_leftLeg008/.test(o.name)){o.userData.homeX=o.position.x;leftParts.push(o);}if(/stripey_stripes\.002|stripey_stripes002/.test(o.name)){o.userData.homeX=o.position.x;rightParts.push(o);}});
  keyboard=model?.getObjectByName('piano_keyboard');top=model?.getObjectByName('piano_top');tabletStand=model?.getObjectByName('tablet_stand');
  backing=model?.getObjectByName('piano_backing');
  for(const mesh of shapeMeshes)mesh.morphTargetInfluences.fill(0);
  if(tabletStand)tabletStand.rotation.x=Math.PI/2;
  piano.updateMatrixWorld(true);
  // The source study stores its detachable top and screen above the case.
  // Establish their seated positions once, then animate both from above.
  if(top&&backing){const topBox=new THREE.Box3().setFromObject(top,true),backBox=new THREE.Box3().setFromObject(backing,true),clearance=backBox.getSize(new THREE.Vector3()).y*.025;moveWorldY(top,top.getWorldPosition(new THREE.Vector3()).y+backBox.max.y-topBox.min.y+clearance);}
  piano.updateMatrixWorld(true);
  if(tabletStand&&top){const standBox=new THREE.Box3().setFromObject(tabletStand,true),topBox=new THREE.Box3().setFromObject(top,true);moveWorldY(tabletStand,tabletStand.getWorldPosition(new THREE.Vector3()).y+topBox.max.y-standBox.min.y);}
  piano.updateMatrixWorld(true);
  if(top)top.userData.landedY=top.getWorldPosition(new THREE.Vector3()).y;
  if(tabletStand)tabletStand.userData.landedY=tabletStand.getWorldPosition(new THREE.Vector3()).y;
  for(const mesh of shapeMeshes)if(!/tablet|screen/i.test(mesh.userData.part))for(let i=0;i<Math.min(2,mesh.morphTargetInfluences.length);i++)mesh.morphTargetInfluences[i]=1;
  piano.updateMatrixWorld(true);
  const fullBox=new THREE.Box3();for(const object of [keyboard,backing,top])if(object)fullBox.union(new THREE.Box3().setFromObject(object,true));
  const size=fullBox.getSize(new THREE.Vector3()),center=fullBox.getCenter(new THREE.Vector3());
  piano.position.sub(center);piano.userData.homeX=piano.position.x;piano.userData.width=size.x;piano.userData.dropHeight=size.y*.35;
  piano.updateMatrixWorld(true);
  if(top)top.userData.landedY=top.getWorldPosition(new THREE.Vector3()).y;
  if(tabletStand)tabletStand.userData.landedY=tabletStand.getWorldPosition(new THREE.Vector3()).y;
  for(const mesh of shapeMeshes)mesh.morphTargetInfluences.fill(0);
  piano.updateMatrixWorld(true);alignSides();
  const keyCenters=keys.map(key=>key.getWorldPosition(new THREE.Vector3()).x),keyMin=Math.min(...keyCenters),keyMax=Math.max(...keyCenters);
  baseKeyboardWidth=new THREE.Box3().setFromObject(backing,true).getSize(new THREE.Vector3()).x;
  for(const key of keys){key.userData.fraction=(key.getWorldPosition(new THREE.Vector3()).x-keyMin)/Math.max(1,keyMax-keyMin);key.userData.homeScaleX=key.scale.x;}
  const max=Math.max(size.x,size.y,size.z);camera.position.set(0,max*.45,max*1.9);camera.near=max/1000;camera.far=max*100;camera.updateProjectionMatrix();orbit.target.set(0,0,0);orbit.update();
  play.disabled=false;silent.disabled=false;status.textContent='Ready. Play with sound or play silently.';
  if(!isAudioAllowed())status.textContent+=' Site sound is currently off.';
  requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!isAudioAllowed())run(false);else Promise.race([audio.unlock(),new Promise(resolve=>setTimeout(()=>resolve(false),1000))]).then(ok=>{if(ok)run(true);else status.textContent='Ready. Select Play with sound, or continue silently.';});}));
},undefined,error=>{status.textContent=`The piano could not load: ${error.message}`;console.error(error);});

renderer.domElement.addEventListener('pointerdown',event=>{if(!constructor.selectedCluster)return;const rect=renderer.domElement.getBoundingClientRect(),pointer=new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),ray=new THREE.Raycaster();ray.setFromCamera(pointer,camera);const hit=ray.intersectObjects(keys,true)[0];let item=hit?.object;while(item && item.userData.midi==null)item=item.parent;if(item)constructor.toggleNote(item.userData.midi);});
