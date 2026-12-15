import * as THREE from '../vendor/three.module.js';
import {createSheetData,poseSheet,WIDTH,HEIGHT,SHEETS} from './page-geometry.mjs';
import {bindingModel,DEFAULT_BINDING,SPINE_SEGMENTS,LEAF_GAP} from './binding-model.mjs';
import {closedShape} from './closed-shape.mjs';
let cachedThickness=null,cachedClosedBounds=null;
function closedBounds(thickness,binding){
  const key=JSON.stringify([thickness,binding.width,binding.height,binding.sheets,binding.coverThickness]);
  if(key!==cachedThickness){const shape=closedShape({...binding,pageThickness:binding.pageThickness*thickness});cachedThickness=key;cachedClosedBounds={min:shape.size.map(v=>-v/2),max:shape.size.map(v=>v/2)};}
  return cachedClosedBounds;
}
export function createSourceBook({grade,pageSurface,coverSurface,texture,coverColor='#52677b',edgeColor=coverColor,pageColor='#f0eadb',binding={}}){
  const settings={width:WIDTH,height:HEIGHT,sheets:SHEETS,...DEFAULT_BINDING,...binding};
  const origin=closedShape(settings).center;
  const group=new THREE.Group(),detail=new THREE.Group(),proxy=new THREE.Group();group.add(detail,proxy);
  const resources=[],art=[],coverMaterials=[];
  function material(family,options){const m=family.makeMaterial(options);resources.push(m);if(family===coverSurface)coverMaterials.push(m);return m;}
  const edge=material(pageSurface,{color:pageColor}),coverEdge=coverSurface.makeMaterial({color:edgeColor});resources.push(coverEdge);
  function face(file,family,color){const map=texture(file),m=material(family,{color,map});art.push({m,file,color,map});return m;}
  const frontM=[face('front.jpg',coverSurface,coverColor),face('inside-front.jpg',pageSurface,pageColor),coverEdge];
  const backM=[face('inside-back.jpg',pageSurface,pageColor),face('back.jpg',coverSurface,coverColor),coverEdge];
  function sheet(parent,nx,nz,mats){
    const data=createSheetData({nx,nz}),g=new THREE.BufferGeometry();resources.push(g);
    g.setAttribute('position',new THREE.BufferAttribute(data.positions,3).setUsage(THREE.DynamicDrawUsage));g.setAttribute('normal',new THREE.BufferAttribute(data.normals,3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv',new THREE.BufferAttribute(data.uvs,2));g.setIndex(new THREE.BufferAttribute(data.indices,1));
    for(const item of data.groups)g.addGroup(item.start,item.count,item.materialIndex);
    const mesh=new THREE.Mesh(g,mats);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);
    return {mesh,data,apply(pose){data.width=pose.width??WIDTH;data.height=pose.height??HEIGHT;data.thickness=pose.thickness??DEFAULT_BINDING.pageThickness;poseSheet(data,pose);
      for(let i=0;i<data.positions.length;i++)data.positions[i]-=origin[i%3];
      g.attributes.position.needsUpdate=true;g.attributes.normal.needsUpdate=true;g.computeBoundingBox();g.computeBoundingSphere();}};
  }
  const spineArt=face('spine.jpg',coverSurface,coverColor);
  const front=sheet(detail,32,3,frontM),back=sheet(detail,32,3,backM),spine=sheet(detail,SPINE_SEGMENTS,2,[spineArt,spineArt,coverEdge]);
  const tubeLinerMaterial=material(coverSurface,{color:coverColor}),tubeLiner=sheet(detail,SPINE_SEGMENTS,2,[tubeLinerMaterial,tubeLinerMaterial,coverEdge]);tubeLiner.mesh.visible=false;
  const pages=Array.from({length:settings.sheets},(_,i)=>sheet(detail,32,4,[face(`page-${String(i*2+1).padStart(2,'0')}.jpg`,pageSurface,pageColor),face(`page-${String(i*2+2).padStart(2,'0')}.jpg`,pageSurface,pageColor),edge]));
  const grouped=settings.sheets>40;
  const leftBundle=grouped?sheet(detail,32,4,[edge,edge,edge]):null,rightBundle=grouped?sheet(detail,32,4,[edge,edge,edge]):null;
  if(grouped)for(const page of pages)page.mesh.visible=false;
  const pf=sheet(proxy,8,1,frontM),pb=sheet(proxy,8,1,backM),ps=sheet(proxy,20,1,[spineArt,spineArt,coverEdge]),block=sheet(proxy,8,1,[edge,edge,edge]);
  spine.mesh.userData.spine=true;ps.mesh.userData.spine=true;
  let key='',localBounds=null,isClosed=true;
  function update(progress,thickness=1,turns=null,flipStrength=.05){
    const closed=progress<=-.99999||progress>=settings.sheets+1-.00001;
    const next=closed?`${progress<0?'front':'back'}:${thickness}`:`${progress}:${thickness}:${turns?.join(',')}:${flipStrength}`;if(next===key)return localBounds;key=next;
    isClosed=closed;detail.visible=!isClosed;proxy.visible=isClosed;
    const current={...settings,pageThickness:settings.pageThickness*thickness},model=bindingModel(progress,current,.8,0,turns,flipStrength);
    const visible=isClosed?[pf,pb,ps,block]:[front,back,spine];tubeLiner.mesh.visible=false;
    if(isClosed){pf.apply(model.cover('front',pf.data.nx));pb.apply(model.cover('back',pb.data.nx));ps.apply(model.spine());block.apply(model.proxy(block.data.nx));}
    else{
      front.apply(model.cover('front',front.data.nx));back.apply(model.cover('back',back.data.nx));spine.apply(model.spine());
      if(settings.spineType==='tube'){tubeLiner.apply(model.tubeLiner());tubeLiner.mesh.visible=true;visible.push(tubeLiner);}
      if(!grouped){pages.forEach((p,i)=>{p.mesh.visible=true;p.apply(model.page(i,p.data.nx));});visible.push(...pages);}
      else{
        const center=Math.floor(progress),start=Math.max(0,center-3),end=Math.min(settings.sheets,center+5);
        for(let i=0;i<pages.length;i++)pages[i].mesh.visible=i>=start&&i<end;
        for(let i=start;i<end;i++){pages[i].apply(model.page(i,pages[i].data.nx));visible.push(pages[i]);}
        const leftCount=start,rightCount=settings.sheets-end;
        if(leftCount){const mid=Math.floor((start-1)/2),pose=model.page(mid,leftBundle.data.nx);pose.thickness=leftCount*settings.pageThickness+Math.max(0,leftCount-1)*LEAF_GAP;leftBundle.mesh.visible=true;leftBundle.apply(pose);visible.push(leftBundle);}
        else leftBundle.mesh.visible=false;
        if(rightCount){const mid=Math.floor((end+settings.sheets-1)/2),pose=model.page(mid,rightBundle.data.nx);pose.thickness=rightCount*settings.pageThickness+Math.max(0,rightCount-1)*LEAF_GAP;rightBundle.mesh.visible=true;rightBundle.apply(pose);visible.push(rightBundle);}
        else rightBundle.mesh.visible=false;
      }
    }
    const bbox=new THREE.Box3();for(const p of visible)bbox.union(p.mesh.geometry.boundingBox);
    localBounds={min:bbox.min.toArray(),max:bbox.max.toArray()};return localBounds;
  }
  let artworkEnabled=true;
  function applyArtwork({m,color,map}){
    const visibleMap=artworkEnabled?map:null;
    if(m.map!==visibleMap){m.map=visibleMap;m.needsUpdate=true;}
    m.color.set(!visibleMap||visibleMap.userData.placeholder?color:0xffffff);
  }
  function setArtwork(get){for(const item of art){item.map=get(item.file)||texture(item.file);applyArtwork(item);}}
  function setArtworkFile(file,map){for(const item of art)if(item.file===file){item.map=map;applyArtwork(item);}}
  function setArtworkEnabled(enabled){if(artworkEnabled===enabled)return;artworkEnabled=enabled;art.forEach(applyArtwork);}
  update(-1);
  return {grade,group,update,setArtwork,setArtworkFile,setArtworkEnabled,closedBounds:thickness=>closedBounds(thickness,settings),settings,setCoverColor(color){for(const item of art)if(coverMaterials.includes(item.m)){item.color=color;applyArtwork(item);}tubeLinerMaterial.color.set(color);},setCoverEdgeColor(color){coverEdge.color.set(color);},get closed(){return isClosed;},get localBounds(){return localBounds;},dispose(){resources.forEach(r=>r.dispose());}};
}
