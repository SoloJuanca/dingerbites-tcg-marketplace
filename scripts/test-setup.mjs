// Loaded before the tests. The app imports files without extension, as Next.js allows;
// plain Node needs the ".js", so it is added here.
import { registerHooks } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const url = new URL(specifier, context.parentURL);
      const path = fileURLToPath(url);
      if (!existsSync(path) || statSync(path).isDirectory()) {
        const suffix = existsSync(`${path}.js`) ? '.js' : '/index.js';
        return nextResolve(`${specifier}${suffix}`, context);
      }
    }
    if (specifier === 'next/server') return nextResolve('next/server.js', context);
    return nextResolve(specifier, context);
  }
});

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error('TEST_DATABASE_URL is required to run the tests (see README)');
if (!new URL(url).pathname.includes('test')) {
  throw new Error('TEST_DATABASE_URL must point to a database with "test" in its name: the tests empty it');
}
process.env.DATABASE_URL = url;
