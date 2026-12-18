(() => {
  const assets = {}, assetPromises = {}, stats = {}; let generation = 0, activePromise = Promise.resolve(null), activeKey = null;
  const status = {requested:0,completed:0,commits:0,discarded:0,error:null,last:null,cacheEntries:0};
  // The home page shows a close-up of a knife-cut cake: toppings are cut in half like the sponge and are so
  // large that the top of the screen crops them. The order preview keeps its small, whole toppings.
  const isCloseUp = () => document.body.dataset.mode !== 'preview';
  const COLUMN_WIDTH = 540; // .home-screen's width
  const SLICE_VISIBLE = .3, SLICE_FALLBACK_RATIO = .77;
  const sliceHeight = strip => Math.max(60, strip / SLICE_VISIBLE);
  let homeToppings;
  let homeVariation = 0;
  function setHomeToppings([first = 'none', second = 'none']) {
    homeToppings = { topperA: first, topperB: second, topperAScale: 1, topperBScale: 1, topperPattern: 'cluster' };
    homeVariation++;
  }
  function rollHomeToppings() {
    const choices = Object.entries(window.CakeToppingVisuals)
      .filter(([, visual]) => !visual.homeHidden && (visual.sliceImage || visual.cutFace))
      .map(([id]) => id);
    const first = choices.splice(Math.floor(Math.random() * choices.length), 1)[0];
    const second = choices.length && Math.random() < .8 ? choices[Math.floor(Math.random() * choices.length)] : 'none';
    setHomeToppings([first, second]);
  }
  async function decode(name, url) {
    const img = new Image(); img.src = url; await img.decode();
    const width = isCloseUp() ? Math.min(1280, img.width) : 512;
    const height = Math.round(img.height / img.width * width);
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d', {willReadFrequently:true});
    ctx.drawImage(img, 0, 0, width, height);
    const d = ctx.getImageData(0,0,c.width,c.height); let x0=c.width,y0=c.height,x1=0,y1=0,opaque=0,transparent=0,partial=0,edgeDark=0,darkMaxAlpha=0;
    for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=(y*c.width+x)*4,a=d.data[i+3];if(a>32){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}if(a===0)transparent++;else if(a===255)opaque++;else {partial++;if(Math.max(d.data[i],d.data[i+1],d.data[i+2])<20){edgeDark++;darkMaxAlpha=Math.max(darkMaxAlpha,a);}}}
    stats[name]={width:img.width,height:img.height,transparentFraction:transparent/(c.width*c.height),partialPixels:partial,partialDarkPixels:edgeDark,darkMaxAlpha,corners:[0,c.width-1,(c.height-1)*c.width,c.width*c.height-1].map(i=>d.data[i*4+3]),bounds:{x0,y0,x1,y1}};
    assets[name]={canvas:c,data:d,bounds:{x0,y0,x1,y1}};
    if (atlasRows[name]) unpackAtlas(name, c, d, atlasRows[name]);
  }
  const assetPaths=Object.fromEntries(Object.entries(window.CakeToppingVisuals).map(([id,v])=>[id==='strawberry'?'berry':id,'assets/images/'+(isCloseUp()&&v.sliceImage||v.image)]));
  const atlasRows = { 'candyCoatedChocolate:atlas':2, 'almondPieces:atlas':3, 'walnutPieces:atlas':2, 'chocolateChips:atlas':2 };
  Object.assign(assetPaths, {
    'candyCoatedChocolate:atlas':'assets/images/toppers/candy-cut-variants-v1.webp',
    'almondPieces:atlas':'assets/images/toppers/almonds-cut-variants-v1.webp',
    'walnutPieces:atlas':'assets/images/toppers/nuts-cut-variants-v1.webp',
    'chocolateChips:atlas':'assets/images/toppers/chips-cut-variants-v1.webp'
  });
  const variantKeys = {};
  function unpackAtlas(name, canvas, image, rows) {
    const cellWidth = canvas.width / 4, cellHeight = canvas.height / rows;
    const parts = [];
    for (let index = 0; index < rows * 4; index++) {
      const left = index % 4 * cellWidth, top = Math.floor(index / 4) * cellHeight;
      const bounds = { x0:left + cellWidth, y0:top + cellHeight, x1:left, y1:top };
      for (let y = top; y < top + cellHeight; y++) for (let x = left; x < left + cellWidth; x++) {
        if (image.data[(y * canvas.width + x) * 4 + 3] < 64) continue;
        bounds.x0 = Math.min(bounds.x0, x); bounds.y0 = Math.min(bounds.y0, y);
        bounds.x1 = Math.max(bounds.x1, x); bounds.y1 = Math.max(bounds.y1, y);
      }
      if (bounds.x1 > bounds.x0 && bounds.y1 > bounds.y0) parts.push(bounds);
    }
    const tallest = Math.max(...parts.map(bounds => bounds.y1 - bounds.y0 + 1));
    variantKeys[name.slice(0, -6)] = parts.map((bounds, index) => {
      const key = `${name}:${index}`;
      assets[key] = { canvas, bounds, relativeHeight:(bounds.y1 - bounds.y0 + 1) / tallest };
      return key;
    });
  }
  const assetName = id => id === 'strawberry' ? 'berry' : id;
  function chooseAsset(id, index) {
    const keys = variantKeys[id];
    return keys?.[(homeVariation + index * (keys.length === 12 ? 5 : 3)) % keys.length] || assetName(id);
  }
  function ensureAssets(){
    const selection = resolvedDecorations();
    const ids = homeToppings ? [selection.topperA, selection.topperB] : ['strawberry', 'rosette', selection.topperA, selection.topperB];
    const names = ids.filter(id => hasSliceAsset(id) && !(homeToppings && id === 'rainbowSprinkles')).map(id =>
      homeToppings && atlasRows[`${id}:atlas`] ? `${id}:atlas` : assetName(id));
    return Promise.all([...new Set(names)].map(name=>{
      if(!assetPromises[name])assetPromises[name]=decode(name,assetPaths[name]).catch(error=>{delete assetPromises[name];throw error;});
      return assetPromises[name];
    })).then(()=>{status.cacheEntries=Object.keys(assets).length;});
  }
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const aspect = bounds => bounds ? (bounds.x1 - bounds.x0 + 1) / (bounds.y1 - bounds.y0 + 1) : 1.3;
  function clusterSlots(solo, hasSpread) {
    const rank = slot => window.CakeToppingVisuals[slot.id].clusterRank ?? Infinity;
    if (solo.length === 1 && hasSpread && rank(solo[0]) < Infinity) return Array(3).fill(solo[0]);
    if (solo.length !== 2 || solo.every(slot => rank(slot) === Infinity)) return solo;
    const [outer, center] = solo.toSorted((a, b) => rank(a) - rank(b));
    return rank(center) === Infinity ? [outer, center, outer] : [outer, center, center, center, outer];
  }
  function homeLayout(slots, visibleWidth, centerShift) {
    const strip = parseFloat(getComputedStyle(document.querySelector('.frosting-band-one')).top) || 90;
    const referenceHeight = strip * 2.35;
    const solo = slots.filter(slot => !window.CakeToppingVisuals[slot.id].sliceSpread);
    for (const slot of slots) {
      const visual = window.CakeToppingVisuals[slot.id];
      slot.spread = Boolean(visual.sliceSpread);
      slot.height = referenceHeight * (visual.sliceScale ?? 1);
      slot.width = slot.spread ? visibleWidth : slot.height * aspect(assets[assetName(slot.id)]?.bounds);
      slot.center = centerShift;
      slot.factor = 1;
    }
    const cluster = clusterSlots(solo, slots.some(slot => slot.spread)).map((slot, index) => {
      const assetKey = chooseAsset(slot.id, index);
      const asset = assets[assetKey];
      const size = window.CakeToppingVisuals[slot.id].clusterRank ? [1, .86, 1.02, .91, .94][index % 5] : 1;
      const height = slot.height * size * (asset?.relativeHeight ?? 1);
      return { slot, assetKey, width: height * aspect(asset?.bounds) };
    });
    const gap = 5, gaps = gap * Math.max(0, cluster.length - 1);
    const naturalWidth = cluster.reduce((sum, piece) => sum + piece.width, 0);
    const fit = naturalWidth ? Math.min(1, (Math.min(COLUMN_WIDTH, visibleWidth) - gaps) / naturalWidth) : 1;
    const total = naturalWidth * fit + gaps;
    let cursor = centerShift - total / 2;
    for (const piece of cluster) {
      piece.width *= fit;
      piece.center = cursor + piece.width / 2;
      cursor += piece.width + gap;
    }
    return { slots, cluster, total: slots.some(slot => slot.spread) ? visibleWidth : total, fit, pattern:'cluster', visibleWidth, centerShift };
  }
  function hasSliceAsset(id) {
    return Boolean(window.CakeToppingVisuals[id] && (homeToppings || !window.CAKE_MATERIAL_CATALOG?.byId[id]));
  }
  function resolvedDecorations() {
    if (homeToppings) return homeToppings;
    const d = storedState.decorations || {};
    const result = window.CakeDecorationSettings?.resolve ? CakeDecorationSettings.resolve(d) : d.topper === 'strawberryRosette' || !d.topper ? { topperA: 'strawberry', topperB: 'rosette', topperAScale: d.topperScale || 1, topperBScale: d.topperScale || 1, topperPattern: 'cluster' }
      : { topperA: d.topper, topperB: 'none', topperAScale: d.topperScale || 1, topperBScale: 1, topperPattern: 'cluster' };
    const supported = id => id==='none' || !!window.CakeToppingVisuals[id] || !!window.CAKE_MATERIAL_CATALOG?.byId[id];
    const legacyUnknown = !('topperA' in d) && !supported(d.topper);
    return { ...result, topperA: legacyUnknown ? 'strawberry' : supported(result.topperA) ? result.topperA : 'strawberry', topperB: legacyUnknown ? 'rosette' : supported(result.topperB) ? result.topperB : 'none' };
  }
  function layout() {
    const d = resolvedDecorations(), slots = [{ slot: 'A', id: d.topperA, scale: d.topperAScale }, { slot: 'B', id: d.topperB, scale: d.topperBScale }]
      .filter(item => item.id && item.id !== 'none');
    if (homeToppings) slots.forEach(slot => { slot.knifeCut = true; });
    const editor=document.querySelector('#desktop-editor'),editorBox=editor?.getBoundingClientRect();
    const editorVisible=editorBox && editorBox.width>40 && editorBox.left>innerWidth*.4 && editorBox.left<innerWidth-20 && getComputedStyle(editor).visibility!=='hidden' && getComputedStyle(editor).display!=='none';
    const visibleWidth=editorVisible?editorBox.left:innerWidth,centerShift=(visibleWidth-innerWidth)/2;
    if (homeToppings) return homeLayout(slots, visibleWidth, centerShift);
    const gap = d.topperPattern === 'line' ? 28 : isCloseUp() ? 2 : 8;
    const nominal = slots.map(item => {
      const material = item.knifeCut ? null : window.CAKE_MATERIAL_CATALOG?.byId[item.id];
      const width = material ? window.CAKE_MATERIAL_CATALOG.topperNominalWidth(material,d.candyColors?.length||3)
        : item.id==='fondantRibbon'?180:108;
      if (!material && isCloseUp()) {
        const asset = assets[item.id==='strawberry'?'berry':item.id], b = asset?.bounds;
        const strip = parseFloat(getComputedStyle(document.querySelector('.frosting-band-one')).top) || 90;
        return sliceHeight(strip) / (b ? (b.y1-b.y0+1)/(b.x1-b.x0+1) : SLICE_FALLBACK_RATIO);
      }
      return width;
    });
    if (d.topperPattern === 'line' && slots.length) {
      const total = visibleWidth - 32, slotWidth = (total - (slots.length - 1) * gap) / slots.length;
      let cursor = -total / 2 + centerShift;
      slots.forEach((item,index) => {
        item.width = slotWidth; item.factor = Math.min(item.scale,slotWidth/nominal[index]);
        item.center = cursor + slotWidth / 2; cursor += slotWidth + gap;
      });
      return { slots,total,fit:Math.min(...slots.map(item=>item.factor/item.scale)),pattern:d.topperPattern,visibleWidth,centerShift };
    }
    const scaledNominal = nominal.map((width,index)=>width*slots[index].scale);
    const nominalTotal = scaledNominal.reduce((sum, width) => sum + width, 0) + Math.max(0, slots.length - 1) * gap;
    // Close-up toppings span the home column (one phone screen), running just past the edges of a real phone.
    const plainTotal = nominal.reduce((sum, width) => sum + width, 0) + Math.max(0, slots.length - 1) * gap;
    const fit = isCloseUp()
      ? Math.min(Math.min(COLUMN_WIDTH, visibleWidth * 1.15) / Math.max(1, plainTotal), visibleWidth * 1.45 / Math.max(1, nominalTotal))
      : Math.min(1, (visibleWidth - 32) / Math.max(1, nominalTotal));
    const total = nominalTotal * fit; let cursor = -total / 2 + centerShift;
    slots.forEach((item, index) => { item.width = scaledNominal[index] * fit; item.center = cursor + item.width / 2; item.factor = item.scale * fit; cursor += item.width + gap * fit; });
    return { slots, total, fit, pattern: d.topperPattern, visibleWidth, centerShift };
  }
  function topperScale() {
    const raw=resolvedDecorations().topperAScale,value=Number(raw);
    return raw===null||raw===undefined||raw===''||!Number.isFinite(value)?1:clamp(value,.5,2);
  }
  function rgb(css){const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d');x.fillStyle=css;x.fillRect(0,0,1,1);return [...x.getImageData(0,0,1,1).data.slice(0,3)];}
  function renderCustomSlots(token, seated) {
    const band=document.querySelector('.frosting-band-one'), source=band.querySelector('.icing-contact-canvas'), geometry=CakeContactRenderer.edgeGeometry(band), arrangement=layout();
    band.querySelector('.garnish-seat-canvas')?.remove();
    source?.style.removeProperty('visibility'); source?.removeAttribute('data-garnish-hidden');
    const topAvailable=Math.max(24,parseFloat(getComputedStyle(band).top)-3), maxHeight=Math.min(94,topAvailable), pad=28;
    const canvas=document.createElement('canvas');canvas.className='cake-garnish-canvas';canvas.dataset.garnishGeneration=String(token);
    canvas.width=geometry.width;canvas.height=Math.ceil(maxHeight+pad);
    canvas.style.cssText=`left:0;top:-${maxHeight}px;width:${geometry.width}px;height:${canvas.height}px`;
    const ctx=canvas.getContext('2d',{willReadFrequently:true}),seatField=new Float32Array(geometry.width),reports=[];
    const icing=rgb(getComputedStyle(document.documentElement).getPropertyValue('--icing'));
    for(const slot of arrangement.slots){
      const profile=window.CakeToppingVisuals[slot.id];
      if(!profile||window.CAKE_MATERIAL_CATALOG?.byId[slot.id])continue;
      const asset=assets[slot.id==='strawberry'?'berry':slot.id];if(!asset)continue;const bounds=asset.bounds;
      const ratio=(bounds.y1-bounds.y0+1)/(bounds.x1-bounds.x0+1)*profile.heightScale;
      const width=Math.max(1,Math.round(Math.min(slot.width*.9,profile.width*slot.factor*1.5,maxHeight/ratio))),height=Math.max(1,Math.round(width*ratio));
      const left=Math.round(geometry.width/2+slot.center-width/2),edge=geometry.topAt(left+width/2);
      const depth=!seated?0:profile.cutFace?Math.max(2,Math.round(height*.08)):
        (slot.id==='fondantDisc'||slot.id==='fondantRibbon')?Math.max(1,Math.round(height*.035)):0;
      const top=Math.round(maxHeight-height+edge+depth),piece=document.createElement('canvas');piece.width=width;piece.height=height;
      const pc=piece.getContext('2d',{willReadFrequently:true});pc.drawImage(asset.canvas,bounds.x0,bounds.y0,bounds.x1-bounds.x0+1,bounds.y1-bounds.y0+1,0,0,width,height);
      const data=pc.getImageData(0,0,width,height),pixels=data.data;
      if(['rosette','pipedDollop','pipedRuffle'].includes(slot.id))for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const i=(y*width+x)*4;if(pixels[i+3]<8)continue;
        const lum=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2],v=clamp((lum-210)/255,-.38,.18);
        for(let k=0;k<3;k++)pixels[i+k]=clamp(icing[k]*(1+v*1.3)+(255-icing[k])*Math.max(0,v)*.52,0,255);
      } else {
        const bottom=new Int16Array(width).fill(-1);
        for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(pixels[(y*width+x)*4+3]>24)bottom[x]=y;
        for(let x=0;x<width;x++){
          const gx=left+x;if(gx<0||gx>=seatField.length||bottom[x]<0)continue;
          const fruitBottom=top-maxHeight+bottom[x];
          seatField[gx]=Math.max(seatField[gx],clamp(fruitBottom-geometry.topAt(gx)-1,0,depth+1));
        }
        for(let y=0;y<height;y++)for(let x=0;x<width;x++){
          const gx=left+x,front=geometry.topAt(gx)+(seatField[gx]||0),localY=top-maxHeight+y;
          if(localY>front+.5)pixels[(y*width+x)*4+3]=0;
        }
      }
      pc.putImageData(data,0,0);ctx.drawImage(piece,left,top);
      reports.push({name:slot.id,slot:slot.slot,depth,width,height,center:geometry.toViewport(left+width/2,edge)});
    }
    const seatedSource=seated?CakeContactRenderer.createSeatedSurface(band,seatField,'garnish-seat-canvas'):null;
    if(token!==generation){status.discarded++;return null;}
    document.querySelector('.top-garnish').hidden=true;
    band.querySelector('.cake-garnish-canvas')?.remove();band.querySelector('.garnish-charcoal')?.remove();
    if(seatedSource&&source){source.style.visibility='hidden';source.dataset.garnishHidden='true';band.append(seatedSource);}
    const backdrop=document.createElement('div'),backHeight=innerHeight*2,edgeGeometry=CakeContactRenderer.edgeGeometry(band),points=[];
    for(let x=0;x<geometry.width;x+=8)points.push(`${x}px ${backHeight+edgeGeometry.topAt(x)}px`);
    backdrop.className='garnish-charcoal';backdrop.dataset.garnishGeneration=String(token);
    backdrop.style.cssText=`top:${-backHeight}px;height:${backHeight+28}px;clip-path:polygon(0 0,100% 0,100% ${backHeight}px,${points.reverse().join(',')})`;
    band.prepend(backdrop);band.append(canvas);
    return {seated:!!seatedSource,layout:arrangement,reports,icing,scrollWidth:document.documentElement.scrollWidth};
  }
  // The painted icing is lighter than its base color near the top, so match what is really on screen.
  function creamAt(band,geometry,x) {
    const icing=band.querySelector('.icing-contact-canvas');if(!icing)return null;
    const size=24,at=clamp(Math.round(x),size,icing.width-size),y=Math.round(geometry.pad+geometry.topAt(at)+10);
    try{
      const d=icing.getContext('2d').getImageData(at-size,y,size*2,size).data,sum=[0,0,0];let n=0;
      for(let i=0;i<d.length;i+=4)if(d[i+3]>250){n++;for(let k=0;k<3;k++)sum[k]+=d[i+k];}
      return n?sum.map(v=>v/n):null;
    }catch{return null;}
  }
  function seatSlice(pixels, width, height, scene, slice) {
    const { ctx, geometry, seatField, dpr, strip } = scene;
    const { left, top, depth } = slice;
    const y0 = Math.round(top * dpr);
    const x0 = Math.round(left * dpr);
    for (let x = 0; x < width; x++) {
      let base = height - 1;
      while (base >= 0 && pixels[(base * width + x) * 4 + 3] < 48) base--;
      if (base < 0) continue;
      const column = Math.floor((x0 + x) / dpr);
      if (column < 0 || column >= seatField.length) continue;
      const edge = geometry.topAt(column);
      const overlap = (y0 + base + .5) / dpr - strip - edge;
      if (overlap <= -.65) continue;
      const indentation = clamp(overlap - .65, 0, depth * .53);
      seatField[column] = Math.max(seatField[column], indentation);
      const front = (strip + edge + indentation) * dpr - y0;
      for (let y = Math.max(0, Math.floor(front)); y < height; y++) {
        pixels[(y * width + x) * 4 + 3] *= clamp(front - y + .7, 0, 1);
      }
      const shade = clamp(.06 + indentation * .019, .06, .23);
      ctx.fillStyle = `rgb(41 21 16 / ${shade})`;
      ctx.fillRect(x0 + x, y0 + front + .6 * dpr, 1, (1 + indentation * .24) * dpr);
    }
  }

  function slicePlacements(arrangement) {
    const { slots, cluster, visibleWidth, centerShift } = arrangement;
    const spreads = slots.filter(slot => slot.spread && slot.id !== 'rainbowSprinkles');
    const solid = cluster || slots.map(slot => ({ slot, assetKey:assetName(slot.id), width:slot.width, center:slot.center }));
    const placements = [];
    if (spreads.length) {
      let cursor = centerShift - visibleWidth / 2 - 5;
      for (let index = 0; cursor < centerShift + visibleWidth / 2; index++) {
        const slot = spreads[index % spreads.length];
        const step = Math.floor(index / spreads.length);
        const assetKey = chooseAsset(slot.id, step);
        const asset = assets[assetKey];
        const bounds = asset.bounds;
        const variation = [.86, 1.07, .75, 1.12, .94][step % 5];
        const height = slot.height * variation * (asset.relativeHeight ?? 1);
        const width = height * aspect(bounds);
        const center = cursor + width / 2;
        if (!solid.some(piece => Math.abs(center - piece.center) < piece.width * .38)) {
          placements.push({ slot, asset, assetKey, bounds, width, center, mirror:step % 3 === 1 });
        }
        cursor += width + [3, 10, 2, 8, 5][index % 5];
      }
    }
    for (const [index, { slot, assetKey, width, center }] of solid.entries()) {
      if (!hasSliceAsset(slot.id)) continue;
      const asset = assets[assetKey];
      if (asset) placements.push({ slot, asset, assetKey, bounds:asset.bounds, width, center, mirror:index % 2 === 1 });
    }
    return placements;
  }

  const sprinkleColors = ['#e84a38', '#f2bb28', '#38a66b', '#3197d0', '#e864a1', '#fff0d9', '#ed7530'];
  function drawJimmie(ctx, x, y, length, thickness, angle, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.lineCap = 'round';
    const stroke = (height, weight, shade) => {
      ctx.lineWidth = weight;
      ctx.strokeStyle = shade;
      ctx.beginPath();
      ctx.moveTo(-length / 2, height);
      ctx.lineTo(length / 2, height);
      ctx.stroke();
    };
    stroke(.55, thickness + .45, 'rgb(42 20 19 / .28)');
    stroke(0, thickness, color);
    stroke(-thickness * .22, thickness * .26, 'rgb(255 255 255 / .36)');
    ctx.restore();
  }
  function renderSprinkles(scene, arrangement, placements, slot) {
    const { ctx, dpr, strip, geometry } = scene;
    const { centerShift, visibleWidth } = arrangement;
    const pieces = [];
    const length = clamp((strip - 6) * .1, 5, 12);
    const left = centerShift - visibleWidth / 2;
    ctx.save();
    ctx.scale(dpr, dpr);
    for (let i = 0, start = left + 1; start < left + visibleWidth; i++, start += length * [.74, 1.24, .91, 1.7, .82][i % 5]) {
      const center = start + (i % 4) * .65;
      if (placements.some(piece => Math.abs(center - piece.center) < piece.width * (piece.slot.spread ? .24 : .44))) continue;
      const x = geometry.width / 2 + center;
      const edge = strip + geometry.topAt(x);
      const front = i % 11 === 4;
      const y = edge + (front ? 4 + i % 8 : -.65 - (i % 3) * .38);
      const span = length * [.82, 1.13, .94, .7][i % 4];
      drawJimmie(ctx, x, y, span, clamp(length * .25, 1.4, 3.2), front ? .85 - (i % 5) * .3 : (i % 9 - 4) * .135, sprinkleColors[(i * 5 + Math.floor(i / 7)) % 7]);
      pieces.push({ center, width:span, height:length * .25, front });
    }
    ctx.restore();
    return { name:slot.id, slot:slot.slot, width:visibleWidth, height:length, depth:0, pieces };
  }

  // Icing cut faces blend into the layer below. Solid toppings interrupt its edge
  // and the frosting in front hides the part that's pressed into it.
  function renderSlices(token) {
    const band=document.querySelector('.frosting-band-one');
    band.querySelector('.garnish-seat-canvas')?.remove();
    const source=band.querySelector('.icing-contact-canvas');
    source?.style.removeProperty('visibility');source?.removeAttribute('data-garnish-hidden');
    const geometry=CakeContactRenderer.edgeGeometry(band),arrangement=layout(),strip=Math.ceil(geometry.box.top>0?parseFloat(getComputedStyle(band).top):0)+6;
    const below=64,dpr=Math.min(2,devicePixelRatio||1),icing=rgb(getComputedStyle(document.documentElement).getPropertyValue('--icing')),reports=new Map();
    const seatField = new Float32Array(geometry.width);
    const canvas=document.createElement('canvas');canvas.className='cake-garnish-canvas';canvas.dataset.garnishGeneration=String(token);
    canvas.width=Math.round(geometry.width*dpr);canvas.height=Math.round((strip+below)*dpr);
    canvas.style.cssText=`left:0;top:-${strip}px;width:${geometry.width}px;height:${strip+below}px`;
    const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
    const scene = { ctx, geometry, seatField, dpr, strip };
    const placements = slicePlacements(arrangement);
    const sprinkles = homeToppings && arrangement.slots.find(slot=>slot.id==='rainbowSprinkles');
    if (sprinkles) reports.set(sprinkles.id, renderSprinkles(scene, arrangement, placements, sprinkles));
    for (const { slot, asset, assetKey, bounds: b, width, center, mirror } of placements) {
      const profile=window.CakeToppingVisuals[slot.id];
      const bw=b.x1-b.x0+1,bh=b.y1-b.y0+1,height=width*bh/bw,left=geometry.width/2+center-width/2;
      const edge = geometry.topAt(left + width / 2);
      const depth = profile.icing ? Math.min(16, height * .07) : Math.min(height * .18, Math.max(1, (strip - 6) * profile.sliceSeat));
      const bottom = strip + edge + depth, top = bottom - height;
      const firstRow=Math.max(0,Math.floor(-top)),rows=Math.ceil(height)-firstRow;if(rows<=0)continue;
      const piece=document.createElement('canvas');piece.width=Math.max(1,Math.round(width*dpr));piece.height=Math.max(1,Math.round(rows*dpr));
      const pc=piece.getContext('2d',{willReadFrequently:true});pc.imageSmoothingQuality='high';
      if (mirror) { pc.translate(piece.width, 0); pc.scale(-1, 1); }
      pc.drawImage(asset.canvas,b.x0,b.y0+firstRow/height*bh,bw,rows/height*bh,0,0,piece.width,piece.height);
      const image=pc.getImageData(0,0,piece.width,piece.height),px=image.data,w=piece.width,h=piece.height;
      if(profile.icing){
        const fade=Math.max(4,depth*dpr),cream=creamAt(band,geometry,left+width/2)||icing,lum=[];
        for(let i=0;i<px.length;i+=4*97)if(px[i+3]>250)lum.push(.2126*px[i]+.7152*px[i+1]+.0722*px[i+2]);
        const face=lum.sort((a,b)=>a-b)[lum.length>>1]||232,dark=.2126*cream[0]+.7152*cream[1]+.0722*cream[2]<110,warmth=dark?[3,3.2,3.2]:[.75,1,1.45]; // cream shadows go golden, not gray; chocolate needs stronger shading to show
        for(let y=0;y<h;y++){
          const melt=clamp((h-1-y)/fade,0,1),soft=melt*melt*(3-2*melt);
          for(let x=0;x<w;x++){
            const i=(y*w+x)*4;if(!px[i+3])continue;
            const v=clamp((.2126*px[i]+.7152*px[i+1]+.0722*px[i+2]-face)/255,-.4,.1);
            for(let k=0;k<3;k++)px[i+k]=clamp(cream[k]*(1+v*warmth[k]),0,255);
            px[i+3]*=soft;
          }
        }
      } else seatSlice(px, w, h, scene, { left, top: top + firstRow, depth });
      pc.putImageData(image,0,0);ctx.drawImage(piece,Math.round(left*dpr),Math.round((top+firstRow)*dpr));
      if (!reports.has(slot.id)) reports.set(slot.id, { name:slot.id, slot:slot.slot, depth, width:slot.width, height, visible:Math.min(1,(strip+edge)/height), center:geometry.toViewport(geometry.width/2+slot.center,edge), pieces:[] });
      reports.get(slot.id).pieces.push({ center, width, height, assetKey });
    }
    if(token!==generation){status.discarded++;return null;}
    document.querySelector('.top-garnish').hidden=true;
    band.querySelector('.cake-garnish-canvas')?.remove();band.querySelector('.garnish-charcoal')?.remove();
    const seatedSource = CakeContactRenderer.createSeatedSurface(band, seatField, 'garnish-seat-canvas');
    if (seatedSource && source) {
      source.style.visibility = 'hidden';
      source.dataset.garnishHidden = 'true';
      band.append(seatedSource);
    }
    const seatedGeometry = seatedSource ? CakeContactRenderer.edgeGeometry(band) : geometry;
    const backdrop=document.createElement('div'),backHeight=innerHeight*2,points=[];
    for(let x=0;x<geometry.width;x+=8)points.push(`${x}px ${backHeight+seatedGeometry.topAt(x)}px`);
    backdrop.className='garnish-charcoal';backdrop.dataset.garnishGeneration=String(token);
    backdrop.style.cssText=`top:${-backHeight}px;height:${backHeight+28}px;clip-path:polygon(0 0,100% 0,100% ${backHeight}px,${points.reverse().join(',')})`;
    band.prepend(backdrop);band.append(canvas);
    return {seated:true,closeUp:true,layout:arrangement,reports:arrangement.slots.map(slot=>reports.get(slot.id)).filter(Boolean),icing,scrollWidth:document.documentElement.scrollWidth};
  }
  async function render({seated=true}={}){
    const token=++generation;await ensureAssets();await CakeContactRenderer.whenIdle();if(token!==generation){status.discarded++;return null;}
    if (isCloseUp()) return renderSlices(token);
    const selection=resolvedDecorations();
    if (document.body.dataset.mode === 'preview' || selection.topperA !== 'strawberry' || selection.topperB !== 'rosette' || selection.topperPattern !== 'cluster' || selection.topperAScale !== selection.topperBScale)
      return renderCustomSlots(token,seated);
    const band=document.querySelector('.frosting-band-one');
    band.querySelector('.garnish-seat-canvas')?.remove();
    band.querySelector('.icing-contact-canvas[data-garnish-hidden]')?.style.removeProperty('visibility');
    band.querySelector('.icing-contact-canvas[data-garnish-hidden]')?.removeAttribute('data-garnish-hidden');
    const source=band.querySelector('.icing-contact-canvas'),berry=assets.berry,rosette=assets.rosette;
    const baseHeight=Math.min(80,innerHeight*(document.body.dataset.mode==='preview'?.25:.105)),bandTop=parseFloat(getComputedStyle(band).top);
    const requestedScale=topperScale(),effectiveScale=Math.min(requestedScale,Math.max(.5,(bandTop-2)/baseHeight));
    const height=Math.round(baseHeight*effectiveScale),berryW=Math.round(height*(berry.bounds.x1-berry.bounds.x0+1)/(berry.bounds.y1-berry.bounds.y0+1)),rosetteW=Math.round(height*(rosette.bounds.x1-rosette.bounds.x0+1)/(rosette.bounds.y1-rosette.bounds.y0+1)),gap=Math.round(8*effectiveScale),width=berryW+rosetteW+gap;
    const geometry=CakeContactRenderer.edgeGeometry(band),centerShift=layout().centerShift,groupX=Math.round(band.offsetWidth/2+centerShift-width/2),berryX=groupX,rosetteX=groupX+berryW+gap;
    const berryEdge=geometry.topAt(berryX+berryW/2),rosetteEdge=geometry.topAt(rosetteX+rosetteW/2),berrySeat=Math.max(3,Math.round(height*.14));
    // The rosette bottom meets the native edge. Only the berry descends into a
    // shallow pocket, so the two cutouts need independent vertical origins.
    const originEdge=Math.min(rosetteEdge,berryEdge+berrySeat),berryY=berryEdge+berrySeat-originEdge,rosetteY=rosetteEdge-originEdge,groupTop=originEdge-height;
    const c=document.createElement('canvas');c.className='cake-garnish-canvas';c.dataset.garnishGeneration=String(token);c.width=width;c.height=Math.ceil(height+Math.max(berryY,rosetteY)+2);c.style.cssText=`left:calc(50% + ${centerShift}px);top:${groupTop}px;transform:translateX(-50%);width:${width}px;height:${c.height}px`;
    const ctx=c.getContext('2d',{willReadFrequently:true}),icing=rgb(getComputedStyle(document.documentElement).getPropertyValue('--icing')),reports=[],seatField=new Float32Array(band.offsetWidth);
    const showBerrySeat=selection.topperA==='strawberry'&&selection.topperB==='rosette';
    function cutout(asset,w){const temp=document.createElement('canvas');temp.width=w;temp.height=height;const t=temp.getContext('2d',{willReadFrequently:true}),b=asset.bounds;t.drawImage(asset.canvas,b.x0,b.y0,b.x1-b.x0+1,b.y1-b.y0+1,0,0,w,height);return{temp,t,data:t.getImageData(0,0,w,height)};}
    const berryCut=cutout(berry,berryW),berryPixels=berryCut.data.data,bottomByColumn=new Int16Array(berryW).fill(-1);
    let berryOriginalAlpha=0,berryConcealedAlpha=0;
    for(let y=0;y<height;y++)for(let x=0;x<berryW;x++){const alpha=berryPixels[(y*berryW+x)*4+3];berryOriginalAlpha+=alpha/255;if(alpha>24)bottomByColumn[x]=y;}
    const rawSeat=new Float32Array(berryW);
    if(showBerrySeat)for(let x=0;x<berryW;x++){
      const last=bottomByColumn[x],gx=berryX+x;if(last<0||gx<0||gx>=seatField.length)continue;
      // The alpha silhouette supplies each column's lower outline. Side
      // columns naturally return to the unchanged icing as the fruit rounds.
      const fruitBottom=groupTop+berryY+last;
      rawSeat[x]=clamp(fruitBottom-geometry.topAt(gx)-1.5,0,berrySeat+1);
    }
    if(showBerrySeat)for(let x=0;x<berryW;x++){
      const gx=berryX+x;if(gx<0||gx>=seatField.length)continue;
      let sum=0,weight=0;for(let dx=-2;dx<=2;dx++){const xx=x+dx;if(xx<0||xx>=berryW)continue;const w=3-Math.abs(dx);sum+=rawSeat[xx]*w;weight+=w;}
      seatField[gx]=sum/weight;
    }
    for(let y=0;y<height;y++)for(let x=0;x<berryW;x++){
      const i=(y*berryW+x)*4,alpha=berryPixels[i+3];if(!alpha||!showBerrySeat||!seated)continue;
      const gx=berryX+x,localY=groupTop+berryY+y,frontEdge=geometry.topAt(gx)+(seatField[gx]||0);
      if(localY>frontEdge+.5){berryConcealedAlpha+=alpha/255;berryPixels[i+3]=0;}
    }
    berryCut.t.putImageData(berryCut.data,0,0);ctx.drawImage(berryCut.temp,0,berryY);
    reports.push({name:'berry',depth:berrySeat,originalAlpha:berryOriginalAlpha,concealedAlpha:berryConcealedAlpha,concealedFraction:berryConcealedAlpha/berryOriginalAlpha,retainedAlphaFraction:1-berryConcealedAlpha/berryOriginalAlpha,seatDepth:{left:seatField[berryX+Math.round(berryW*.08)],center:seatField[berryX+Math.round(berryW*.5)],right:seatField[berryX+Math.round(berryW*.92)],max:Math.max(...seatField.slice(berryX,berryX+berryW))},placementY:berryY});
    const rosetteCut=cutout(rosette,rosetteW),rosettePixels=rosetteCut.data.data;let shadeMin=255,shadeMax=0,shadeSum=0,rosetteAlpha=0,shadeCount=0;
    for(let y=0;y<height;y++)for(let x=0;x<rosetteW;x++){
      const i=(y*rosetteW+x)*4,alpha=rosettePixels[i+3];if(!alpha)continue;rosetteAlpha+=alpha/255;
      const l=.2126*rosettePixels[i]+.7152*rosettePixels[i+1]+.0722*rosettePixels[i+2],v=clamp((l-210)/255,-.38,.18),shadow=1+v*1.3,highlight=Math.max(0,v)*.52,seam=y>=height-2?(.3*(y-height+3)/2):0;
      for(let k=0;k<3;k++)rosettePixels[i+k]=clamp((icing[k]*shadow+(255-icing[k])*highlight)*(1-seam)+icing[k]*seam,0,255);
      const lum=.2126*rosettePixels[i]+.7152*rosettePixels[i+1]+.0722*rosettePixels[i+2];shadeMin=Math.min(shadeMin,lum);shadeMax=Math.max(shadeMax,lum);shadeSum+=lum;shadeCount++;
    }
    rosetteCut.t.putImageData(rosetteCut.data,0,0);ctx.drawImage(rosetteCut.temp,berryW+gap,rosetteY);
    reports.push({name:'rosette',depth:0,originalAlpha:rosetteAlpha,concealedAlpha:0,concealedFraction:0,retainedAlphaFraction:1,placementY:rosetteY,shade:{min:shadeMin,max:shadeMax,mean:shadeSum/shadeCount}});
    const seatedSource=showBerrySeat?CakeContactRenderer.createSeatedSurface(band,seatField,'garnish-seat-canvas'):null;
    if(seatedSource&&source){
      // A one-pixel irregular front seam from the actual icing surface hides
      // the berry's cutout edge without painting across the fruit interior.
      for(let gx=berryX;gx<berryX+berryW;gx++)if(seatField[gx]>.5)
        ctx.drawImage(seatedSource,gx,0,1,seatedSource.height,gx-groupX,-groupTop-geometry.pad-.6,1,seatedSource.height);
    }
    if(token!==generation){status.discarded++;return null;}document.querySelector('.top-garnish').hidden=true;band.querySelector('.cake-garnish-canvas')?.remove();band.querySelector('.garnish-charcoal')?.remove();
    if(seatedSource){source.style.visibility='hidden';source.dataset.garnishHidden='true';band.append(seatedSource);}
    const backdrop=document.createElement('div'),backHeight=innerHeight*2,edge=source?.getContext('2d').getImageData(0,0,source.width,57).data,points=[];
    const backdropGeometry=seatedSource?CakeContactRenderer.edgeGeometry(band):geometry;
    for(let x=0;x<band.offsetWidth;x+=8)points.push(`${x}px ${backHeight+backdropGeometry.topAt(x)}px`);
    backdrop.className='garnish-charcoal';backdrop.dataset.garnishGeneration=String(token);backdrop.style.cssText=`top:${-backHeight}px;height:${backHeight+28}px;clip-path:polygon(0 0,100% 0,100% ${backHeight}px,${points.reverse().join(',')})`;band.prepend(backdrop);band.append(c);
    const m=new DOMMatrix(getComputedStyle(band).transform),bw=band.offsetWidth,bh=band.offsetHeight,originY=parseFloat(getComputedStyle(band).top);const project=(x,y)=>{const dx=x-bw/2,dy=y-bh/2;return{x:innerWidth/2+m.a*dx+m.c*dy,y:originY+bh/2+m.b*dx+m.d*dy};};
    const left=bw/2+centerShift-width/2,metrics={seated,width,height,requestedScale,effectiveScale,icing,reports,placement:{berry:{x:berryX,width:berryW,y:berryY,seat:berrySeat},rosette:{x:rosetteX,width:rosetteW,y:rosetteY,seat:0},gap},frame:{topLeft:project(left,groupTop),topRight:project(left+width,groupTop),baseLeft:project(left,geometry.topAt(left)),baseRight:project(left+width,geometry.topAt(left+width))},scrollWidth:document.documentElement.scrollWidth};return metrics;
  }
  function request(){const root=getComputedStyle(document.documentElement),band=document.querySelector('.frosting-band-one'),key=JSON.stringify([innerWidth,innerHeight,layout(),root.getPropertyValue('--icing'),getComputedStyle(band).transform,band.querySelector('.icing-contact-canvas')?.dataset.contactGeneration]);if(key===activeKey)return activePromise;activeKey=key;const requestId=++status.requested;status.error=null;const started=performance.now();activePromise=render().then(metrics=>{if(requestId!==status.requested)return null;status.completed=requestId;if(metrics){status.last={...metrics,elapsedMs:performance.now()-started};status.commits++;document.documentElement.dataset.garnishStatus='ready';}return metrics;}).catch(error=>{if(requestId!==status.requested)return null;status.completed=requestId;status.error=error.message;activeKey=null;document.querySelector('.top-garnish').hidden=false;document.querySelector('.cake-garnish-canvas')?.remove();document.querySelector('.garnish-charcoal')?.remove();document.querySelector('.garnish-seat-canvas')?.remove();document.querySelector('.icing-contact-canvas[data-garnish-hidden]')?.style.removeProperty('visibility');document.querySelector('.icing-contact-canvas[data-garnish-hidden]')?.removeAttribute('data-garnish-hidden');document.documentElement.dataset.garnishStatus='fallback';return null;});return activePromise;}
  function cancel(){generation++;status.requested++;status.completed=status.requested;activeKey=null;}
  function dispose(){cancel();document.querySelector('.cake-garnish-canvas')?.remove();document.querySelector('.garnish-charcoal')?.remove();document.querySelector('.garnish-seat-canvas')?.remove();document.querySelector('.icing-contact-canvas[data-garnish-hidden]')?.style.removeProperty('visibility');document.querySelector('.icing-contact-canvas[data-garnish-hidden]')?.removeAttribute('data-garnish-hidden');document.querySelector('.top-garnish').hidden=false;}
  async function whenIdle(){let pending;do{pending=activePromise;await pending;}while(pending!==activePromise);return status.last;}
  window.CakeGarnishRenderer={request,whenIdle,status,cancel,dispose,stats,layout,rollHomeToppings,setHomeToppings};
  addEventListener('pagehide',dispose);
})();
