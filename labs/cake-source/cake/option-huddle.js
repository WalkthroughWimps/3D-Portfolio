/* Shared measured ingredient huddle. Seeded placement keeps each category stable. */
(() => {
  const hash = value => { let h=2166136261; for(const c of String(value)) h=Math.imul(h^c.charCodeAt(0),16777619); return h>>>0; };
  const intersects=(a,b)=>a.x<b.x+b.w-.01&&a.x+a.w>b.x+.01&&a.y<b.y+b.h-.01&&a.y+a.h>b.y+.01;
  const contains=(a,b)=>a.x<=b.x+.01&&a.y<=b.y+.01&&a.x+a.w>=b.x+b.w-.01&&a.y+a.h>=b.y+b.h-.01;
  function subtract(free,box){
    const next=[];
    for(const r of free){
      if(!intersects(r,box)){next.push(r);continue;}
      if(box.x>r.x)next.push({x:r.x,y:r.y,w:box.x-r.x,h:r.h});
      if(box.x+box.w<r.x+r.w)next.push({x:box.x+box.w,y:r.y,w:r.x+r.w-box.x-box.w,h:r.h});
      if(box.y>r.y)next.push({x:r.x,y:r.y,w:r.w,h:box.y-r.y});
      if(box.y+box.h<r.y+r.h)next.push({x:r.x,y:box.y+box.h,w:r.w,h:r.y+r.h-box.y-box.h});
    }
    return next.filter((r,i)=>r.w>=1&&r.h>=1&&!next.some((q,j)=>i!==j&&contains(q,r)&&(q.w*q.h>r.w*r.h||j<i)));
  }
  // Staggered rows: choose the row count that gives the largest art, centre uneven rows so
  // they interlock, then wobble and tilt each item inside its own cell. Cells never
  // overlap, so neither can the items.
  function placeStaggered(data,w,h,obstacles,rand,artMax,wobble=.85,align='spread'){
    const pad=8,left=Math.max(pad,...obstacles.filter(o=>o.x+o.w/2<w/2).map(o=>o.x+o.w+10)),right=Math.max(pad,...obstacles.filter(o=>o.x+o.w/2>=w/2).map(o=>w-o.x+10));
    const W=w-left-right,n=data.length;let H=h-pad*2;if(W<44||H<44||!n)return false;
    const rowsFor=r=>{const base=Math.floor(n/r),extra=n%r,order=[...Array(r).keys()].sort((a,b)=>a%2-b%2||a-b);const counts=Array(r).fill(base);for(let i=0;i<extra;i++)counts[order[i]]++;return counts;};
    // Many options in a small panel: accept smaller art (never below 26px), then scroll.
    // Names must not touch: compare the longest word of each choice with its neighbour's, at the smallest text size.
    // A word wider than its column spills to the right, so it needs more room on that side.
    const ruler=document.createElement('canvas').getContext('2d');ruler.font='600 12px Georgia,serif';
    const words=data.map(item=>Math.max(...item.label.split(/\s+/).map(word=>ruler.measureText(word).width))),comfy=Math.max(...words)+28;
    const namesClear=(counts,cellW)=>{let i=0;const room=cellW-8;for(const count of counts){for(let col=1;col<count;col++){const a=words[i+col-1],b=words[i+col];if(Math.max(a/2,a-room/2)+Math.min(b,room)/2+5>cellW)return false;}i+=count;}return true;};
    const fit=(r,rowH,floor,clear=false)=>{
      const counts=rowsFor(r),cols=Math.max(...counts),cellW=W/cols,cellH=rowH;
      const font=Math.max(12,Math.min(20,cellW*.11,(cellW-16)/7.5)),labelH=font*2.3+12;
      const art=Math.floor(Math.min(artMax,cellW*.62,(cellH-labelH)*.88));
      if(art<floor||cellW<60||clear&&!namesClear(counts,cellW))return null;
      return {r,counts,cellW,cellH,font,art,score:art-r*8-Math.max(0,100-cellW)*1.5};
    };
    let best=null;
    for(const [floor,clear] of [[40,true],[26,true],[40,false],[26,false]]){
      for(let r=1;r<=n;r++){const c=fit(r,H/r,floor,clear);if(c&&(!best||c.score>best.score))best=c;}
      if(best)break;
    }
    if(!best){
      // Last resort: 40px art, rows of natural height, and the area scrolls.
      const cols=Math.max(1,Math.floor(W/Math.max(84,comfy-18))),r=Math.ceil(n/cols),rowH=Math.ceil(40/.88+Math.max(12,Math.min(20,W/cols*.11))*2.3+12);
      best=fit(r,rowH,0);H=r*rowH;data[0].el.parentElement.style.overflowY='auto';data[0].el.parentElement.dataset.scroll='1';
    }
    let {counts,cellW,cellH,font,art}=best,index=0,top=pad;if(align==='end'){cellH=Math.min(cellH,art+font*2.3+40);top=pad+H-counts.length*cellH;}
    for(let row=0;row<counts.length;row++){
      const count=counts[row],rowLeft=left+(W-count*cellW)/2;
      for(let col=0;col<count;col++,index++){
        const item=data[index];if(!item)break;
        let size=art,rect;
        for(let tries=0;tries<14;tries++){
          Object.assign(item.el.style,{flexDirection:'column',gap:'6px',padding:cellW<comfy?'4px 0':'4px',width:'auto',maxWidth:(cellW-8)+'px'});
          item.el.classList.remove('is-inline');item.caption.style.minWidth='0';item.caption.style.flex='0 1 auto';item.caption.style.fontSize=font+'px';item.caption.style.paddingInline=cellW<comfy?'0':'.4em';
          item.visual.style.setProperty('--art-size',size+'px');
          rect=item.el.getBoundingClientRect();
          const wordFits=item.caption.scrollWidth<=item.caption.clientWidth+1;
          if(rect.height<=cellH-6&&rect.width<=cellW-6&&wordFits)break;
          if(!wordFits){if(font>12){font--;continue;}if(rect.height<=cellH-6)break;}
          size=Math.floor(size*.88);
        }
        const roomX=Math.max(0,(cellW-rect.width)/2-4),roomY=Math.max(0,(cellH-rect.height)/2-4);
        const x=rowLeft+col*cellW+(cellW-rect.width)/2+(rand()*2-1)*roomX*wobble;
        const y=top+row*cellH+(cellH-rect.height)/2+(rand()*2-1)*roomY*wobble;
        item.el.style.left=x+'px';item.el.style.top=y+'px';
        item.visual.style.rotate=((rand()*2-1)*5*Math.min(1,wobble*1.5)).toFixed(1)+'deg';
      }
    }
    for(const item of data)item.caption.style.fontSize=font+'px';
    return true;
  }
  function mount(container,{entries=[],group,menu,selectedIds=[],onSelect=()=>{},compact=true,seed=0,layout='huddle',artMax=88,wobble=.85,align='spread'}={}) {
    const layer=document.createElement('div');layer.className='option-huddle';layer.setAttribute('role','group');layer.setAttribute('aria-label','Available '+group);
    container.replaceChildren(layer);let destroyed=false,frame=0,lastSize='';
    // Every choice carries a heart. It saves a favorite without changing the cake; Flavors and the order builder share the list.
    const favorites=window.CakeFavorites,canFavorite=id=>!!favorites&&id!=='none';
    const paintFavorite=(el,heart,label,fav)=>{
      if(fav)el.dataset.fav='1';else delete el.dataset.fav;
      el.setAttribute('aria-label',fav?label+' (favorite)':label);
      heart.setAttribute('aria-pressed',String(fav));
    };
    const syncFavorites=()=>{for(const heart of layer.querySelectorAll('.option-heart')){const el=heart.previousElementSibling;paintFavorite(el,heart,heart.dataset.label,favorites.has(group,el.dataset.id));}};
    document.addEventListener('cake-favorites-change',syncFavorites);
    const render=()=>{
      if(destroyed)return;
      const w=container.clientWidth,h=container.clientHeight;if(!w||!h)return;
      lastSize=w+'x'+h;layer.replaceChildren();layer.classList.add('is-measuring');
      let state=(hash(group)+hash(seed)+1)>>>0;const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
      const data=entries.map(([id,label],i)=>{
        const el=document.createElement('button');el.type='button';el.className='huddle-option';el.dataset.id=id;el.style.boxSizing='border-box';el.style.minHeight='44px';el.style.minWidth='44px';
        const visual=window.CakeOptionVisuals.render(group,id,menu),caption=document.createElement('span');caption.className='huddle-label';caption.textContent=label;
        el.append(visual,caption);el.setAttribute('aria-label',label);el.setAttribute('aria-pressed',String(selectedIds.includes(id)));el.classList.toggle('is-selected',selectedIds.includes(id));
        el.addEventListener('click',()=>onSelect(id,selectedIds.includes(id),el));layer.append(el);
        let heart=null;
        if(canFavorite(id)){
          // Not a <button>: some browsers send every click in a button's box to the button, so its heart shape could not be the only target.
          heart=document.createElement('span');heart.tabIndex=0;heart.setAttribute('role','button');heart.className='option-heart';heart.dataset.label=label;heart.setAttribute('aria-label','Favorite '+label);
          heart.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 4.2 12.9a4.9 4.9 0 0 1 0-7 5 5 0 0 1 7 0l.8.8.8-.8a5 5 0 0 1 7 0 4.9 4.9 0 0 1 0 7z"/></svg>';
          heart.addEventListener('click',event=>{event.stopPropagation();favorites.toggle(group,id);});
          heart.addEventListener('keydown',event=>{if(event.key!=='Enter'&&event.key!==' ')return;event.preventDefault();event.stopPropagation();if(!event.repeat)favorites.toggle(group,id);});
          layer.append(heart);paintFavorite(el,heart,label,favorites.has(group,id));
        }
        return {id,label,i,el,visual,caption,heart,variants:[]};
      });
      const panel=container.getBoundingClientRect(),pad=6,gap=compact?6:9;
      const obstacles=[...container.parentElement.querySelectorAll('.flavor-arrow')].map(b=>{const r=b.getBoundingClientRect();return{x:r.left-panel.left-2,y:r.top-panel.top-2,w:r.width+4,h:r.height+4};}).filter(r=>r.x<w&&r.x+r.w>0&&r.y<h&&r.y+r.h>0);
      if(layout==='staggered'&&placeStaggered(data,w,h,obstacles,rand,artMax,wobble,align)){check(true);return;}
      const area=w*h/Math.max(1,data.length),baseArt=Math.max(24,Math.min(88,Math.sqrt(area)*.58));
      const apply=(item,v)=>{item.el.classList.toggle('is-inline',v.inline);item.el.style.flexDirection=v.inline?'row':'column';item.el.style.gap=v.inline?'4px':'3px';item.el.style.padding='3px';item.el.style.width=v.w+'px';item.caption.style.minWidth='0';item.caption.style.flex=v.inline?'1 1 0':'0 1 auto';item.visual.style.setProperty('--art-size',v.art+'px');};
      // Measure real text wrapping rather than estimating a character count. Several
      // footprints let long names sit beside their art while short names sit below it.
      for(const item of data){
        for(let level=0;level<4;level++){
          const art=Math.max(18,Math.round(baseArt*(1-level*.21)));
          for(const inline of [false,true]){
            for(const width of inline?[64,72,80,88,96,104,112,128,144]:[56,64,72,80,88,96,112,136]){
              if(!inline&&width<art+6)continue;
              const v={w:Math.min(w-pad*2,width),art,inline,level};apply(item,v);
              const rect=item.el.getBoundingClientRect(),label=item.caption.getBoundingClientRect();
              if(rect.height>h-pad*2||label.height>49||item.caption.scrollWidth>label.width+1)continue;
              v.h=Math.max(44,Math.ceil(rect.height));v.cost=level*20+(inline?7:0)+Math.abs(width-(inline?116:92))*.06;
              if(!item.variants.some(q=>q.w===v.w&&q.h===v.h&&q.art===v.art&&q.inline===v.inline))item.variants.push(v);
            }
          }
        }
      }
      let solution=null,bestPenalty=Infinity;
      const preferred=data.map(item=>({item,v:item.variants.filter(v=>v.level===0&&!v.inline).sort((a,b)=>a.w*a.h-b.w*b.h)[0]}));
      const preferredArea=preferred.reduce((sum,q)=>sum+(q.v?(q.v.w+gap)*(q.v.h+gap):w*h),0);
      if(preferredArea<w*h*.66){
        // Use physical pixel distances for Poisson anchors: stretching each axis
        // independently bunches items horizontally on tall phone screens.
        for(let pass=0;pass<24&&!solution;pass++){
          const placed=[],order=preferred.map(q=>({...q,key:rand()})).sort((a,b)=>b.v.w*b.v.h-a.v.w*a.v.h||a.key-b.key);
          for(const q of order){
            let best=null,bestScore=-Infinity;
            for(let k=0;k<160;k++){
              const bw=q.v.w+gap,bh=q.v.h+gap,x=pad+rand()*Math.max(0,w-pad*2-bw+gap),y=pad+rand()*Math.max(0,h-pad*2-bh+gap),r={x,y,w:bw,h:bh,item:q.item,v:q.v};
              if(obstacles.some(o=>intersects(r,o))||placed.some(o=>intersects(r,o)))continue;
              const cx=x+bw/2,cy=y+bh/2;
              const separation=placed.length?Math.min(...placed.map(o=>Math.hypot(cx-o.x-o.w/2,cy-o.y-o.h/2))):Math.sqrt(area);
              const edge=Math.hypot(cx-w/2,cy-h/2);
              const score=separation-edge*.06;
              if(score>bestScore){best=r;bestScore=score;}
            }
            if(!best)break;placed.push(best);
          }
          if(placed.length===data.length)solution=placed;
        }
      }
      const roomySolution=!!solution;
      // Each pass uses a different seeded ordering and measured footprint. Free-space
      // subtraction guarantees distinct hit targets; later relaxation breaks alignment.
      for(let attempt=0;attempt<300&&!roomySolution;attempt++){
        const level=Math.min(3,Math.floor(attempt/75));
        const chosen=data.map(item=>{
          const variants=item.variants.filter(v=>v.level<=level).sort((a,b)=>(a.w+gap)*(a.h+gap)-(b.w+gap)*(b.h+gap)+a.cost-b.cost);
          const v=variants[0];return {item,v,variants,key:rand()};
        });
        if(chosen.some(q=>!q.v))continue;
        chosen.sort((a,b)=>attempt%3===0?b.v.w*b.v.h-a.v.w*a.v.h:attempt%3===1?b.v.h-a.v.h||b.key-a.key:b.key-a.key);
        let free=[{x:pad,y:pad,w:w-pad*2+gap,h:h-pad*2+gap}];for(const r of obstacles)free=subtract(free,{x:r.x-gap/2,y:r.y-gap/2,w:r.w+gap,h:r.h+gap});
        const placed=[];let penalty=0;
        for(const q of chosen){
          const bw=q.v.w+gap,bh=q.v.h+gap;let best=null,score=Infinity;
          for(const v of q.variants)for(const r of free){
            const bw=v.w+gap,bh=v.h+gap;
            if(r.w<bw-.01||r.h<bh-.01)continue;
            const short=Math.min(r.w-bw,r.h-bh),long=Math.max(r.w-bw,r.h-bh);
            const cost=short+long*.035+v.w*v.h*.06+v.cost*.08+rand()*12;
            if(cost<score){score=cost;const right=rand()<.5,bottom=rand()<.5;best={x:right?r.x+r.w-bw:r.x,y:bottom?r.y+r.h-bh:r.y,w:bw,h:bh,item:q.item,v};}
          }
          if(!best)break;placed.push(best);penalty+=best.v.cost;free=subtract(free,best);
        }
        if(placed.length!==data.length)continue;
        if(penalty<bestPenalty){solution=placed;bestPenalty=penalty;}
        if(attempt>=12&&bestPenalty<40)break;
      }
      if(solution){
        // Approximate centroidal Voronoi relaxation evens the empty space around
        // each anchor. Samples are integration points, never placement grid cells.
        // Every move is constrained by the real hit rectangles and side arrows.
        const blocked=q=>obstacles.some(r=>intersects(q,r));
        const sampleCount=Math.min(1400,Math.max(320,data.length*90));
        const step=Math.sqrt(w*h/sampleCount),samples=[];
        for(let y=pad+step/2;y<h-pad;y+=step)for(let x=pad+step/2;x<w-pad;x+=step){
          if(!obstacles.some(r=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h))samples.push({x,y});
        }
        for(let pass=0;pass<20;pass++){
          const sums=solution.map(()=>({x:0,y:0,n:0}));
          for(const p of samples){let nearest=0,distance=Infinity;
            for(let i=0;i<solution.length;i++){const q=solution[i],dx=p.x-q.x-q.w/2,dy=p.y-q.y-q.h/2,d=dx*dx+dy*dy;if(d<distance){distance=d;nearest=i;}}
            if(sums[nearest]){sums[nearest].x+=p.x;sums[nearest].y+=p.y;sums[nearest].n++;}
          }
          const order=pass%2?[...solution.keys()].reverse():[...solution.keys()];
          for(const i of order){const q=solution[i],sum=sums[i];if(!sum.n)continue;
            const tx=Math.max(pad,Math.min(w-pad-q.w+gap,sum.x/sum.n-q.w/2)),ty=Math.max(pad,Math.min(h-pad-q.h+gap,sum.y/sum.n-q.h/2));
            for(let blend=.65;blend>.015;blend*=.5){
              const candidate={x:q.x+(tx-q.x)*blend,y:q.y+(ty-q.y)*blend,w:q.w,h:q.h};
              if(!blocked(candidate)&&!solution.some(other=>other!==q&&intersects(candidate,other))){q.x=candidate.x;q.y=candidate.y;break;}
            }
          }
        }
        for(const q of solution){apply(q.item,q.v);q.item.el.style.left=q.x+'px';q.item.el.style.top=q.y+'px';}
      }else{
        // A measured failure is visible to acceptance checks; never silently hide
        // choices or make their text smaller to conceal an undersized panel.
        for(const item of data){const v=item.variants.slice().sort((a,b)=>a.w*a.h-b.w*b.h)[0]||{w:44,h:44,art:18,inline:true};apply(item,v);item.el.style.left=pad+'px';item.el.style.top=pad+'px';}
      }
      check(!!solution);
      function check(placed){
        const rects=data.map(q=>q.el.getBoundingClientRect());let collisions=0;
        for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++)if(intersects({x:rects[i].left,y:rects[i].top,w:rects[i].width,h:rects[i].height},{x:rects[j].left,y:rects[j].top,w:rects[j].width,h:rects[j].height}))collisions++;
        layer.dataset.layoutCollisionCount=String(collisions);layer.classList.remove('is-measuring');layer.dataset.layoutImpossible=String(!placed||collisions>0||rects.some(r=>r.width<44||r.height<44||r.left<panel.left||r.right>panel.right+.1||r.top<panel.top||(r.bottom>panel.bottom+.1&&!layer.dataset.scroll)));
        // Hearts sit at the bottom left of the picture, just above the name, and turn with it: same transform, same pivot.
        for(const q of data){if(!q.heart)continue;
          const size=q.heart.offsetWidth,x=q.el.offsetLeft+q.visual.offsetLeft+q.visual.offsetWidth*.08,y=q.el.offsetTop+q.visual.offsetTop+q.visual.offsetHeight-size/2;
          const left=Math.max(0,Math.min(w-size,x-size/2)),top=Math.max(0,y-size/2);
          q.heart.style.left=left+'px';q.heart.style.top=top+'px';
          q.heart.style.transformOrigin=(q.el.offsetLeft+q.el.offsetWidth/2-left)+'px '+(q.el.offsetTop+q.el.offsetHeight/2-top)+'px';
        }
      }
    };
    const schedule=()=>{if(destroyed||container.clientWidth+'x'+container.clientHeight===lastSize)return;cancelAnimationFrame(frame);frame=requestAnimationFrame(render);};
    const resize=new ResizeObserver(schedule);resize.observe(container);render();
    const update=opts=>{if(opts.selectedIds)selectedIds=opts.selectedIds;if(opts.entries||opts.menu){if(opts.entries)entries=opts.entries;if(opts.menu)menu=opts.menu;render();return;}for(const node of layer.querySelectorAll('.huddle-option')){const selected=selectedIds.includes(node.dataset.id);node.setAttribute('aria-pressed',String(selected));node.classList.toggle('is-selected',selected);}};
    return {update,destroy(){destroyed=true;document.removeEventListener('cake-favorites-change',syncFavorites);cancelAnimationFrame(frame);resize.disconnect();layer.remove();}};
  }
  // Favorites last for this visit and are shared by Flavors and the order builder.
  const FAVORITES_KEY='cake-favorites-v1';
  window.CakeFavorites||={
    read(){try{return JSON.parse(sessionStorage.getItem(FAVORITES_KEY)||'{}')||{};}catch{return{};}},
    has(group,id){return(this.read()[group]||[]).includes(id);},
    toggle(group,id){const saved=this.read(),list=saved[group]||[],fav=!list.includes(id);saved[group]=fav?[...list,id]:list.filter(x=>x!==id);try{sessionStorage.setItem(FAVORITES_KEY,JSON.stringify(saved));}catch{}document.dispatchEvent(new CustomEvent('cake-favorites-change',{detail:{group,id,favorite:fav}}));return fav;}
  };
  window.CakeOptionHuddle={mount};
})();
