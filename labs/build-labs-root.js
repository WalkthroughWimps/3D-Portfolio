"use strict";

// Builds the public Labs host from the 3D-Portfolio repository.
// Route Map remains a browser-local sandbox; Tracker is intentionally not
// copied here because it will receive its own public demo Pages project.

const { execFileSync } = require("node:child_process");
const { buildStandalone } = require("./standalone/build.js");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const labs = path.join(root, "labs");
const source = path.join(labs, "routemap-source");
const cakeSource = path.join(labs, "cake-source");
const cakeOutput = path.join(root, "dist-labs-root", "cake");
const output = path.join(root, "dist-labs-root");
const routeOutput = path.join(output, "routemap");
const topFruitSource = path.join(labs, "top-fruit-source");
const topFruitOutput = path.join(output, "top-fruit");
const shpiffySource = path.join(labs, "shpiffy-source");
const shpiffyOutput = path.join(output, "shpiffy");
const candyPullerSource = path.join(labs, "candy-puller-source");
const files = ["index.html", "styles.css", "accessibility.css", "accessibility.js", "map.js", "manifest.webmanifest", "service-worker.js"];
const directories = ["assets", "roads_package", "scripts", "trips"];
const excluded = [
  path.join("assets", "vids"),
  path.join("assets", "jump images", "Unused"),
  path.join("assets", "landmarks", "New folder")
];

function insideProject(target) {
  const relative = path.relative(root, target);
  return relative && !relative.startsWith("..") && !path.isAbsolute(relative);
}

if (!insideProject(output)) throw new Error("Labs output must remain inside the project.");
if (!fs.existsSync(source)) throw new Error("Route Map Labs source is missing.");
if (!fs.existsSync(path.join(cakeSource, "cake", "index.html"))) throw new Error("Cake Labs snapshot is missing.");
if (!fs.existsSync(path.join(shpiffySource, "index.html"))) throw new Error("Shpiffy Labs snapshot is missing.");
if (!insideProject(shpiffyOutput)) throw new Error("Shpiffy Labs output must remain inside the project.");
if (!insideProject(cakeOutput)) throw new Error("Cake Labs output must remain inside the project.");

fs.rmSync(output, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 });
fs.mkdirSync(routeOutput, { recursive: true });
fs.copyFileSync(path.join(labs, "index.html"), path.join(output, "index.html"));
fs.copyFileSync(path.join(labs, "styles.css"), path.join(output, "styles.css"));
fs.copyFileSync(path.join(labs, "labs.js"), path.join(output, "labs.js"));
// Publish only the portable demo, which resets to sample data on reload.
fs.mkdirSync(path.join(output, "house-tracker"), { recursive: true });
fs.copyFileSync(path.join(labs, "house-tracker", "index.html"), path.join(output, "house-tracker", "index.html"));
fs.cpSync(path.join(labs, "previews"), path.join(output, "previews"), { recursive: true });
fs.cpSync(path.join(cakeSource, "cake"), cakeOutput, { recursive: true });
fs.cpSync(shpiffySource, shpiffyOutput, { recursive: true });
fs.cpSync(candyPullerSource, path.join(output, "candy-puller"), { recursive: true });
// /arcade/ and /piano/, from the portfolio's own files (the build test keeps those in another folder).
buildStandalone({ root: process.env.LABS_PORTFOLIO_ROOT || root, output });
for (const file of ["_headers", "_redirects"]) {
  fs.copyFileSync(path.join(cakeSource, file), path.join(output, file));
}
execFileSync(process.execPath, [path.join(topFruitSource, "build.mjs"), topFruitOutput], { stdio: "inherit" });
for (const file of ["_headers", "_redirects"]) {
  const rules = fs.readFileSync(path.join(topFruitSource, file), "utf8");
  fs.appendFileSync(path.join(output, file), `\n${rules}`, "utf8");
}
fs.appendFileSync(path.join(output, "_redirects"), "\n/house-tracker /house-tracker/ 301\n/shpiffy /shpiffy/ 301\n/candy-puller /candy-puller/ 301\n/arcade /arcade/ 301\n/piano /piano/ 301\n", "utf8");
// One Worker (labs/labs-worker.js) builds the landing page's list of sites in the owner's chosen order, runs the
// owner's Settings panel and lets a site be switched off. _routes.json runs the Worker only for the landing page,
// the settings API and each listed site's own addresses; every other address on Labs is served as plain files.
// The Top Fruit demo (/top-fruit/) and the contractor demos (/remodeling/, /landscaping/) are forwarded by the Worker
// to their own Pages projects (Top Fruit's holds a client's photos, which must not be stored in this public
// repository), so a plain Git build of this repository is complete: no files need merging in afterwards.
const landingIndex = fs.readFileSync(path.join(labs, "index.html"), "utf8");
const routedSites = [...new Set([
  ...[...landingIndex.matchAll(/<a class="project-card" href="\/([a-z0-9][a-z0-9-]*)\/"/g)].map(match => match[1]),
  "remodeling",
  "landscaping"
])];
if (!routedSites.includes("top-fruit")) throw new Error("The landing page must keep its Top Fruit card.");
const labsWorker = fs.readFileSync(path.join(labs, "labs-worker.js"), "utf8");
const routedLine = /^const ROUTED_SITES = \[.*\].*$/m;
if (!routedLine.test(labsWorker) || /^import /m.test(labsWorker)) throw new Error("labs-worker.js must keep its ROUTED_SITES line and import nothing.");
const worker = labsWorker.replace(routedLine, `const ROUTED_SITES = ${JSON.stringify(routedSites)}`);
fs.writeFileSync(path.join(output, "_worker.js"), worker, "utf8");
const routes = ["/", "/index.html", "/labs-admin/*", ...routedSites.flatMap(site => [`/${site}`, `/${site}/*`])];
fs.writeFileSync(path.join(output, "_routes.json"), `${JSON.stringify({ version: 1, include: routes, exclude: [] }, null, 2)}\n`, "utf8");
fs.writeFileSync(path.join(output, "404.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>Page not found · Matt Hall Labs</title></head>
<body><main><h1>Page not found</h1><p>This Labs preview has no page at that address.</p><a href="/">Return to Labs</a> · <a href="/cake/">Open Cake Studio</a></main></body></html>
`, "utf8");

for (const file of files) fs.copyFileSync(path.join(source, file), path.join(routeOutput, file));
for (const directory of directories) {
  fs.cpSync(path.join(source, directory), path.join(routeOutput, directory), { recursive: true });
}
for (const relative of excluded) {
  fs.rmSync(path.join(routeOutput, relative), { recursive: true, force: true });
}

const indexPath = path.join(routeOutput, "index.html");
let index = fs.readFileSync(indexPath, "utf8");
index = index
  .replace("<head>", '<head>\n    <base href="/routemap/">')
  .replace("<body>", '<body class="labs-local-only">');
fs.writeFileSync(indexPath, index, "utf8");

const manifestPath = path.join(routeOutput, "manifest.webmanifest");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
manifest.start_url = "/routemap/";
manifest.scope = "/routemap/";
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

const runtimeConfig = `"use strict";

// Generated by labs/build-labs-root.js. This public sandbox has no admin,
// shared storage, or write-capable server integration. Edits remain local.
globalThis.RV_RUNTIME_CONFIG = Object.freeze({
  publicSite: false,
  labsLocalOnly: true,
  proxyEnabled: false
});
`;
fs.writeFileSync(path.join(routeOutput, "scripts", "config", "runtime-config.js"), runtimeConfig, "utf8");

const readme = `# Matt Hall Labs build\n\n- / is the Labs landing page. _worker.js builds its list of sites on the server from the owner's settings (KV binding LABS_SETTINGS; sign-in with the secrets LABS_ADMIN_USER and LABS_ADMIN_PASSWORD). It keeps the order of the cards, and whether each site is Listed, Unlisted (link still works) or Off (its address shows the Labs 404).\n- /house-tracker/ is the browser-only rental management demo.\n- /routemap/ is the Route Map browser-local sandbox.\n- /cake/ is a generated public snapshot of the Cake studio. Its authoritative source is https://github.com/WalkthroughWimps/cake.\n- /top-fruit/ is a public demo of a wholesale candy website, forwarded (GET and HEAD only) to the top-fruit-labs-demo Pages project, which is built and deployed from the TOP FRUIT workspace. Its inquiry form and staff inquiry tracker run only in the visitor's browser with sample data; nothing is sent. labs/top-fruit-source/ is an older placeholder that the Worker no longer serves.\n- /shpiffy/ is a public storefront prototype. Checkout, account access and request forms are simulated in the browser.\n- /candy-puller/ is a browser-only toy for shaping four colors of candy; nothing is sent anywhere.\n- /remodeling/ (Alder House) and /landscaping/ (Redbud), with the unlisted company previews under them, are forwarded to the local-business-sites Pages project, built from its own repository.
- /arcade/ and /piano/ are standalone copies of the portfolio's arcade and toy piano, built from its current files by labs/standalone/build.js. Their large files are forwarded (GET and HEAD only) from assets.matthallportfolio.com under /arcade/media/ and /piano/media/.
- /teachers-game-site/ is forwarded, with no password, to a private Pages project holding the Teacher's Game Site build (labs/teachers-game-gate). It is unlisted by default and needs the secret TEACHERS_GAME_UPSTREAM_KEY.\n- Cake's route-scoped headers and redirects are retained. The host 404 is a generic Labs page so it does not brand unrelated missing routes as Cake pages.\n- Tracker is intentionally not bundled here; its public demo deploys separately.\n- The demos themselves contain no Cloudflare admin route, GitHub credential, or server write path. The only server write is the owner's Labs Settings API (/labs-admin/api/), behind sign-in, which stores site visibility in KV.\n`;
fs.writeFileSync(path.join(output, "README-LABS-DEPLOYMENT.md"), readme, "utf8");

console.log(`Labs package ready: ${output}`);
