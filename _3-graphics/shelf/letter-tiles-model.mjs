import {Tabletop} from './tabletop-model.mjs';

export const ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const TILE_SPACING=1.02;
export const PLAY_CELLS=100;
export const toCell=value=>Math.round(value/TILE_SPACING-.5);
export const fromCell=cell=>(cell+.5)*TILE_SPACING;
export const snapCoord=value=>fromCell(toCell(value));
// Tile centers sit halfway between grid lines, inside cells -100 through 99.
export const PLAY_LIMIT=(PLAY_CELLS-.5)*TILE_SPACING;
const adjacent=(a,b)=>{
  const x=Math.abs(a[0]-b[0]),z=Math.abs(a[2]-b[2]);
  return x<.18&&Math.abs(z-TILE_SPACING)<.18||z<.18&&Math.abs(x-TILE_SPACING)<.18;
};

export class LetterTabletop extends Tabletop {
  constructor(){super({mode:'letters',board:{width:PLAY_LIMIT*2+2,height:PLAY_LIMIT*2+2},colors:[],decks:[]});}
  reset(){
    this.bodies=[];this.anchor=null;this.events=[];
    const words=[['STORK',0,-3,0,1],['IBIS',-3,-3,1,0],['CRANE',-1,0,1,0],['HERON',3,-1,0,1]],cells=new Map();
    for(const [word,x,z,dx,dz] of words)for(let index=0;index<word.length;index++){
      const letter=word[index],cx=x+dx*index,cz=z+dz*index,key=`${cx},${cz}`;
      if(cells.has(key))continue;
      const body=this.add({kind:'letter',letter,name:`Letter ${letter}`,placed:true,p:[fromCell(cx),.004,fromCell(cz)],half:[.44,.075,.44]});body.placed=true;cells.set(key,body);
    }
    this.revision++;return this.bodies;
  }
  clear(){this.bodies=[];this.anchor=null;this.events=[];this.revision++;return this.bodies;}
  snapshot(){return {serial:this.serial,bodies:this.bodies.map(body=>({...body,p:[...body.p],half:[...body.half],v:[...body.v],tilt:[...body.tilt],angular:[...body.angular],home:[...body.home]}))};}
  restore(state){this.serial=Math.max(this.serial,state.serial);this.bodies=state.bodies.map(body=>({...body,p:[...body.p],half:[...body.half],v:[...body.v],tilt:[...body.tilt],angular:[...body.angular],home:[...body.home],held:false}));this.anchor=null;this.events=[];this.revision++;return this.bodies;}
  remove(id){const before=this.bodies.length;this.bodies=this.bodies.filter(b=>b.id!==id);if(this.bodies.length!==before)this.revision++;}
  vacant(p,ignore=new Set()){
    return !this.bodies.some(b=>b.placed&&!ignore.has(b.id)&&Math.abs(b.p[0]-p[0])<.9&&Math.abs(b.p[2]-p[2])<.9);
  }
  defaultPosition(){
    for(let radius=0;radius<=PLAY_CELLS*2;radius++)for(let dz=-radius;dz<=radius;dz++)for(let dx=-radius;dx<=radius;dx++){
      if(Math.max(Math.abs(dx),Math.abs(dz))!==radius)continue;
      const cx=dx-1,cz=dz-1,p=[fromCell(cx),.004,fromCell(cz)];
      if(cx>=-PLAY_CELLS&&cx<PLAY_CELLS&&cz>=-PLAY_CELLS&&cz<PLAY_CELLS&&this.vacant(p))return p;
    }
    return null;
  }
  addLetter(letter,position){
    if(!ALPHABET.includes(letter)||letter.length!==1)return null;
    const p=position||this.defaultPosition();if(!p)return null;
    return this.add({kind:'letter',letter,name:`Letter ${letter}`,placed:false,p:[Math.max(-PLAY_LIMIT,Math.min(PLAY_LIMIT,snapCoord(p[0]))),p[1],Math.max(-PLAY_LIMIT,Math.min(PLAY_LIMIT,snapCoord(p[2])))],half:[.44,.075,.44]});
  }
  appendLetter(letter){
    const rows=new Map();for(const b of this.bodies)if(b.placed){const key=toCell(b.p[2]);if(!rows.has(key))rows.set(key,[]);rows.get(key).push(b);}
    const row=[...rows.values()].sort((a,b)=>b.length-a.length||Math.abs(a[0].p[2])-Math.abs(b[0].p[2]))[0]||[],maxX=row.length?Math.max(...row.map(b=>b.p[0])):2*TILE_SPACING,z=row.length?row[0].p[2]:0;
    for(let step=1;step<=20;step++){const p=[maxX+step*TILE_SPACING,.004,z];if(p[0]>PLAY_LIMIT)break;if(this.vacant(p)){const b=this.addLetter(letter,p);if(b){b.p=p;this.settle([b]);return b;}}}
    return null;
  }
  detach(id){
    const b=this.get(id);if(!b||!b.placed)return false;
    const origin=[toCell(b.p[0]),toCell(b.p[2])],others=this.bodies.filter(q=>q!==b&&q.placed);
    for(let radius=2;radius<=10;radius++)for(let dz=-radius;dz<=radius;dz++)for(let dx=-radius;dx<=radius;dx++){
      if(Math.max(Math.abs(dx),Math.abs(dz))!==radius)continue;
      const p=[fromCell(origin[0]+dx),.004,fromCell(origin[1]+dz)];
      if(Math.abs(p[0])>PLAY_LIMIT||Math.abs(p[2])>PLAY_LIMIT||!this.vacant(p,new Set([b.id]))||others.some(q=>adjacent(q.p,p)))continue;
      b.p=p;this.settle([b]);return true;
    }
    return false;
  }
  place(id,snap=true){
    const b=this.get(id);if(!b)return false;
    if(snap){b.p[0]=snapCoord(b.p[0]);b.p[2]=snapCoord(b.p[2]);}
    b.p[0]=Math.max(-PLAY_LIMIT,Math.min(PLAY_LIMIT,b.p[0]));b.p[2]=Math.max(-PLAY_LIMIT,Math.min(PLAY_LIMIT,b.p[2]));
    if(!this.vacant(b.p,new Set([id]))){
      if(b.placed)return false;
      const target=[...b.p],candidates=this.bodies.filter(q=>q.placed&&q!==b).flatMap(q=>[[1,0],[0,1],[-1,0],[0,-1]].map(([x,z])=>[q.p[0]+x*TILE_SPACING,.004,q.p[2]+z*TILE_SPACING])).filter(p=>Math.abs(p[0])<=PLAY_LIMIT&&Math.abs(p[2])<=PLAY_LIMIT&&this.vacant(p,new Set([id]))).sort((a,c)=>(a[0]-target[0])**2+(a[2]-target[2])**2-((c[0]-target[0])**2+(c[2]-target[2])**2));
      if(!candidates.length)return false;b.p=candidates[0];
    }
    this.settle([b]);return true;
  }
  cluster(id){
    const first=this.get(id);if(!first)return [];
    const result=[first],seen=new Set([id]);
    for(let i=0;i<result.length;i++)for(const b of this.bodies){
      if(b.placed&&!seen.has(b.id)&&adjacent(result[i].p,b.p)){seen.add(b.id);result.push(b);}
    }
    return result;
  }
  moveCluster(members,originals,dx,dz,snap=false){
    const minX=Math.min(...originals.map(p=>p[0])),maxX=Math.max(...originals.map(p=>p[0])),minZ=Math.min(...originals.map(p=>p[2])),maxZ=Math.max(...originals.map(p=>p[2]));
    dx=Math.max(-PLAY_LIMIT-minX,Math.min(PLAY_LIMIT-maxX,dx));dz=Math.max(-PLAY_LIMIT-minZ,Math.min(PLAY_LIMIT-maxZ,dz));
    members.forEach((b,i)=>{let x=originals[i][0]+dx,z=originals[i][2]+dz;if(snap){x=snapCoord(x);z=snapCoord(z);}b.p=[Math.max(-PLAY_LIMIT,Math.min(PLAY_LIMIT,x)),b.p[1],Math.max(-PLAY_LIMIT,Math.min(PLAY_LIMIT,z))];});
  }
  rotateCluster(members){
    if(!members.length)return;
    const cells=members.map(b=>[toCell(b.p[0]),toCell(b.p[2])]),xs=cells.map(p=>p[0]),zs=cells.map(p=>p[1]),cx=Math.round((Math.min(...xs)+Math.max(...xs))/2),cz=Math.round((Math.min(...zs)+Math.max(...zs))/2);
    // Swap the axes around the cluster center. Unlike a quarter turn, this
    // preserves the reading direction of both horizontal and vertical words.
    members.forEach((b,i)=>{const [x,z]=cells[i];b.p=[fromCell(cx+z-cz),b.p[1],fromCell(cz+x-cx)];});
  }
  settle(members){
    for(const b of members){b.p[1]=.004;b.placed=true;this.release(b.id);this.checkpoint(b);}
    this.revision++;
  }
  finishCluster(members){
    const ids=new Set(members.map(b=>b.id)),overlapped=new Set();
    for(const b of members)for(const q of this.bodies){
      if(ids.has(q.id)||!q.placed||Math.abs(b.p[0]-q.p[0])>=.9||Math.abs(b.p[2]-q.p[2])>=.9)continue;
      const sameCell=toCell(b.p[0])===toCell(q.p[0])&&toCell(b.p[2])===toCell(q.p[2]);
      if(!sameCell||b.letter!==q.letter)return false;
      overlapped.add(q);
    }
    for(const b of overlapped)this.remove(b.id);
    this.settle(members);return true;
  }
  tidy({looseIds=new Set()}={}){
    const original=new Map(this.bodies.map(body=>[body.id,[...body.p]]));
    const remaining=new Set(this.bodies.filter(body=>body.placed).map(body=>body.id)),groups=[];
    while(remaining.size){
      const id=remaining.values().next().value,first=this.get(id);
      if(looseIds.has(id)){remaining.delete(id);groups.push([first]);continue;}
      const group=[first],seen=new Set([id]);
      for(let i=0;i<group.length;i++)for(const body of this.bodies){
        if(!body.placed||looseIds.has(body.id)||seen.has(body.id)||!adjacent(group[i].p,body.p))continue;
        seen.add(body.id);group.push(body);
      }
      for(const body of group)remaining.delete(body.id);
      groups.push(group);
    }
    const clusters=groups.filter(group=>group.length>1),loose=groups.filter(group=>group.length===1).flat(),packed=[];let cursorX=0,cursorZ=0,rowDepth=0;
    for(const group of clusters){const xs=group.map(body=>toCell(body.p[0])),zs=group.map(body=>toCell(body.p[2])),minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs),width=maxX-minX+1,depth=maxZ-minZ+1;
      if(cursorX&&cursorX+width>180){cursorX=0;cursorZ+=rowDepth+2;rowDepth=0;}
      group.forEach((body,index)=>{const x=xs[index]-minX+cursorX,z=zs[index]-minZ+cursorZ;body.p=[fromCell(x),.004,fromCell(z)];packed.push(body);});
      cursorX+=width+2;rowDepth=Math.max(rowDepth,depth);
    }
    if(loose.length){
      if(cursorX){cursorX=0;cursorZ+=rowDepth+2;}
      for(const [index,body] of loose.entries()){
        const row=Math.floor(index/7),column=index%7;
        // Keep one empty cell between loose tiles. Alternate rows shift by one
        // cell so no loose tile touches another and can accidentally make a word.
        body.p=[fromCell(column*2+(row%2)),.004,fromCell(cursorZ+row)];packed.push(body);
      }
    }
    let centerX=0,centerZ=0;if(packed.length){const xs=packed.map(body=>toCell(body.p[0])),zs=packed.map(body=>toCell(body.p[2]));centerX=Math.round((Math.min(...xs)+Math.max(...xs))/2);centerZ=Math.round((Math.min(...zs)+Math.max(...zs))/2);for(const body of packed){body.p[0]=fromCell(toCell(body.p[0])-centerX);body.p[2]=fromCell(toCell(body.p[2])-centerZ);}}
    if(packed.some(body=>Math.abs(toCell(body.p[0]))>=PLAY_CELLS||Math.abs(toCell(body.p[2]))>=PLAY_CELLS)){for(const body of this.bodies)body.p=original.get(body.id)||body.p;return false;}
    this.settle(packed);return true;
  }
  // Tiles stay fixed on their cells. Only explicitly grabbed clusters move.
  step(){return this.bodies.some(b=>b.held);}
}
