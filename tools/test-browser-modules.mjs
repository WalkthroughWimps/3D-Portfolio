import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const core = new URL('../_7-shared-scripts/core/', import.meta.url).href;

// Browser modules are ES modules even though the root package defaults to CommonJS.
registerHooks({
  load(url, context, nextLoad) {
    const file = new URL(url);
    if (url.startsWith(core) && file.pathname.endsWith('.js')) {
      return { format: 'module', source: readFileSync(file, 'utf8'), shortCircuit: true };
    }
    return nextLoad(url, context);
  }
});
