"use strict";

// Builds the public Labs host from the 3D-Portfolio repository.
// Route Map remains a browser-local sandbox. The Shelf Tracker demo is not copied
// here: it is too large, so it has its own Pages project and the Worker forwards /tracker/ to it.

const { execFileSync } = require("node:child_process");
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
fs.cpSync(path.join(labs, "previews"), path.join(output, "previews"), { recursive: true });
fs.cpSync(path.join(cakeSource, "cake"), cakeOutput, { recursive: true });
fs.cpSync(shpiffySource, shpiffyOutput, { recursive: true });
for (const file of ["_headers", "_redirects"]) {
  fs.copyFileSync(path.join(cakeSource, file), path.join(output, file));
}
execFileSync(process.execPath, [path.join(topFruitSource, "build.mjs"), topFruitOutput], { stdio: "inherit" });
for (const file of ["_headers", "_redirects"]) {
  const rules = fs.readFileSync(path.join(topFruitSource, file), "utf8");
  fs.appendFileSync(path.join(output, file), `\n${rules}`, "utf8");
}
fs.appendFileSync(path.join(output, "_redirects"), "\n/shpiffy /shpiffy/ 301\n", "utf8");
// One Worker (labs/labs-worker.js) builds the landing page's list of sites, runs the owner's Settings panel and
// lets a site be switched off. TOP FRUIT is shown only behind a password: its gatekeeper (labs/top-fruit-gate) is
// inlined here unchanged and still asks for it, then forwards to a private Pages project, so the client's photos are
// not stored in this public repository. _routes.json runs the Worker only for the landing page, the settings API
// and each listed site's own addresses; every other address on Labs is served as plain files, exactly as before.
// The contractor demos (/remodeling/, /landscaping/) are forwarded by the Worker to their own Pages project
// (local-business-sites), so a plain Git build of this repository is complete: no files need merging in afterwards.
const landingIndex = fs.readFileSync(path.join(labs, "index.html"), "utf8");
const routedSites = [...new Set([
  ...[...landingIndex.matchAll(/<a class="project-card" href="\/([a-z0-9][a-z0-9-]*)\/"/g)].map(match => match[1]),
  "remodeling",
  "landscaping"
])];
if (!routedSites.includes("top-fruit")) throw new Error("The landing page must keep its Top Fruit card.");
const gate = fs.readFileSync(path.join(labs, "top-fruit-gate", "_worker.js"), "utf8");
if ((gate.match(/^export default \{/gm) || []).length !== 1 || /^(?:import|export) /m.test(gate.replace(/^export default \{/m, ""))) {
  throw new Error("The Top Fruit gate must have exactly one 'export default {' and no other imports or exports.");
}
const labsWorker = fs.readFileSync(path.join(labs, "labs-worker.js"), "utf8");
const gateImport = /^import topFruitGate from '\.\/top-fruit-gate\/_worker\.js'\r?\n/m;
const routedLine = /^const ROUTED_SITES = \[.*\].*$/m;
if (!gateImport.test(labsWorker) || !routedLine.test(labsWorker)) throw new Error("labs-worker.js no longer has the lines the build replaces.");
const worker = labsWorker
  .replace(gateImport, `// ---- Top Fruit password gate: labs/top-fruit-gate/_worker.js, inlined unchanged by build-labs-root.js ----\nconst topFruitGate = (() => {\n${gate.replace(/^export default \{/m, "return {")}\n})()\n// ---- end of Top Fruit gate ----\n`)
  .replace(routedLine, `const ROUTED_SITES = ${JSON.stringify(routedSites)}`);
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

const readme = `# Matt Hall Labs build\n\n- / is the Labs landing page. _worker.js builds its list of sites on the server from the owner's settings (KV binding LABS_SETTINGS; sign-in with the secrets LABS_ADMIN_USER and LABS_ADMIN_PASSWORD). Each site is Listed, Unlisted (link still works) or Off (its address shows the Labs 404).\n- /routemap/ is the Route Map browser-local sandbox.\n- /cake/ is a generated public snapshot of the Cake studio. Its authoritative source is https://github.com/WalkthroughWimps/cake.\n- /top-fruit/ is behind a password (labs/top-fruit-gate). With the password it shows a private preview of a wholesale candy website with no inquiry or purchase integration; without it, nothing is shown.\n- /shpiffy/ is a public storefront prototype. Checkout, account access and request forms are simulated in the browser.\n- /remodeling/ (Alder House) and /landscaping/ (Redbud), with the unlisted company previews under them, are forwarded to the local-business-sites Pages project, built from its own repository.
- /teachers-game-site/ is forwarded, with no password, to a private Pages project holding the Teacher's Game Site build (labs/teachers-game-gate). It is unlisted by default and needs the secret TEACHERS_GAME_UPSTREAM_KEY.\n- Cake's route-scoped headers and redirects are retained. The host 404 is a generic Labs page so it does not brand unrelated missing routes as Cake pages.\n- /tracker/ (Shelf Tracker) is forwarded to its own Pages project, shelf-tracker-demo, built from the private dead-item-tracker repository with vite build --mode demo and its files under /tracker/. It has no sign-in and no server: sample products, saved in the visitor's browser.\n- The demos themselves contain no Cloudflare admin route, GitHub credential, or server write path. The only server write is the owner's Labs Settings API (/labs-admin/api/), behind sign-in, which stores site visibility in KV.\n`;
fs.writeFileSync(path.join(output, "README-LABS-DEPLOYMENT.md"), readme, "utf8");

console.log(`Labs package ready: ${output}`);
