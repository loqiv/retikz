import { playwright } from '@vitest/browser-playwright';
import { defineConfig, mergeConfig } from 'vitest/config';

import { compareBackends } from './benchmarks/_comparison';
import { renderBenchConfig } from './vitest.bench.config';

export default defineConfig(
  mergeConfig(
    renderBenchConfig({
      env: 'Chromium ESM，DPR 1',
      include: ['benchmarks/{svg,canvas}/{full,update}.bench.ts', 'benchmarks/canvas/{draw,hit}.bench.ts'],
      browser: true,
      dimensionLabels: ['后端', '模式', '场景', '变化', '主体数'],
      appendix: compareBackends,
    }),
    {
      test: {
        browser: {
          enabled: true,
          headless: true,
          screenshotFailures: false,
          provider: playwright({ contextOptions: { deviceScaleFactor: 1 } }),
          instances: [{ browser: 'chromium' }],
        },
      },
    },
  ),
);
