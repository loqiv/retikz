import { defineConfig } from 'vitest/config';

import { createRetikzDevPlugin } from '../../../config/vite/dev-plugin';

export default defineConfig({
  plugins: [createRetikzDevPlugin()],
  test: { environment: 'node', include: ['evals/**/*.check.ts'], fileParallelism: false, maxWorkers: 1 },
});
