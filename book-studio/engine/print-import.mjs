import * as pdfjs from '../vendor/pdf.min.mjs';
import {PDFDocument} from '../vendor/pdf-lib.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc=new URL('../vendor/pdf.worker.min.mjs',import.meta.url).href;
const boxNames={media:'MediaBox',crop:'CropBox',bleed:'BleedBox',trim:'TrimBox',art:'ArtBox'};
const toRect=box=>({x:box.x,y:box.y,width:box.width,height:box.height});
const rectCorners=box=>[[box.x,box.y],[box.x+box.width,box.y],[box.x,box.y+box.height],[box.x+box.width,box.y+box.height]];
function containsRect(outer,inner){const epsilon=.01;return inner.x>=outer.x-epsilon&&inner.y>=outer.y-epsilon&&inner.x+inner.width<=outer.x+outer.width+epsilon&&inner.y+inner.height<=outer.y+outer.height+epsilon;}

export async function openPrintPdf(file){
  const bytes=new Uint8Array(await file.arrayBuffer());
  const pdfDocument=await PDFDocument.load(bytes,{ignoreEncryption:false});
  const pageInfo=pdfDocument.getPages().map((page,index)=>{
    const media=toRect(page.getMediaBox()),crop=toRect(page.getCropBox()),bleed=toRect(page.getBleedBox()),trim=toRect(page.getTrimBox()),art=toRect(page.getArtBox());
    const explicit={media:true,crop:Boolean(page.node.CropBox()),bleed:Boolean(page.node.BleedBox()),trim:Boolean(page.node.TrimBox()),art:Boolean(page.node.ArtBox())};
    if(!containsRect(crop,media))page.setCropBox(media.x,media.y,media.width,media.height);
    return {index,media,crop,bleed,trim,art,explicit,rotation:page.getRotation().angle||0};
  });
  const cropExpansionNeeded=pageInfo.some(info=>!containsRect(info.crop,info.media));
  const renderBytes=cropExpansionNeeded?await pdfDocument.save({useObjectStreams:false}):bytes;
  const loadingTask=pdfjs.getDocument({data:renderBytes});
  const pdf=await loadingTask.promise;
  return {
    pageInfo,
    async renderPage(index,{box='trim',insets={top:0,right:0,bottom:0,left:0},dpi=200,region=[0,1]}={}){
      const info=pageInfo[index];if(!info)throw new RangeError(`PDF page ${index+1} does not exist.`);
      const source=info[box]||info.trim;
      const inset={top:Number(insets.top)||0,right:Number(insets.right)||0,bottom:Number(insets.bottom)||0,left:Number(insets.left)||0};
      const trim={x:source.x+inset.left*72/25.4,y:source.y+inset.bottom*72/25.4,
        width:source.width-(inset.left+inset.right)*72/25.4,height:source.height-(inset.top+inset.bottom)*72/25.4};
      if(trim.width<=0||trim.height<=0)throw new RangeError('Trim insets leave no printable page area.');
      const page=await pdf.getPage(index+1),scale=Math.min(dpi/72,4096/Math.max(trim.width,trim.height)),viewport=page.getViewport({scale});
      const full=globalThis.document.createElement('canvas');full.width=Math.ceil(viewport.width);full.height=Math.ceil(viewport.height);
      const context=full.getContext('2d',{alpha:false});context.fillStyle='#fff';context.fillRect(0,0,full.width,full.height);
      await page.render({canvasContext:context,viewport,background:'rgb(255,255,255)'}).promise;
      const points=rectCorners(trim).map(point=>viewport.convertToViewportPoint(point[0],point[1]));
      const left=Math.max(0,Math.floor(Math.min(...points.map(p=>p[0])))),top=Math.max(0,Math.floor(Math.min(...points.map(p=>p[1]))));
      const right=Math.min(full.width,Math.ceil(Math.max(...points.map(p=>p[0])))),bottom=Math.min(full.height,Math.ceil(Math.max(...points.map(p=>p[1]))));
      const result=globalThis.document.createElement('canvas');result.width=Math.max(1,right-left);result.height=Math.max(1,bottom-top);
      result.getContext('2d',{alpha:false}).drawImage(full,left,top,result.width,result.height,0,0,result.width,result.height);
      full.width=full.height=1;page.cleanup();
      const [regionStart,regionEnd]=region,regionLeft=Math.max(0,Math.floor(result.width*regionStart)),regionRight=Math.min(result.width,Math.ceil(result.width*regionEnd));
      if(regionStart!==0||regionEnd!==1){const half=globalThis.document.createElement('canvas');half.width=Math.max(1,regionRight-regionLeft);half.height=result.height;half.getContext('2d',{alpha:false}).drawImage(result,regionLeft,0,half.width,half.height,0,0,half.width,half.height);result.width=half.width;result.height=half.height;result.getContext('2d',{alpha:false}).drawImage(half,0,0);half.width=half.height=1;}
      const widthMm=trim.width*(regionEnd-regionStart)*25.4/72,heightMm=trim.height*25.4/72,rotated=Math.abs(info.rotation)%180===90;
      return {canvas:result,widthMm:rotated?heightMm:widthMm,heightMm:rotated?widthMm:heightMm,explicit:info.explicit[box],boxName:boxNames[box]||boxNames.trim};
    },
    destroy(){return loadingTask.destroy();}
  };
}

export function choosePrintBox(info,requested='trim'){
  if(requested!=='auto')return requested;
  if(info.explicit.trim)return 'trim';
  if(info.explicit.crop)return 'crop';
  return 'media';
}
