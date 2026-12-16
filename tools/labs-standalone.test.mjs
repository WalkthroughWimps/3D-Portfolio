import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {layoutMusicVideoZones, layoutPianoOnlySongs} from '../_5-music/music-screen-layout.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const {buildStandalone, SITES} = createRequire(import.meta.url)('../labs/standalone/build.js');

async function loadWorker() {
  const source = fs.readFileSync(path.join(root, 'labs', 'labs-worker.js'), 'utf8');
  return (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).default;
}

// The shared browser modules have no module package.json, so Node loads them from their text.
const asModule = text => import(`data:text/javascript;base64,${Buffer.from(text).toString('base64')}`);
const shared = name => fs.readFileSync(path.join(root, '_7-shared-scripts', 'core', name), 'utf8');
const policyUrl = `data:text/javascript;base64,${Buffer.from(shared('asset-policy.js')).toString('base64')}`;
const {createAssets} = await asModule(shared('assets.js').replace("'./asset-policy.js'", `'${policyUrl}'`));

test('arcade and piano pages are built from the portfolio without its header, settings or private files', () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'labs-standalone-'));
  try {
    buildStandalone({root, output});
    for (const [id, site] of Object.entries(SITES)) {
      const html = fs.readFileSync(path.join(output, id, 'index.html'), 'utf8');
      assert.ok(html.indexOf('SITE_STANDALONE') < html.indexOf('importmap'), 'marked before any module loads');
      assert.match(html, new RegExp(`<base href="/${id}/${site.folder}/">`));
      assert.match(html, /class="labs-back" href="\/"/);
      assert.doesNotMatch(html, /site-header:generated|page-summary|debug-loader|initPanelShell|music-2d|mailto:/);
      for (const [, target] of html.matchAll(/(?:src|href)="(\.\.?\/[^"?]+|[a-z][\w.-]+\.(?:js|css))(?:\?[^"]*)?"/g)) {
        if (target.includes('soundfont-player')) continue;
        assert.ok(fs.existsSync(path.join(output, id, site.folder, target)), `${id} includes ${target}`);
      }
      for (const file of fs.readdirSync(path.join(output, id), {recursive: true})) {
        const full = path.join(output, id, file);
        if (fs.statSync(full).isFile()) assert.ok(fs.statSync(full).size < 25 * 1024 * 1024, `${file} fits the Pages limit`);
      }
    }
  } finally {
    fs.rmSync(output, {recursive: true, force: true, maxRetries: 5});
  }
});

test('the arcade ships only the games it still runs itself, and no copyrighted waiter sounds', () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'labs-arcade-'));
  try {
    buildStandalone({root, output});
    const games = path.join(output, 'arcade', 'games');
    for (const gone of ['plinko', 'train-mania', 'pick-a-square']) assert.ok(!fs.existsSync(path.join(games, gone)), `${gone} is not shipped`);
    for (const kept of ['battleship', 'you-be-the-server']) assert.ok(fs.existsSync(path.join(games, kept, 'index.html')), `${kept} is shipped`);
    for (const picture of ['plinko', 'train-mania', 'pick-a-square']) assert.ok(fs.existsSync(path.join(games, `${picture}.png`)), `${picture} menu picture`);
    for (const sound of fs.readdirSync(path.join(games, 'you-be-the-server', 'media'))) {
      assert.ok(fs.statSync(path.join(games, 'you-be-the-server', 'media', sound)).size < 2000, `${sound} is only silence`);
    }
  } finally {
    fs.rmSync(output, {recursive: true, force: true, maxRetries: 5});
  }
});

test('the 16:10 piano screen gives the full width to a 16:9 video and the rest to controls', () => {
  const zones = layoutMusicVideoZones(2048, 1280, 1, true);
  assert.deepEqual([zones.video.x, zones.video.y, zones.video.w, zones.video.h], [0, 0, 2048, 1152]);
  assert.equal(zones.rightW, 0);
  for (const song of layoutPianoOnlySongs(2048, 1280, 4)) {
    assert.ok(song.x - song.r >= 0 && song.labelX + song.labelW <= 2048);
    assert.ok(song.y - song.r > 1280 * .16 && song.y + song.r < 1280 * .92);
  }
  assert.notEqual(layoutMusicVideoZones(2048, 1280, 1).rightW, 0, 'the portfolio keeps its side panels');
});

test('standalone pages ask Labs for large files, and Labs forwards only the ones they use', async () => {
  const assets = createAssets({
    pageUrl: 'https://labs.matthallportfolio.com/piano/_5-music/', stored: '/piano/media/',
    siteBaseUrl: 'https://labs.matthallportfolio.com/piano/'
  });
  assert.equal(assets.resolve('../assets/glb/toy-piano.glb'), 'https://labs.matthallportfolio.com/piano/media/glb/toy-piano.glb');
  assert.equal(assets.resolve('../score-audio/baby.mp3'), 'https://labs.matthallportfolio.com/piano/score-audio/baby.mp3');

  const worker = await loadWorker();
  const originalFetch = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url, init) => {
    asked.push([String(url), init.headers.get('Range')]);
    return new Response('x', {status: 206, headers: {'Content-Range': 'bytes 0-0/9', 'Access-Control-Allow-Origin': 'https://matthallportfolio.com'}});
  };
  const env = {ASSETS: {fetch: async () => new Response('page')}};
  const get = (address, init) => worker.fetch(new Request(`https://labs.matthallportfolio.com${address}`, init), env);
  try {
    const video = await get('/piano/media/Videos/music-page/snow-thanks-hq.webm', {headers: {Range: 'bytes=0-0'}});
    assert.equal(video.status, 206);
    assert.equal(video.headers.get('Content-Range'), 'bytes 0-0/9');
    assert.equal(video.headers.get('Access-Control-Allow-Origin'), null);
    assert.deepEqual(asked, [['https://assets.matthallportfolio.com/Videos/music-page/snow-thanks-hq.webm', 'bytes=0-0']]);
    for (const blocked of ['/piano/media/Renders/tablet-animation.webm', '/arcade/media/glb/toy-piano.glb', '/arcade/media/music/x.wav', '/piano/media/music/../secret', '/piano/media/glb/other.glb']) {
      const answer = await get(blocked);
      assert.ok(answer.status === 404 || (await answer.text()) === 'page', blocked);
    }
    asked.length = 0;
    for (const file of ['video-games-reel-hq.webm', 'video-games-reel-lq.webm', 'video-games-reel.opus', 'video-games-reel.png']) {
      assert.equal((await get(`/arcade/media/Videos/games-page/${file}`)).status, 206, file);
    }
    assert.equal(asked.length, 4);
    for (const blocked of ['christmas-games-hq.webm', 'video-games-reel-hq.mp4', 'other.webm']) {
      const answer = await get(`/arcade/media/Videos/games-page/${blocked}`);
      assert.ok(answer.status === 404 || (await answer.text()) === 'page', blocked);
    }
    assert.equal(asked.length, 4);
    asked.length = 1;
    assert.equal((await get('/piano/media/midi/a.mid', {method: 'POST', body: 'x'})).status, 405);
    assert.equal(asked.length, 1);
    assert.equal(await (await get('/arcade/')).text(), 'page');
    const planner = await get('/planner/?plan=kitchen');
    assert.equal(planner.status, 302);
    assert.equal(planner.headers.get('Location'), '/remodeling/planner/?plan=kitchen');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
