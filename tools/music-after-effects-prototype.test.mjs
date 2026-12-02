import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createMusicAfterEffectsPrototype} from '../_5-music/after-effects-prototype/runtime.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

test('Baby MIDI exporter uses the tempo map, key map, and page note geometry',()=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'music-ae-'));
  try{
    const out=path.join(dir,'notes.json');
    const result=spawnSync(process.execPath,[path.join(root,'tools/music-after-effects-export.mjs'),'--out',out],{cwd:root,encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    const data=JSON.parse(readFileSync(out,'utf8'));
    assert.equal(data.schemaVersion,1);
    assert.equal(data.geometry.backboardHeight,512);
    assert.equal(data.geometry.width,4352);
    assert.equal(data.geometry.fallTimeSec,1);
    assert.equal(data.excerpt.frameRate,30);
    assert.ok(data.excerpt.selectionStats.shortNotes>0);
    assert.ok(data.excerpt.selectionStats.sustainedNotes>0);
    assert.equal(data.excerpt.selectionStats.hasOverlaps,true);
    assert.ok(data.notes.length>data.excerpt.selectionStats.notes);
    assert.ok(data.notes.every(note=>note.id&&note.pitch>=21&&note.pitch<=108&&note.width>0&&note.x>=0&&note.durationSec>=0));
    assert.ok(data.source.tempoMap.length>0);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('prototype bridge keeps the pre-rendered section on the page clock and falls back outside it',async()=>{
  const oldFetch=globalThis.fetch,oldDocument=globalThis.document;
  const calls=[];
  const video={readyState:2,currentTime:0,playbackRate:1,paused:true,style:{},setAttribute(){},play(){this.paused=false;return Promise.resolve();},pause(){this.paused=true;},removeAttribute(){},load(){},remove(){}};
  globalThis.document={body:{append(){} }};
  globalThis.fetch=async()=>({ok:true,json:async()=>({excerpt:{mediaOriginVisualSec:2,durationSec:10,frameRate:30}})});
  try{
    const fx=createMusicAfterEffectsPrototype({metadataUrl:'metadata.json',videoUrl:'notes.webm',createVideo:()=>video});
    await fx.ready;fx.setEnabled(true);
    assert.equal(fx.isActive({trackKey:'baby',playing:true,nowSec:1.99}),false);
    assert.equal(fx.isActive({trackKey:'snow-thanks',playing:true,nowSec:3}),false);
    assert.equal(fx.isActive({trackKey:'baby',playing:true,nowSec:3}),true);
    assert.equal(fx.draw({drawImage:(...args)=>calls.push(args)},2048,512,{playing:true,nowSec:3,playbackRate:1.5}),true);
    assert.ok(Math.abs(video.currentTime-1)<.001);assert.equal(video.playbackRate,1.5);assert.equal(video.paused,false);assert.equal(calls.length,1);
    fx.draw({drawImage:(...args)=>calls.push(args)},2048,512,{playing:false,nowSec:6,playbackRate:1});
    assert.ok(Math.abs(video.currentTime-4)<.001);assert.equal(video.paused,true);
    fx.draw({drawImage:(...args)=>calls.push(args)},2048,512,{playing:true,nowSec:7,playbackRate:1});
    assert.equal(video.paused,false);
    assert.equal(fx.isActive({trackKey:'snow-thanks',playing:true,nowSec:7}),false);assert.equal(video.paused,true);
    assert.equal(fx.isActive({trackKey:'baby',playing:true,nowSec:12}),false);
    fx.dispose();
  } finally {globalThis.fetch=oldFetch;globalThis.document=oldDocument;}
});
