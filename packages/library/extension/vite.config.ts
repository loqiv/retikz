import { defineRetikzLibraryConfig } from '../../../config/vite/library-config.ts';
import pkg from './package.json' with { type: 'json' };

export default defineRetikzLibraryConfig({
  packageRoot: import.meta.dirname,
  manifest: pkg,
  entry: ['src/index.ts'],
  test: {
    environment: 'node',
    fsModuleCache: true,
    include: ['tests/**/*.test.ts'],
    pool: 'threads',
  },
});
