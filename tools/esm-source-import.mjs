// Test helper: import a browser ES module from the site tree.
// package.json declares "type": "commonjs", so the site's .js modules cannot be
// imported from their file URLs; tests load them as data: URLs instead. A data:
// URL cannot resolve relative specifiers such as './presentation-ui.js', so
// this inlines each relative dependency as its own data: URL first.
import { readFileSync } from 'node:fs';

const RELATIVE_SPECIFIER = /(\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.{1,2}\/[^'"]+)\2/g;

export function esmDataUrl(fileUrl, { transform = source => source } = {}, active = new Set()) {
  const key = String(fileUrl);
  if (active.has(key)) throw new Error(`Circular relative import while inlining ${key}`);
  active.add(key);
  const source = transform(readFileSync(fileUrl, 'utf8')).replace(RELATIVE_SPECIFIER, (_match, prefix, quote, specifier) =>
    `${prefix}${quote}${esmDataUrl(new URL(specifier, fileUrl), {}, active)}${quote}`);
  active.delete(key);
  return `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
}

export function importEsm(fileUrl, options) {
  return import(esmDataUrl(fileUrl, options));
}
