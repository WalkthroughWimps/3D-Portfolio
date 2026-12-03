// Stages the Teacher's Game Site Labs build for its private Pages project.
//
//   node labs/teachers-game-gate/stage.mjs <game-site-build> <output-folder>
//
// <game-site-build> is the output of `npx vite build --mode labs --outDir <folder>` run in the teachers-game-site
// repository (every URL in it starts with /teachers-game-site/). Keep both folders outside this repository and
// outside Dropbox. Then upload with:
//   wrangler pages deploy <output-folder> --project-name teachers-game-site-labs --branch main
import { cp, copyFile, mkdir, readFile, rm, stat } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const [source, target] = process.argv.slice(2).map(folder => folder && resolve(folder))
if (!source || !target) throw new Error('Usage: node stage.mjs <game-site-build> <output-folder>')
const repository = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
if (!relative(repository, target).startsWith('..')) throw new Error('Stage the private build outside this public repository.')
if (!(await stat(join(source, 'index.html')).catch(() => null))) throw new Error('The game site build has no index.html.')
if (!(await readFile(join(source, 'index.html'), 'utf8')).includes('/teachers-game-site/')) {
  throw new Error('This build is not made for /teachers-game-site/. Build it with --mode labs.')
}

await rm(target, { recursive: true, force: true })
await mkdir(target, { recursive: true })
await cp(source, join(target, 'teachers-game-site'), { recursive: true })
await copyFile(fileURLToPath(new URL('./private-worker.js', import.meta.url)), join(target, '_worker.js'))
console.log(`Staged the private Teacher's Game Site project in ${target}`)
