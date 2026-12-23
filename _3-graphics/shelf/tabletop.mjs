import {mountCollapsibleSections} from '../../_7-shared-scripts/panel-assembly/CollapsibleSections.mjs';
import {createCardDetailTexture} from './card-detail-texture.mjs';
import {cardFaceGeometry,cardEdgeGeometry,blackRouteTexture} from './card-presentation.mjs';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/OrbitControls.js';
import {Tabletop,STICKS,CARD_THICKNESS,bodyHeight,supportHeight,outsideTable,spreadStep} from './tabletop-model.mjs';
import {FreeformSession,artKey,landmarkLetter} from './freeform-session.mjs';
import {installTablePointer} from './tabletop-pointer.mjs';
import {createD8,d8RestQuaternion,rollD8} from './dice.mjs';
import {createCharacterStand} from './character-stand.mjs';
import {loadTokenSettings,createTokenSettingsPanel} from './token-settings.mjs';
import {getSharedSettings} from '../../_7-shared-scripts/core/settings.js';
import {installItemViewControls} from './item-view-controls.mjs';
const isManor=new URLSearchParams(location.search).get('game')==='manor-mayhem';
const tabletopFolds=mountCollapsibleSections(document.querySelector('.table'),{scope:`page:tabletop-guide:${isManor?'manor':'global'}`,group:'information',headings:false,reorder:false,detailsSelector:'.table-guide'});
// Only the Graphics page's own dialog adds an exit button over the table.
const embedded=parent!==window;document.documentElement.classList.toggle('in-dialog',embedded&&new URLSearchParams(location.search).get('embed')!=='1');document.querySelector('a.back').hidden=embedded;
const stands=new Map();
const $=id=>document.getElementById(id),mount=$('tabletop'),systemReduced=matchMedia('(prefers-reduced-motion: reduce)'),reduced={get matches(){return systemReduced.matches||getSharedSettings().get().accessibility.reducedMotion;}};
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;mount.append(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color('#e3e8dc');const camera=new THREE.PerspectiveCamera(40,1,.2,160),canvas=renderer.domElement;
const orbit=new OrbitControls(camera,canvas);Object.assign(orbit,{enableDamping:false,minDistance:2,maxDistance:65,maxPolarAngle:Math.PI-.03,enablePan:false,mouseButtons:{LEFT:-1,MIDDLE:THREE.MOUSE.PAN,RIGHT:THREE.MOUSE.ROTATE}});
scene.add(new THREE.HemisphereLight(0xffffff,0x9d9f93,1.1));const key=new THREE.DirectionalLight(0xffffff,2);key.position.set(-6,15,9);key.castShadow=true;key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-10,right:10,top:10,bottom:-10,near:1,far:45});key.shadow.bias=-.0001;key.shadow.normalBias=.005;key.shadow.radius=3;scene.add(key);
let cardDetail;
let data,model,game,map,manifest,atlases=[],ready=false,disposed=false,selected='',gesture=null,raf=0,last=0,renderCount=0,viewMode='table',uiRevision='',landmarkMeshes=[];
const objects=new Map(),resources=new Set(),faceCache=new Map(),effects=new Map(),decor=new THREE.Group();scene.add(decor);
const own=r=>(resources.add(r),r),mat=options=>own(new THREE.MeshStandardMaterial({roughness:.9,...options})),ray=new THREE.Raycaster(),point=new THREE.Vector3(),floor=new THREE.Plane(new THREE.Vector3(0,1,0),0),ndc=new THREE.Vector2();ray.params.Line.threshold=.002;
let meepleGeometry,cardBox,stickGeos={},meepleMats=[],edgeMat,decorKey='';
const HINT='Click a deck or piece to see what it can do.';
function invalidate(){if(!disposed&&!document.hidden&&!raf)raf=requestAnimationFrame(render);}
function say(text){if(text)game.message=text;refreshUI(true);invalidate();}
function faceResource(card,back=false){const entry=back?manifest.backs[artKey(card).split(':')[0]]:manifest.cards[artKey(card)];if(!entry)return placeholderFace(card,back);const cacheKey=`${entry.atlas}:${entry.tile}`;if(faceCache.has(cacheKey))return faceCache.get(cacheKey);const value={g:own(cardFaceGeometry(entry.tile)),m:own(new THREE.MeshBasicMaterial({map:atlases[entry.atlas],polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))};faceCache.set(cacheKey,value);return value;}
function placeholderFace(card,back){const key=`blank:${card}:${back}`;if(faceCache.has(key))return faceCache.get(key);const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d');ctx.fillStyle=back?'#67416e':'#f8e4c4';ctx.fillRect(0,0,256,256);ctx.fillStyle=back?'#f8e4c4':'#67416e';ctx.textAlign='center';ctx.font='bold 27px Georgia';ctx.fillText(back?'Manor Mayhem':'Character',128,112);ctx.fillText(back?'✦':String(Number(artKey(card).split(':')[1])),128,153);const t=own(new THREE.CanvasTexture(c));t.colorSpace=THREE.SRGBColorSpace;const value={g:own(new THREE.PlaneGeometry(.836,.836)),m:own(new THREE.MeshBasicMaterial({map:t}))};faceCache.set(key,value);return value;}
function cardMesh(card,up=true){const root=new THREE.Group();root.userData.card=card;const box=new THREE.Mesh(cardBox,edgeMat);root.add(box);
 for(const [top,isBack] of [[true,!up],[false,up]]){const f=faceResource(card,isBack),mesh=new THREE.Mesh(f.g,f.m);mesh.rotation.x=top?-Math.PI/2:Math.PI/2;mesh.position.y=(top?1:-1)*(CARD_THICKNESS/2+.00015);root.add(mesh);}return root;}
function fillPacket(root,cards,up,fanned=false){root.clear();const h=fanned?CARD_THICKNESS+Math.max(0,cards.length-1)*.0008:Math.max(1,cards.length)*CARD_THICKNESS;cards.forEach((card,i)=>{const mesh=cardMesh(card,up);mesh.position.y=fanned?-h/2+CARD_THICKNESS/2+i*.0008:h/2-(i+.5)*CARD_THICKNESS;if(fanned)mesh.position.x=(i-(cards.length-1)/2)*spreadStep(cards.length);root.add(mesh);});}
function stickGeometry(s){const shape=new THREE.Shape(),h=s.width/2,r=s.notch,L=s.length;shape.moveTo(0,-h);shape.lineTo(L-.1,-h);shape.quadraticCurveTo(L,-h,L,-h+.1);shape.lineTo(L,h-.1);shape.quadraticCurveTo(L,h,L-.1,h);shape.lineTo(0,h);shape.lineTo(0,r);shape.absarc(0,0,r,Math.PI/2,-Math.PI/2,true);shape.lineTo(0,-h);const g=own(new THREE.ExtrudeGeometry(shape,{depth:.025,bevelEnabled:true,bevelSize:.002,bevelThickness:.002,bevelSegments:1,curveSegments:16}));g.rotateX(-Math.PI/2);g.translate(0,-.0125,0);return g;}
function makeBody(b){const root=new THREE.Group();root.name=b.name;root.userData.body=b.id;
 if(b.kind==='dice'){const die=createD8({color:b.color,own});root.add(die);root.userData.die=die;}
 else if(b.kind==='stand'){const stand=createCharacterStand({color:b.color,character:b.character,own});root.add(stand.root);stands.set(b.id,stand);stand.update().then(invalidate);}
 else if(b.kind==='meeple'){const mesh=new THREE.Mesh(meepleGeometry,meepleMats[Number(b.id.split('-')[1])-1]);mesh.position.y=-.29917708/2;mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);}
 else if(b.kind==='stick'){const m=mat({color:STICKS[b.vehicle].color,transparent:true,opacity:1}),mesh=new THREE.Mesh(stickGeos[b.vehicle],m);mesh.castShadow=true;mesh.receiveShadow=true;root.userData.stickMaterial=m;root.userData.ownedMaterial=m;root.add(mesh);}
 else{root.userData.packet=new THREE.Group();root.add(root.userData.packet);}
 objects.set(b.id,root);scene.add(root);return root;
}
function dropObject(id){const obj=objects.get(id);if(obj){stands.get(id)?.dispose();stands.delete(id);obj.userData.ownedMaterial?.dispose();resources.delete(obj.userData.ownedMaterial);scene.remove(obj);objects.delete(id);}}
function tweenBody(id,from,to,{duration=340,hop=.14,flipTo=false}={}){const b=model.get(id);if(!b)return;b.held=true;effects.set(id,{kind:'move',start:performance.now(),duration:reduced.matches?1:duration,from,to,hop,flipTo,wrap:b.kind==='meeple'&&Math.abs(to[0]-from[0])>map.width*.65});invalidate();}
function packetAction(b,kind,operation,{direction=1}={}){if(!b||effects.has(b.id))return;const old=[...b.cards],oldUp=b.faceUp;operation();const side=new Map(old.map((id,i)=>[id,i===0?-1:i===1?1:Math.random()<.5?-1:1]));effects.set(b.id,{kind,direction,start:performance.now(),duration:reduced.matches?1:kind==='shuffle'?940:320,order:old,oldUp,next:[...b.cards],side});b.held=true;game.touch();refreshUI(true);invalidate();}
function syncBodies(now){
 for(const id of objects.keys())if(!model.get(id))dropObject(id);
 for(const b of model.bodies){let root=objects.get(b.id)||makeBody(b);root.visible=!b.inactive&&(b.kind!=='cards'||b.cards.length>0);const fx=effects.get(b.id),elapsed=fx?Math.min(1,(now-fx.start)/fx.duration):1,t=elapsed*elapsed*(3-2*elapsed);let p=b.p,extra=0,flip=0;
  if(fx?.kind==='move'){if(fx.wrap){const dir=fx.to[0]>fx.from[0]?-1:1,a=elapsed<.5?fx.from:[-dir*(map.width/2+.3),fx.to[1],fx.to[2]],z=elapsed<.5?[dir*(map.width/2+.3),fx.from[1],fx.from[2]]:fx.to,u=elapsed<.5?elapsed*2:(elapsed-.5)*2;p=a.map((v,i)=>v+(z[i]-v)*u);root.visible=Math.abs(p[0])<map.width/2+.18;}else p=fx.from.map((v,i)=>v+(fx.to[i]-v)*t);extra=Math.sin(elapsed*Math.PI)*fx.hop;if(fx.flipTo)flip=Math.PI*(1-t);}
  if(fx?.kind==='flip'){flip=Math.PI*t*(fx.direction||1);extra=.46*Math.sin(t*Math.PI);}
  const tilt=fx?.kind==='pickup'?fx.oldTilt.map(v=>v*(1-t)):b.tilt||[0,0];root.position.fromArray(p);root.position.y+=supportHeight({...b,tilt})+extra;root.rotation.set(tilt[0]+flip,b.angle,tilt[1],'YXZ');
  if(b.kind==='dice'){const die=root.userData.die;if(b.roll){const t=Math.min(1,(now-b.roll.start)/b.roll.duration),ease=t*t*(3-2*t),target=d8RestQuaternion(b.roll.value,b.roll.yaw);die.quaternion.copy(b.roll.from).slerp(target,ease);const spin=new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI*6*(1-ease),0,Math.PI*4*(1-ease)));die.quaternion.multiply(spin);root.position.y+=Math.sin(t*Math.PI)*.35;if(t===1){b.value=b.roll.value;b.rest=target.toArray();b.roll=null;game.message=`${b.name}: ${b.value}`;game.touch();}}else die.quaternion.fromArray(b.rest||d8RestQuaternion(1).toArray());}
  if(b.kind==='cards'){b.half[1]=bodyHeight(b)/2;const cards=fx&&fx.order?fx.order:b.cards,up=fx&&fx.order?fx.oldUp:b.faceUp,key=cards.join('|')+':'+up+':'+!!b.fanned;if(root.userData.key!==key){fillPacket(root.userData.packet,cards,up,b.fanned);root.userData.key=key;}
   if(fx?.kind==='shuffle'){const split=elapsed<.22?elapsed/.22:elapsed<.76?1:1-(elapsed-.76)/.24,merge=Math.max(0,(elapsed-.76)/.24),nextIndex=new Map(fx.next.map((id,i)=>[id,i]));root.userData.packet.children.forEach((c,i)=>{c.position.x=fx.side.get(c.userData.card)*.65*split;c.position.z=(i%3-1)*.035*split;c.rotation.y=fx.side.get(c.userData.card)*.11*split;c.position.y=cards.length*CARD_THICKNESS/2-((i+(nextIndex.get(c.userData.card)-i)*merge)+.5)*CARD_THICKNESS+.08*Math.sin(Math.PI*split);});}
  }
  if(b.kind==='stick'){const m=root.userData.stickMaterial;m.opacity=b.sweeping?.35:1;m.depthWrite=!b.sweeping;root.renderOrder=b.sweeping?3:0;}
  if(fx&&elapsed>=1){if(fx.kind==='shuffle'){game.message='Shuffled '+b.cards.length+' cards.';game.touch();}effects.delete(b.id);b.held=gesture?.id===b.id;root.userData.key='';}
 }
}
function project(p){const r=canvas.getBoundingClientRect(),v=new THREE.Vector3(...p).project(camera);return [r.left+(v.x+1)*r.width/2,r.top+(1-v.y)*r.height/2];}
function refreshDecor(){const key=game.players.map((p,i)=>`${i===game.active}:${p.hand.join(',')}`).join('|')+game.targets.join('|');if(key===decorKey)return;decorKey=key;decor.clear();
 game.players.forEach((p,i)=>{if(i===game.active)return;const theta=i/game.players.length*Math.PI*2+Math.PI/2,cx=Math.cos(theta)*(map.width/2+1),cz=Math.sin(theta)*(map.height/2+.65);p.hand.forEach((card,k)=>{const m=cardMesh(card,false);m.position.set(cx+(k-(p.hand.length-1)/2)*.20,.015+k*.001,cz);m.rotation.y=theta+Math.PI/2+(k-(p.hand.length-1)/2)*.06;decor.add(m);});});
 game.targets.forEach((card,i)=>{const m=cardMesh(card,true);m.position.set(-map.width/2-.65,.02,-1.4+i*1.05);decor.add(m);});
}
// A flat outline under the selected piece, so the bottom panel's buttons have a visible subject.
const highlight=new THREE.Mesh(own(new THREE.PlaneGeometry(1,1)),own(new THREE.MeshBasicMaterial({color:'#f0a020',transparent:true,opacity:.85,depthWrite:false})));highlight.rotation.order='YXZ';highlight.rotation.x=-Math.PI/2;highlight.visible=false;scene.add(highlight);
function syncHighlight(){const b=model.get(selected);highlight.visible=!!b;if(!b)return;const f=model.footprint(b);highlight.position.set(f.x,.0025,f.z);highlight.rotation.y=b.angle;highlight.scale.set(f.hx*2+.13,f.hz*2+.13,1);}
function syncLandmarks(dt){const targets=new Set(game.targets.map(landmarkLetter));let moving=false;for(const mesh of landmarkMeshes){const goal=targets.has(mesh.userData.label)?1.2:1,old=mesh.scale.x,next=reduced.matches?goal:THREE.MathUtils.damp(old,goal,18,dt);mesh.scale.setScalar(Math.abs(next-goal)<.001?goal:next);if(Math.abs(mesh.scale.x-goal)>.001)moving=true;}return moving;}
function looseFor(b){if(b?.kind!=='cards'||b.fanned||b.role&&b.role!=='supply')return [];return model.bodies.filter(q=>q!==b&&q.kind==='cards'&&q.cards.length===1&&!q.fanned&&!q.role&&!q.held&&!effects.has(q.id)&&q.family===b.family);}
function pieceName(b){return b.kind==='cards'?`${b.name} · ${b.cards.length} ${b.cards.length===1?'card':'cards'}`:b.name;}
function refreshUI(force=false){if(!ready)return;const rev=`${model.revision}:${game.revision}:${selected}`;if(!force&&rev===uiRevision)return;uiRevision=rev;
 $('status').textContent=game.message;
 const b=model.get(selected),cards=b?.kind==='cards',many=cards&&b.cards.length>1;
 const detailKey=cards&&b.faceUp&&b.cards.length?artKey(b.cards[0]):'',entry=manifest.cards[detailKey];
 cardDetail?.select(entry?.detail?{key:detailKey,url:`assets/gc-cards/${entry.detail}?v=${manifest.revision||0}`,tile:entry.tile,material:faceResource(b.cards[0]).m,base:atlases[entry.atlas]}:null);
 $('selected-object').replaceChildren(new Option('Choose a piece',''),...model.bodies.filter(b=>!b.inactive).map(b=>new Option(pieceName(b),b.id)));$('selected-object').value=b?selected:'';
 // Only offer what the selected piece can do.
 const turns=!!b&&!cards&&b.kind!=='dice';
 for(const [id,show] of Object.entries({'draw-cards':many&&!b.fanned,'flip-object':cards,'fan-cards':many,'shuffle-deck':many,'gather-deck':looseFor(b).length>0,'roll-die':b?.kind==='dice','turn-left':turns,'turn-right':turns,'reset-object':!!b?.start}))$(id).hidden=!show;
 $('roll-die').disabled=!!b?.roll;$('fan-cards').textContent=b?.fanned?'Stack up':'Spread out';
 refreshDecor();
}
function select(id){selected=id||'';refreshUI(true);invalidate();}
function rollDie(b){if(b?.kind!=='dice'||b.roll)return;const die=objects.get(b.id)?.userData.die;if(!die)return;const value=rollD8();b.roll={start:performance.now(),duration:reduced.matches?1:850,value,yaw:Math.random()*Math.PI*2,from:die.quaternion.clone()};say(`Rolling ${b.name}…`);invalidate();}
let timers=[],generation=0;
function later(fn,ms){const gen=generation;timers.push({at:performance.now()+(reduced.matches?1:ms),fn:()=>{if(gen===generation)fn();}});invalidate();}
function removeBody(b){model.bodies.splice(model.bodies.indexOf(b),1);model.revision++;}
function playFromFan(hand,card){const from=[...hand.p],body=model.playFromFan(hand.id,card,performance.now());if(!body)return;tweenBody(body.id,from,[...body.p],{duration:300,hop:.08});game.touch();say('Drag the card back onto the others to return it.');}
function drawPacket(b,count=1){if(b.kind!=='cards')return;if(b.fanned){playFromFan(b,b.cards.at(-1));return;}if(b.cards.length===1){say('Drag to move this card.');return;}const from=[...b.p],turn=!b.faceUp,drawn=model.draw(b.id,count);for(const card of drawn)tweenBody(card.id,from,[...card.p],{duration:turn?460:300,hop:turn?.5:.12,flipTo:turn});game.touch();say(b.cards.length?`Drew a card. ${b.cards.length} left.`:'Drew the last card.');}
function action(kind,id=selected,options={}){const b=model.get(id);if(!b||effects.has(id))return;
 if(kind==='roll')rollDie(b);
 if(kind==='fan'&&b.kind==='cards'){model.fan(id);game.touch();say(b.fanned?'Click a card to slide it out.':'Cards stacked.');}
 if(kind==='draw'&&b.kind==='cards')drawPacket(b);
 if(kind==='shuffle'&&b.kind==='cards'&&b.cards.length>1){packetAction(b,'shuffle',()=>model.shuffle(id));say('Shuffling…');}
 if(kind==='flip'&&b.kind==='cards')packetAction(b,'flip',()=>model.flip(id),options);
 if(kind==='gather'&&b.kind==='cards'){
  const loose=looseFor(b);if(!loose.length)return;
  loose.forEach(q=>{tweenBody(q.id,[...q.p],[...b.p]);later(()=>{if(!model.get(q.id)||!model.get(b.id))return;b.cards.push(...q.cards);removeBody(q);game.touch();refreshUI(true);},340);});
  say(`Collected ${loose.length} loose ${loose.length===1?'card':'cards'}.`);
 }
 if(kind==='reset'&&b.start){const from=[...b.p];b.home=[...b.start];b.homeAngle=b.startAngle;model.resetBody(b);model.events.length=0;tweenBody(id,from,[...b.p]);say(`${b.name} put back.`);}
 refreshUI(true);invalidate();}
function pointerRay(e){const r=canvas.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);ray.setFromCamera(ndc,camera);}
function pickHit(e,{includeBusy=false}={}){pointerRay(e);scene.updateMatrixWorld(true);const meshes=[];for(const [id,obj] of objects){const b=model.get(id);if(!b||b.sweeping||b.inactive||!includeBusy&&effects.has(id))continue;obj.traverseVisible(o=>{if(o.isMesh)meshes.push(o);});}const hit=ray.intersectObjects(meshes,false)[0];let o=hit?.object,card=null;while(o&&!o.userData.body){if(o.userData.card)card=o.userData.card;o=o.parent;}return o?{body:model.get(o.userData.body),card}:null;}
function handAt(card){if(card.kind!=='cards'||card.cards.length!==1)return null;return model.bodies.find(hand=>{if(hand===card||!hand.fanned||!hand.cards.length)return false;const dx=card.p[0]-hand.p[0],dz=card.p[2]-hand.p[2],c=Math.cos(hand.angle),t=Math.sin(hand.angle);return Math.abs(dx*c-dz*t)<=hand.half[0]+.2&&Math.abs(dx*t+dz*c)<=.62&&Math.abs(card.p[1]-hand.p[1])<.7;});}
// Dropping cards on a matching pile puts them on top of it.
function pileAt(card){if(card.kind!=='cards'||card.fanned||card.role)return null;return model.bodies.find(pile=>pile!==card&&pile.kind==='cards'&&!pile.fanned&&pile.family===card.family&&!effects.has(pile.id)&&Math.hypot(card.p[0]-pile.p[0],card.p[2]-pile.p[2])<.45);}
function onPlane(e,height=0){pointerRay(e);floor.constant=-height;return ray.ray.intersectPlane(floor,point)?point.clone():null;}
function stop(e){e.preventDefault();e.stopImmediatePropagation();}
function clearGesture(cancel=false){if(!gesture)return;const b=model.get(gesture.id);if(b?.held&&!effects.has(b.id)){model.release(b.id);if(cancel)b.p=[...gesture.original];}gesture=null;orbit.enabled=true;invalidate();}
function startObjectDrag(e,hit){
 const b=hit.body,lift=b.p[1]+.13,p=onPlane(e,lift);if(!p)return;
 mount.focus({preventScroll:true});const oldTilt=[...b.tilt];model.grab(b.id);
 if(Math.hypot(...oldTilt)>.005)effects.set(b.id,{kind:'pickup',oldTilt,start:performance.now(),duration:reduced.matches?1:160});
 if(model.anchor?.stick===b.id)model.unpin();
 gesture={id:b.id,card:hit.card,pointer:e.pointerId,start:[e.clientX,e.clientY],time:performance.now(),original:[...b.p],offset:[b.p[0]-p.x,b.p[2]-p.z],lift,moved:false,samples:[]};
 b.p[1]=lift;invalidate();
}
function moveObjectDrag(e){
 const g=gesture,b=model.get(g?.id);if(!b){clearGesture();return;}
 if(Math.hypot(e.clientX-g.start[0],e.clientY-g.start[1])>4)g.moved=true;if(!g.moved)return;
 const p=onPlane(e,g.lift);if(!p)return;b.p=[p.x+g.offset[0],g.lift,p.z+g.offset[1]];
 const now=performance.now();g.samples.push({p:[...b.p],time:now});g.samples=g.samples.filter(s=>now-s.time<90);invalidate();
}
function endObjectDrag(e,allowTap){
 const g=gesture,b=model.get(g?.id);gesture=null;if(!b)return;
 const hand=g.moved?handAt(b):null;
 if(hand&&model.addToFan(b.id,hand.id,performance.now())){selected=hand.id;game.touch();say('Card added.');return;}
 const pile=g.moved&&!hand?pileAt(b):null;
 if(pile&&model.addToPile(b.id,pile.id)){selected=pile.id;game.touch();say(`Added to the pile. ${pile.cards.length} cards.`);return;}
 if(!g.moved){b.p=[...g.original];model.release(b.id);
  if(allowTap&&b.kind==='dice')rollDie(b);
  else if(allowTap&&b.kind==='cards'){if(b.fanned)playFromFan(b,g.card||b.cards.at(-1));else drawPacket(b);}
 }else{
  const recent=g.samples.filter(s=>performance.now()-s.time<95);let velocity=[0,0,0];
  if(!reduced.matches&&recent.length>1){const a=recent[0],z=recent.at(-1),dt=(z.time-a.time)/1000;if(dt>.012)velocity=z.p.map((v,i)=>(v-a.p[i])/dt*.48);}
  if(Math.hypot(...velocity)<4.5)velocity=[0,0,0];model.release(b.id,velocity);if(!Math.hypot(...velocity))model.checkpoint(b);
  say(`${b.name} ${Math.hypot(...velocity)?'released':'placed'}.`);
 }
 refreshUI(true);invalidate();
}
const tabletopInput=installTablePointer({element:canvas,ready:()=>ready&&!disposed,getHit:e=>{const hit=pickHit(e,{includeBusy:true});return hit?{...hit,busy:effects.has(hit.body.id)}:null;},getDrag:()=>gesture,
 startDrag:startObjectDrag,moveDrag:moveObjectDrag,endDrag:endObjectDrag,cancelDrag:()=>clearGesture(true),select:id=>{select(id);mount.focus({preventScroll:true});},
 rightClick:id=>action('flip',id),setCameraEnabled:enabled=>{orbit.enabled=enabled;invalidate();}
});
// The focus ring is for keyboard use; a click focuses the table without drawing it.
mount.addEventListener('pointerdown',()=>mount.classList.add('pointer-focus'),{capture:true});mount.addEventListener('keydown',()=>mount.classList.remove('pointer-focus'),{capture:true});mount.addEventListener('blur',()=>mount.classList.remove('pointer-focus'));
// Scrolling zooms, except that it turns whatever is being held.
canvas.addEventListener('wheel',e=>{const b=gesture&&model.get(gesture.id);if(!b)return;stop(e);b.angle-=Math.sign(e.deltaY)*Math.PI/24;invalidate();},{capture:true,passive:false});
function rotate(sign,fine=false){const b=model.get(selected);if(!b)return;b.angle+=sign*(fine?1:5)*Math.PI/180;model.checkpoint(b);invalidate();}
mount.addEventListener('keydown',e=>{if(!ready)return;const key=e.key.toLowerCase(),b=model.get(selected);if(key==='escape'){tabletopInput.cancel();select('');return;}if(!b||e.ctrlKey||e.metaKey||e.altKey)return;if(['q','e','f','h','r','d','s','g','arrowleft','arrowright','arrowup','arrowdown'].includes(key)){e.preventDefault();if(key==='q'||key==='e')rotate(key==='q'?1:-1,e.shiftKey);else if(key==='f')action('flip');else if(key==='h')action('fan');else if(key==='r')action('reset');else if(key==='d')action(b.kind==='dice'?'roll':'draw');else if(key==='s')action('shuffle');else if(key==='g')action('gather');else{const amount=e.shiftKey?.025:.13;if(key==='arrowleft')b.p[0]-=amount;if(key==='arrowright')b.p[0]+=amount;if(key==='arrowup')b.p[2]-=amount;if(key==='arrowdown')b.p[2]+=amount;if(outsideTable(b.p,map))model.resetBody(b);else model.checkpoint(b);invalidate();}}});
function markStarts(){for(const b of model.bodies){b.start=[...b.home];b.startAngle=b.homeAngle;}}
function restartGame(){generation++;timers=[];tabletopInput.cancel();effects.clear();for(const id of objects.keys())dropObject(id);game.setup(2);markStarts();game.message=HINT;selected='';uiRevision=decorKey='';refreshUI(true);invalidate();}
$('selected-object').addEventListener('change',e=>select(e.target.value));
for(const [id,kind] of [['fan-cards','fan'],['draw-cards','draw'],['shuffle-deck','shuffle'],['gather-deck','gather'],['flip-object','flip'],['reset-object','reset'],['roll-die','roll']])$(id).addEventListener('click',()=>action(kind));

for(const [id,sign] of [['turn-left',1],['turn-right',-1]])$(id).addEventListener('click',()=>rotate(sign*3));
$('reset-table').addEventListener('click',restartGame);
let sharedMouse;function fit(mode=viewMode){if(!ready)return;viewMode=mode;camera.aspect=mount.clientWidth/mount.clientHeight;camera.updateProjectionMatrix();const half=camera.fov*Math.PI/360,distance=Math.max(map.height+2.3,(map.width+4.0)/camera.aspect)/(2*Math.tan(half))*1.03;orbit.target.set(.55,0,.3);const direction=mode==='top'?new THREE.Vector3(0,1,.001):new THREE.Vector3(.04,1,.68);camera.position.copy(orbit.target).add(direction.normalize().multiplyScalar(distance));orbit.update();sharedMouse?.captureDefaultPose();$('top-view').classList.toggle('active',mode==='top');$('table-view').classList.toggle('active',mode!=='top');invalidate();}
$('top-view').addEventListener('click',()=>fit('top'));$('table-view').addEventListener('click',()=>fit('table'));$('fit-view').addEventListener('click',()=>fit());orbit.addEventListener('change',invalidate);
function render(now){raf=0;if(!ready)return;const dt=last?Math.min(.05,(now-last)/1000):0;last=now;
 for(const task of timers.filter(t=>t.at<=now))task.fn();timers=timers.filter(t=>t.at>now);for(const id of effects.keys())if(!model.get(id))effects.delete(id);
 const moving=model.step(dt);if(gesture&&!model.get(gesture.id)?.held)clearGesture();syncBodies(now);refreshUI();refreshDecor();syncHighlight();const landmarkMoving=syncLandmarks(dt);renderer.render(scene,camera);renderCount++;
 if(model.events.length){game.message=model.events.pop();refreshUI(true);}const stats={triangles:renderer.info.render.triangles,draws:renderer.info.render.calls};
 scene.updateMatrixWorld(true);
 $('tabletop-diagnostics').textContent=JSON.stringify({ready:true,revision:game.revision,selected,anchor:model.anchor,phase:game.phase,active:game.active,remaining:game.remaining,previous:game.previous,vehicle:game.vehicle,targets:game.targets,players:game.players.map(p=>({name:p.name,node:p.node,hand:p.hand,score:p.score,body:p.body})),cardCount:game.allCards().length,uniqueCards:new Set(game.allCards()).size,composition:game.copies,renderCount,moving,animations:[...effects].map(([id,e])=>({id,kind:e.kind})),gesture:gesture&&{id:gesture.id,moved:gesture.moved,lift:gesture.lift},board:map,landmarks:landmarkMeshes.map(m=>({label:m.userData.label,scale:m.scale.x,p:m.position.toArray()})),input:{...tabletopInput.state,highlight:highlight.visible},artwork:{revision:manifest.revision,detailTexture:cardDetail?.state,frontsLoaded:Object.keys(manifest.cards).length,backsLoaded:Object.keys(manifest.backs).length},memory:renderer.info.memory,stats,bodies:model.bodies.map(b=>({id:b.id,name:b.name,kind:b.kind,p:b.p,angle:b.angle,tilt:b.tilt,value:b.value,rolling:!!b.roll,rest:b.rest,cards:b.cards,faceUp:b.faceUp,fanned:!!b.fanned,role:b.role,sweeping:b.sweeping,screen:project([b.p[0]+(b.kind==='stick'?Math.cos(b.angle)*b.length/2:0),b.p[1]+bodyHeight(b)/2,b.p[2]-(b.kind==='stick'?Math.sin(b.angle)*b.length/2:0)])})),camera:{enabled:orbit.enabled,position:camera.position.toArray(),target:orbit.target.toArray()},reducedMotion:reduced.matches});
 if(moving||landmarkMoving||gesture||effects.size||timers.length||model.bodies.some(b=>b.roll))invalidate();
}
const resize=new ResizeObserver(()=>{renderer.setSize(mount.clientWidth,mount.clientHeight,false);fit();});resize.observe(mount);
function suspend(){tabletopInput.cancel();last=0;if(raf)cancelAnimationFrame(raf);raf=0;}
window.addEventListener('blur',()=>{tabletopInput.cancel();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();else{last=0;invalidate();}});
window.addEventListener('pagehide',e=>{suspend();if(e.persisted)return;disposed=true;cardDetail?.dispose();tabletopFolds.dispose();resize.disconnect();tabletopInput.dispose();sharedMouse?.dispose();orbit.dispose();stands.forEach(s=>s.dispose());resources.forEach(r=>r.dispose());renderer.dispose();});window.addEventListener('pageshow',()=>{last=0;invalidate();});
async function init(){try{
 [data,map,manifest]=await Promise.all([fetch('global-conquest-pieces.json').then(r=>r.json()),fetch('global-conquest-map.json').then(r=>r.json()),fetch('assets/gc-cards/manifest.json',{cache:'no-cache'}).then(r=>r.json())]);if(Object.keys(manifest.cards).length!==41||Object.keys(manifest.backs).length!==2)throw Error('The complete original card artwork is required.');
 const count=Math.max(...[...Object.values(manifest.cards),...Object.values(manifest.backs)].map(e=>e.atlas))+1;
 atlases=await Promise.all(Array.from({length:count},async(_,i)=>{const t=own(await new THREE.TextureLoader().loadAsync(`assets/gc-cards/atlas-${i}.jpg?v=${manifest.revision||0}`));t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t;}));
 cardDetail=createCardDetailTexture({anisotropy:Math.min(8,renderer.capabilities.getMaxAnisotropy()),invalidate});
 if(isManor){map={...map,width:8.8,height:8.8*1449/2048,nodes:[],edges:[],blueEdges:[],landmarkIcons:[]};data={...data,mode:'manor',board:{width:map.width,height:map.height},decks:[{id:'characters',label:'Blank character cards',cards:['001','002','003','004','005','006']}]};}
 let boardTexture=own(await new THREE.TextureLoader().loadAsync(isManor?'assets/games/game-art-3.jpg':'assets/games/global-conquest-base.jpg?v=20261027-card-spaces-3'));if(!isManor)boardTexture=own(blackRouteTexture(boardTexture.image,map));boardTexture.colorSpace=THREE.SRGBColorSpace;boardTexture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 const iconTexture=own(await new THREE.TextureLoader().loadAsync('assets/games/global-conquest-landmarks.png'));iconTexture.colorSpace=THREE.SRGBColorSpace;iconTexture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());const iconMat=own(new THREE.MeshBasicMaterial({map:iconTexture,transparent:true,depthWrite:false,alphaTest:.015}));
 for(const icon of map.landmarkIcons){const g=own(new THREE.PlaneGeometry(...icon.size)),uv=g.attributes.uv,[u0,v0,u1,v1]=icon.uv;uv.setXY(0,u0,v1);uv.setXY(1,u1,v1);uv.setXY(2,u0,v0);uv.setXY(3,u1,v0);const mesh=new THREE.Mesh(g,iconMat);mesh.rotation.x=-Math.PI/2;mesh.position.set(icon.p[0],.006,icon.p[1]);mesh.userData.label=icon.label;scene.add(mesh);landmarkMeshes.push(mesh);}
 meepleGeometry=own(new THREE.BufferGeometry());meepleGeometry.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));meepleGeometry.setAttribute('normal',new THREE.Float32BufferAttribute(data.normals,3));meepleGeometry.computeBoundingSphere();meepleMats=data.colors.map(c=>mat({color:new THREE.Color().setRGB(...c.color)}));cardBox=own(cardEdgeGeometry(CARD_THICKNESS));edgeMat=mat({color:'#20333b'});for(const [name,s] of Object.entries(STICKS))stickGeos[name]=stickGeometry(s);
 const slab=new THREE.Mesh(own(new THREE.BoxGeometry(map.width,.045,map.height)),mat({color:'#204631'}));slab.position.y=-.023;slab.receiveShadow=true;scene.add(slab);const board=new THREE.Mesh(own(new THREE.PlaneGeometry(map.width,map.height)),own(new THREE.MeshBasicMaterial({map:boardTexture})));board.rotation.x=-Math.PI/2;board.position.y=.0006;scene.add(board);const shadows=new THREE.Mesh(own(new THREE.PlaneGeometry(map.width,map.height)),own(new THREE.ShadowMaterial({opacity:.17})));shadows.rotation.x=-Math.PI/2;shadows.position.y=.001;shadows.receiveShadow=true;scene.add(shadows);const table=new THREE.Mesh(own(new THREE.PlaneGeometry(150,150)),mat({color:'#dfe5d5'}));table.rotation.x=-Math.PI/2;table.position.y=-.047;table.receiveShadow=true;scene.add(table);
 model=new Tabletop(data);game=new FreeformSession(model,map,{players:2,copies:4});markStarts();game.message=HINT;
 document.querySelector('h1').textContent=isManor?'Manor Mayhem':'Global Conquest';document.title=`${isManor?'Manor Mayhem':'Global Conquest'} · Tabletop`;mount.setAttribute('aria-label','Game table. Choose a piece in the panel below, then use the arrow keys here to move it.');if(isManor){$('click-label').textContent='Click a deck or die';$('click-result').textContent='to draw or roll';}
 sharedMouse=installItemViewControls({controls:orbit,camera,domElement:canvas,pivotOnRightDown:false,canInteract:()=>ready&&!gesture&&!tabletopInput.state.onPiece,handleRightButton:false,getHitPoint:e=>onPlane(e),getDefaultFocusPoint:()=>new THREE.Vector3(.25,0,.3),onFocusStart:invalidate,onFocusComplete:invalidate});
 ready=true;document.querySelector('.table-bar').inert=false;$('loading').hidden=true;refreshUI(true);fit();invalidate();
 }catch(error){$('loading').textContent=`The table could not load: ${error.message}`;console.error(error);}}
$('token-settings').hidden=!isManor;if(isManor)$('token-settings').append(createTokenSettingsPanel());
function updateStands(event){if(event?.type==='storage'&&event.key!=='site.games.character-stands.v1')return;const settings=loadTokenSettings();stands.forEach(stand=>stand.update(settings).then(invalidate));}
addEventListener('storage',updateStands);addEventListener('character-stand-settings',updateStands);
init();

for(const link of document.querySelectorAll('a.back,header a'))link.addEventListener('click',e=>{if(parent!==window){e.preventDefault();parent.postMessage({type:'tabletop:return'},location.origin);}});
