#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULTS = { height: 512, width: 4352, excerpt: 18, preRoll: 1, postRoll: 1, frameRate: 30 };
const args = Object.fromEntries(process.argv.slice(2).map((arg, i, all) => arg.startsWith('--') ? [arg.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true] : null).filter(Boolean));
const midiPath = path.resolve(root, args.midi || 'midi/prepared/baby/baby-piano.mid');
const keymapPath = path.resolve(root, args.keymap || '_5-music/piano_keymap.json');
const outputPath = path.resolve(root, args.out || '_5-music/after-effects-prototype/baby-note-symbols.json');
const width = Number(args.width || DEFAULTS.width), height = Number(args.height || DEFAULTS.height);
const frameRate = Number(args.fps || DEFAULTS.frameRate), excerptLength = Number(args.duration || DEFAULTS.excerpt);
const preRoll = Number(args.preroll || DEFAULTS.preRoll), postRoll = Number(args.postroll || DEFAULTS.postRoll);
for (const [name, value] of Object.entries({width,height,frameRate,excerptLength,preRoll,postRoll})) if (!Number.isFinite(value) || value <= 0) throw new Error(`Invalid ${name}`);

function readVlq(buf, state) {
  let value = 0, byte;
  do { if (state.pos >= buf.length) throw new Error('Unexpected EOF in MIDI variable-length value'); byte = buf[state.pos++]; value = (value << 7) | (byte & 0x7f); } while (byte & 0x80);
  return value;
}
function parseMidi(buf) {
  if (buf.toString('ascii',0,4) !== 'MThd') throw new Error('Not a Standard MIDI File');
  const headerLength = buf.readUInt32BE(4), format = buf.readUInt16BE(8), trackCount = buf.readUInt16BE(10), division = buf.readUInt16BE(12);
  if (format > 1 || division & 0x8000 || !division) throw new Error('Only synchronous PPQ MIDI formats 0 and 1 are supported');
  const events = [], tempoValues = new Map(); let offset = 8 + headerLength;
  for (let trackIndex=0; trackIndex<trackCount; trackIndex++) {
    if (buf.toString('ascii',offset,offset+4) !== 'MTrk') throw new Error(`Missing MIDI track ${trackIndex}`);
    const length=buf.readUInt32BE(offset+4), track=buf.subarray(offset+8,offset+8+length), state={pos:0}, channelQueues=new Map();
    offset += 8 + length; let ticks=0, running=0, ordinal=0, trackName=`track-${trackIndex}`;
    while(state.pos < track.length){
      ticks += readVlq(track,state); let status=track[state.pos++];
      if(status < 0x80){ if(!running) throw new Error('Invalid MIDI running status'); state.pos--; status=running; }
      if(status === 0xff){
        const type=track[state.pos++], n=readVlq(track,state), data=track.subarray(state.pos,state.pos+n); state.pos+=n; running=0;
        if(type===0x03) trackName=data.toString('utf8');
        if(type===0x51 && data.length===3){const tempo=(data[0]<<16)|(data[1]<<8)|data[2]; const values=tempoValues.get(ticks)||new Set();values.add(tempo);tempoValues.set(ticks,values);}
        continue;
      }
      if(status===0xf0||status===0xf7){const n=readVlq(track,state);state.pos+=n;running=0;continue;}
      if(status<0xf0) running=status;
      const type=status&0xf0, channel=status&0x0f, dataLen=(type===0xc0||type===0xd0)?1:2;
      const d1=track[state.pos++],d2=dataLen===2?track[state.pos++]:0;
      if(type===0x90&&d2>0||type===0x80||type===0x90&&d2===0){
        const key=`${channel}:${d1}`, queue=channelQueues.get(key)||[];
        if(type===0x90&&d2>0){const event={trackIndex,trackName,channel,pitch:d1,velocity:d2,startTick:ticks,ordinal:ordinal++};queue.push(event);channelQueues.set(key,queue);}
        else {const on=queue.shift();if(on) events.push({...on,endTick:ticks});}
      }
    }
  }
  if(offset > buf.length) throw new Error('Truncated MIDI track');
  for(const [tick,values] of tempoValues) if(values.size>1) throw new Error(`Conflicting tempo events at tick ${tick}`);
  const tempos=[...tempoValues].map(([tick,values])=>[tick,[...values][0]]).sort((a,b)=>a[0]-b[0]);
  if(!tempos.length||tempos[0][0]!==0) tempos.unshift([0,500000]);
  const ticksToSeconds=tick=>{let seconds=0,at=0,tempo=tempos[0][1];for(const [next,nextTempo] of tempos){if(next>=tick)break;if(next>at)seconds+=(next-at)*tempo/(division*1e6);at=next;tempo=nextTempo;}return seconds+Math.max(0,tick-at)*tempo/(division*1e6);};
  return {format,division,tempos,notes:events.map(e=>({...e,startSec:ticksToSeconds(e.startTick),endSec:ticksToSeconds(e.endTick)})).filter(e=>e.endSec>=e.startSec)};
}
const keymap=JSON.parse(fs.readFileSync(keymapPath,'utf8'));
const notes=parseMidi(fs.readFileSync(midiPath));
if(!notes.notes.length) throw new Error('MIDI contains no paired notes');
const firstNoteSec=Math.min(...notes.notes.map(n=>n.startSec));
const firstNoteAbs=firstNoteSec;
// Prefer the densest 18-second window containing both short and sustained notes.
const target=excerptLength, last=Math.max(...notes.notes.map(n=>n.endSec)); let selection=null;
for(let start=Math.max(0,Math.floor(firstNoteSec));start<last;start+=.5){const end=start+target;if(end>last+1)break;const visible=notes.notes.filter(n=>n.endSec>=start-preRoll&&n.startSec<=end+postRoll);const durations=visible.map(n=>n.endSec-n.startSec);const short=durations.filter(d=>d<.22).length,sustain=durations.filter(d=>d>.6).length;const starts=visible.map(n=>n.startSec).sort((a,b)=>a-b);let overlaps=0;for(let i=0;i<starts.length;i++)if(visible.some((n,j)=>j!==i&&n.startSec<visible[i].endSec&&n.endSec>visible[i].startSec)){overlaps++;break;}const score=Math.min(visible.length,80)+Math.min(short,8)*2+Math.min(sustain,8)*2+(overlaps?12:0)+Math.min(new Set(visible.map(n=>n.pitch)).size,16);if(!selection||score>selection.score)selection={start,end,score,visible,short,sustain,overlaps};}
if(!selection){const start=Math.max(0,firstNoteSec);selection={start,end:start+target,visible:notes.notes.filter(n=>n.endSec>=start-preRoll&&n.startSec<=start+target+postRoll),score:0,short:0,sustain:0,overlaps:0};}
const keyEntries=keymap.keys||[], minU=Math.min(...keyEntries.map(k=>k.u0)), maxU=Math.max(...keyEntries.map(k=>k.u1)), span=maxU-minU;
const excerptMediaOriginSec=Math.max(0,selection.start-firstNoteAbs-preRoll);
const exported=selection.visible.map(n=>{
 const key=keyEntries.find(k=>k.note===n.pitch);if(!key)return null;
 const black=/#/.test(key.name||'');const laneX=((key.u0-minU)/span)*width,laneW=((key.u1-key.u0)/span)*width;
 const keyX=black?laneX+laneW*(1-.6)/2:laneX+laneW*.18;const keyW=laneW*(black?.6:.64);const noteW=Math.max(1,keyW*(black?1.3:.75));const noteX=keyX+(keyW-noteW)/2;
 const absoluteOn=n.startSec,absoluteOff=n.endSec;
 return {id:`t${n.trackIndex}-c${n.channel}-n${n.pitch}-${n.ordinal}`,pitch:n.pitch,velocity:n.velocity,trackId:n.trackName||'piano',startSec:absoluteOn-firstNoteAbs,endSec:absoluteOff-firstNoteAbs,durationSec:absoluteOff-absoluteOn,color:black?'#860b07':'#17ff1c',x:noteX,width:noteW,y:0,screenWidth:width,screenHeight:height,entrySec:absoluteOn-firstNoteAbs-1,exitSec:absoluteOff-firstNoteAbs};
}).filter(Boolean).sort((a,b)=>a.startSec-b.startSec||a.pitch-b.pitch);
const doc={schemaVersion:1,prototype:'baby-musical-symbols',source:{midi:path.relative(root,midiPath).replaceAll('\\','/'),format:notes.format,ppq:notes.division,tempoMap:notes.tempos.map(([tick,microsecondsPerBeat])=>({tick,microsecondsPerBeat})),firstNoteAbsoluteSec:firstNoteAbs},geometry:{width,height,backboardHeight:512,fallTimeSec:1,keymap:path.relative(root,keymapPath).replaceAll('\\','/')},excerpt:{absoluteStartSec:selection.start,absoluteEndSec:selection.end,visualStartSec:selection.start-firstNoteAbs,visualEndSec:selection.end-firstNoteAbs,mediaOriginVisualSec:excerptMediaOriginSec,durationSec:target+preRoll+postRoll,preRollSec:preRoll,postRollSec:postRoll,frameRate,selectionStats:{notes:notes.notes.filter(n=>n.startSec>=selection.start&&n.startSec<selection.end).length,shortNotes:selection.short,sustainedNotes:selection.sustain,hasOverlaps:!!selection.overlaps}},notes:exported};
fs.mkdirSync(path.dirname(outputPath),{recursive:true});fs.writeFileSync(outputPath,JSON.stringify(doc,null,2)+'\n');console.log(JSON.stringify({output:path.relative(root,outputPath),excerpt:doc.excerpt,noteCount:exported.length,geometry:doc.geometry},null,2));
