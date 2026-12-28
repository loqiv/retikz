import { getDefaultCoreThemeTokens } from '@retikz/core';
import type { ThemeTokenOverrides } from '@retikz/core';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../../scripts/benchmarks/scenario';
import { resolveCoreThemeTokens } from '../../src/providers/theme';

for (const mode of ['light', 'dark'] as const) {
  defineBenchmark({ id: `providers/theme/default/${mode}`, dimensions: ['Theme tokens', mode, '默认色板'] }, () => ({
    run: () => getDefaultCoreThemeTokens(mode),
    verify: result => {
      expect(result.palette.categorical).toHaveLength(16);
      expect(new Set(result.palette.categorical).size).toBe(16);
      expect(Object.keys(result.color.status).sort()).toEqual(['error', 'success', 'warning']);
      expect(Object.isFrozen(result)).toBe(true);
      expect(Object.isFrozen(result.color)).toBe(true);
      expect(Object.isFrozen(result.palette.categorical)).toBe(true);
    },
  }));
  for (const count of [8])
    defineBenchmark(
      {
        id: `providers/theme/override/${mode}/${count}`,
        dimensions: ['Theme tokens', `${mode}/稀疏覆盖`, count ? `${count}色` : '保留默认palette'],
      },
      () => {
        const overrides: ThemeTokenOverrides = {
          tokens: {
            color: { status: { error: '#ff0000' } },
            ...(count
              ? {
                  palette: {
                    categorical: [
                      '#000000',
                      ...Array.from({ length: count - 1 }, (_, index) => `hsl(${index * 5}, 50%, 50%)` as const),
                    ],
                  },
                }
              : {}),
          },
        };
        const preset = getDefaultCoreThemeTokens(mode);
        return {
          run: () => resolveCoreThemeTokens(mode, overrides),
          verify: result => {
            expect(result.color.status).toEqual({ ...preset.color.status, error: '#ff0000' });
            expect(result.palette.categorical).toEqual(
              overrides.tokens?.palette?.categorical ?? preset.palette.categorical,
            );
            expect(Object.isFrozen(result.color.status)).toBe(true);
            expect(Object.isFrozen(result.palette.categorical)).toBe(true);
          },
        };
      },
    );
}
