"use strict";

// Builds the standalone copies of the portfolio's arcade (/arcade/) and piano (/piano/) for Labs.
//
// There is no second copy of their code to maintain: each build copies the portfolio's current files and marks the
// page with window.SITE_STANDALONE. The shared code checks that mark to leave out the site header, the summary and
// settings panels, the arcade's video reels and the piano's right-hand panel. The portfolio never sets it.
//
// Large files (3D models, song videos, instrument sounds) stay on assets.matthallportfolio.com. That address only
// answers the portfolio, so the pages ask for /arcade/media/... and /piano/media/... and labs-worker.js fetches them.

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

// Every game has a menu and splash picture; only these two still run from a copy shipped here. Go Plunky, Go!,
// Train Mania! and Pick a Square! run from the Labs address /teachers-game-site/games/..., so none of their files ship.
const GAMES = ["battleship", "plinko", "train-mania", "pick-a-square", "you-be-the-server"];
const LOCAL_GAMES = ["battleship", "you-be-the-server"];
const SHARED_FILES = [
  "_7-shared-scripts/colors.css",
  "_7-shared-scripts/template.css",
  "assets/overlays/rough-pattern.png",
  "assets/icons/icon-settings.png",
  "assets/video-playback-icons",
  "data/video-filter.json",
];

const SITES = {
  arcade: {
    page: "_4-games/games.html",
    folder: "_4-games",
    title: "Arcade · Matt Hall Labs",
    description: "A 3D arcade cabinet with five small games you can play in the browser.",
    entries: ["_4-games/games.js", "_4-games/game-title.js"],
    files: ["_4-games/games.css", "assets/page-icons/games.svg", "assets/overlays/overlay-games-dark.png",
      "games/images", ...GAMES.map(game => `games/${game}.png`), ...LOCAL_GAMES.map(game => `games/${game}`)],
    keep: file => !/^games\/images\/(snippet-|text-|game reels)/.test(file) && !/^games\/you-be-the-server\/media\//.test(file) && !/\/(backup|Staging|New folder)\/|\.(bat|cmd|exe|md)$/.test(file),
    cut: [["<div class=\"header\" id=\"patterned-background\">", "<div id=\"model-stage\""]],
  },
  piano: {
    page: "_5-music/music.html",
    folder: "_5-music",
    title: "Toy piano · Matt Hall Labs",
    description: "A 3D toy piano you can play, with four original songs and a choice of instruments.",
    entries: ["_5-music/music-piano-controls.v2.js", "_7-shared-scripts/global-sync.js"],
    files: ["_5-music/music.css", "_5-music/piano_keymap.json", "assets/page-icons/music.svg",
      "assets/overlays/overlay-music-dark.png", "assets/images/music-track-icons",
      "assets/svg/piano-arrows-left.svg", "assets/svg/piano-arrows-right.svg", "assets/audio"],
    keep: file => !/^assets\/audio\/(sync-|welcome-)/.test(file),
    cut: [
      ["<div class=\"header\" id=\"patterned-background\">", "<section aria-label=\"Music\""],
      ["<script type=\"module\">\n    import { initPanelShell }", "<!-- SoundFont player"],
      ["<script src=\"music.js\" defer></script>", "<!-- three.js + loaders"],
    ],
  },
};
// Files the code asks for under a name that differs from the saved file's: asked name -> saved file. None are needed
// now. You Be the Waiter!'s sounds are copyrighted, so Labs neither restores nor ships them and that game plays silent.
const RENAMED = { arcade: {} };
// The sounds that game asks for, which it must find or it logs errors. Each becomes a tenth of a second of silence
// (browsers decode by content, not by the .webm name).
const SILENT_SOUNDS = {
  arcade: ["awww - sound effect [perfect cut]", "buzzer - sound effect", "ding ding - sound effect", "let's a go",
    "mario_let-sa-go", "yummy sound effect_1", "be chillin", "04 pizzicato strings"].map(name => `games/you-be-the-server/media/${name}.webm`),
};
function silence() {
  const samples = 800;
  const wav = Buffer.alloc(44 + samples, 0x80);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + samples, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write("data", 36); wav.writeUInt32LE(samples, 40);
  return wav;
}
// Files the code mentions but that are never needed on these pages.
const OPTIONAL = new Set(["_5-music/intro-tester/current-piano-live.glb"]);

const posix = path.posix;

// Every script and style sheet reached from the entry files, following imports and new URL("./file").
function collect(root, entries) {
  const found = new Set();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.shift();
    if (found.has(file) || OPTIONAL.has(file)) continue;
    if (!fs.existsSync(path.join(root, file))) throw new Error(`Standalone Labs page needs a missing file: ${file}`);
    found.add(file);
    if (!/\.(m?js|css)$/.test(file)) continue;
    const text = fs.readFileSync(path.join(root, file), "utf8");
    for (const [, target] of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|new URL\(\s*)['"](\.{1,2}\/[^'"?]+\.\w+)(?:\?[^'"]*)?['"]/g)) {
      queue.push(posix.normalize(posix.join(posix.dirname(file), target)));
    }
  }
  return found;
}

// A folder's files: the committed ones, so stray local files are never published. Outside Git (tests), all of them.
function filesUnder(root, entry) {
  const full = path.join(root, entry);
  if (!fs.existsSync(full)) throw new Error(`Standalone Labs page needs a missing file: ${entry}`);
  if (!fs.statSync(full).isDirectory()) return [entry];
  try {
    const listed = execFileSync("git", ["ls-files", "-z", "--", entry], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const files = listed.split("\0").filter(file => file && fs.existsSync(path.join(root, file)));
    if (files.length) return files;
  } catch { /* not a Git checkout */ }
  return fs.readdirSync(full, { recursive: true }).map(file => posix.join(entry, String(file).replaceAll("\\", "/")))
    .filter(file => fs.statSync(path.join(root, file)).isFile());
}

function cutOut(html, [from, to]) {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start);
  if (start < 0 || end < 0 || html.indexOf(from, start + 1) >= 0) throw new Error(`Portfolio page changed; cannot find: ${from}`);
  return html.slice(0, start) + html.slice(end);
}

function buildPage(root, id, site) {
  let html = fs.readFileSync(path.join(root, site.page), "utf8").replaceAll("\r\n", "\n");
  for (const range of site.cut) html = cutOut(html, range);
  const swap = (pattern, text) => {
    if (!pattern.test(html)) throw new Error(`Portfolio page changed; cannot find: ${pattern}`);
    html = html.replace(pattern, () => text);
  };
  const config = JSON.stringify({ page: id, assetsBase: `/${id}/media/` });
  swap(/<head>/, `<head>\n    <base href="/${id}/${site.folder}/">\n    <script>window.SITE_STANDALONE = Object.freeze(${config});</script>`);
  swap(/<title>[^<]*<\/title>/, `<title>${site.title}</title>\n    <meta name="robots" content="noindex,nofollow">`);
  swap(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${site.description}">`);
  swap(/ *<script src="\.\.\/js\/site-utils\.js"><\/script>\n/, "");
  swap(/ *<script type="module">import \{ loadDebugIfEnabled \}[^\n]*\n/, "");
  swap(/ *<script type="module" src="\.\.\/debug\/debug-nav-toggle\.js"><\/script>\n/, "");
  swap(/<\/head>/, `    <link rel="stylesheet" href="/${id}/standalone.css">\n</head>`);
  swap(/<body data-has-glb="true">/, `<body data-has-glb="true" class="labs-standalone labs-${id}">\n    <a class="labs-back" href="/"><span aria-hidden="true">←</span> Labs</a>`);
  if (id === "arcade") {
    // Start the cabinet's 12 MB model with the page instead of after all its scripts.
    swap(/<\/title>/, `</title>\n    <link rel="preload" as="fetch" crossorigin="anonymous" href="/arcade/media/glb/Arcade-Console.glb">`);
    swap(/<summary>Games: text and links<\/summary>/, "<summary>Play without the cabinet</summary>");
    swap(/<details class="scene-alternative">/, "<p class=\"labs-turn\">Turn your phone sideways to play.</p>\n    <details class=\"scene-alternative\">");
  }
  if (id === "piano") swap(/<details class="scene-alternative">[\s\S]*?<\/details>/, "<p class=\"labs-turn\">Turn your phone sideways for a bigger piano.</p>\n    <details class=\"scene-alternative\"><summary>About this piano</summary><div class=\"scene-alternative-content\"><p>This page needs a browser with 3D graphics. It has a toy piano you can play with a mouse, a touch screen or a computer keyboard, and four songs.</p></div></details>");
  return html;
}

function buildStandalone({ root, output }) {
  for (const [id, site] of Object.entries(SITES)) {
    const target = path.join(output, id);
    const files = collect(root, site.entries);
    for (const entry of [...SHARED_FILES, ...site.files]) {
      for (const file of filesUnder(root, entry)) if (!site.keep || site.keep(file)) files.add(file);
    }
    for (const file of files) {
      const destination = path.join(target, file);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      // The games load this portfolio script from the site's root, where Labs has no such file. They play without it.
      if (/^games\/[^/]+\/index\.html$/.test(file)) {
        fs.writeFileSync(destination, fs.readFileSync(path.join(root, file), "utf8").replace(/<script src="\/js\/site-utils\.js"[^>]*><\/script>\r?\n?/, ""), "utf8");
      } else fs.copyFileSync(path.join(root, file), destination);
    }
    for (const [name, saved] of Object.entries(RENAMED[id] || {})) {
      // Once the portfolio's own file has the right name, that one is used.
      if (!files.has(name)) fs.copyFileSync(path.join(root, saved), path.join(target, name));
    }
    for (const name of SILENT_SOUNDS[id] || []) {
      fs.mkdirSync(path.dirname(path.join(target, name)), { recursive: true });
      fs.writeFileSync(path.join(target, name), silence());
    }
    fs.writeFileSync(path.join(target, "index.html"), buildPage(root, id, site), "utf8");
    fs.copyFileSync(path.join(__dirname, "standalone.css"), path.join(target, "standalone.css"));
  }
  fs.cpSync(path.join(__dirname, "score-audio"), path.join(output, "piano", "score-audio"), { recursive: true });
}

module.exports = { buildStandalone, SITES, SHARED_FILES, collect };
if (require.main === module) {
  const root = path.resolve(__dirname, "..", "..");
  const output = path.resolve(process.argv[2] || path.join(root, "dist-labs-root"));
  buildStandalone({ root, output });
  console.log(`Standalone Labs pages ready: ${output}`);
}
