import { defineRetikzLibraryConfig } from '../../../config/vite/library-config';
import pkg from './package.json' with { type: 'json' };

export default defineRetikzLibraryConfig({
  packageRoot: __dirname,
  manifest: pkg,
  entry: ['src/index.ts', 'src/svg/index.ts', 'src/canvas/index.ts', 'src/canvas/dom.ts', 'src/canvas/node.ts'],
  test: {
    environment: 'node',
    fsModuleCache: true,
    include: ['tests/**/*.test.{ts,tsx}'],
    pool: 'forks',
  },
});
