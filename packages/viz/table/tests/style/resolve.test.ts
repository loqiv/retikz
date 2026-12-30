import { DEFAULT_CANONICAL_THEME, getDefaultCoreThemeTokens, ThemeMode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import {
  defineTableTheme,
  cloneTableBaselineDefaults,
  mergeTableDefaults,
  resolveTableThemeDefaults,
  RetikzTableErrorCode,
  TableDefaultsSchema,
} from '../../src';

const lightTheme = {
  mode: ThemeMode.Light,
  tokens: getDefaultCoreThemeTokens(ThemeMode.Light),
  defaults: DEFAULT_CANONICAL_THEME.defaults,
  classes: DEFAULT_CANONICAL_THEME.classes,
} as const;

describe('Table Source 默认解析结果', () => {
  it('默认为灯光基线，记录中性光源层', () => {
    const resolved = resolveTableThemeDefaults();

    expect(resolved.defaults).toMatchObject(cloneTableBaselineDefaults(ThemeMode.Light));
    expect(resolved.defaults.defaultVisual?.categorical).toEqual(lightTheme.tokens.palette.categorical);
    expect(resolved.layers).toMatchObject([
      {
        kind: 'neutral',
        path: '$default/light',
        defaults: { defaultVisual: { categorical: lightTheme.tokens.palette.categorical } },
      },
    ]);
    expect(resolved.layers).toHaveLength(1);
  });

  it('在分离输入的同时，通过正式组合并稀疏的 Source 默认值', () => {
    const categorical = ['pink', 'purple'];
    const patch = TableDefaultsSchema.parse({
      defaultCellStyle: {
        body: {
          background: { fill: '#f8fafc' },
          content: { defaults: { style: { color: '#123456' } } },
        },
      },
      defaultVisual: { categorical },
    });
    const resolved = mergeTableDefaults(cloneTableBaselineDefaults(ThemeMode.Light), patch);

    expect(resolved.defaultCellStyle?.body).toMatchObject({
      background: { fill: '#f8fafc' },
      content: { defaults: { style: { color: '#123456' } } },
    });
    expect(resolved.defaultCellStyle?.columnHeader?.content?.defaults?.style?.color).toBe('#71717a');
    expect(resolved.defaultVisual?.categorical).toEqual(['pink', 'purple']);

    categorical[0] = 'mutated';

    expect(resolved.defaultVisual?.categorical).toEqual(['pink', 'purple']);
  });

  it('自动替换同类边框并删除空清除的默认值', () => {
    const base = TableDefaultsSchema.parse({
      defaultCellStyle: {
        body: {
          background: { fill: '#ffffff', fillOpacity: 0.5 },
          content: {
            defaults: {
              style: { color: '#111111' },
              node: { layout: { padding: 2 }, style: { font: { family: 'serif', weight: 500 } } },
            },
          },
        },
      },
      layout: { borders: { horizontal: { kind: 'line', stroke: '#111111', width: 5 } } },
      defaultVisual: { categorical: ['red'], sequential: ['white', 'black'] },
    });
    const patch = TableDefaultsSchema.parse({
      defaultCellStyle: {
        body: {
          background: { fill: null, fillOpacity: 0 },
          content: {
            defaults: { style: { color: null }, node: { layout: { padding: 4 }, style: { font: { weight: null } } } },
          },
        },
      },
      layout: { borders: { horizontal: { kind: 'line', stroke: 'red' } } },
      defaultVisual: { categorical: null },
    });

    expect(mergeTableDefaults(base, patch)).toEqual({
      defaultCellStyle: {
        body: {
          background: { fillOpacity: 0 },
          content: { defaults: { node: { layout: { padding: 4 }, style: { font: { family: 'serif' } } } } },
        },
      },
      layout: { borders: { horizontal: { kind: 'line', stroke: 'red' } } },
      defaultVisual: { sequential: ['white', 'black'] },
    });
  });

  it('接受空的 defaultTable 及空嵌套默认组作为无操作补丁', () => {
    const baseline = cloneTableBaselineDefaults(ThemeMode.Light);

    for (const emptyPatch of [
      {},
      { defaultCellStyle: {} },
      { defaultCellStyle: { body: {} } },
      { defaultCellStyle: { body: { background: {} } } },
      { layout: {} },
      { layout: { borders: {} } },
      { defaultVisual: {} },
    ]) {
      const parsed = TableDefaultsSchema.parse(emptyPatch);
      expect(parsed).toEqual(emptyPatch);
      expect(mergeTableDefaults(baseline, parsed)).toEqual(baseline);
    }
  });

  it('将同名样式定义解析为 Source 默认图层', () => {
    const brand = defineTableTheme({
      name: 'brand',
      resolve: theme => ({
        defaults: {
          defaultCellStyle: {
            body: {
              content: { defaults: { style: { color: theme.mode === ThemeMode.Light ? '#123456' : '#abcdef' } } },
            },
          },
          defaultVisual: { sequential: ['orange', 'purple'] },
        },
      }),
    });
    const theme = {
      ...lightTheme,
      name: 'brand',
      tokens: { ...lightTheme.tokens, palette: { ...lightTheme.tokens.palette, categorical: ['red'] as const } },
    } as const;

    const resolved = resolveTableThemeDefaults(theme, [brand]);

    expect(resolved.defaults.defaultCellStyle?.body?.content?.defaults?.style?.color).toBe('#123456');
    expect(resolved.defaults.defaultCellStyle?.body?.background?.fill).toBe('#ffffff');
    expect(resolved.defaults.defaultVisual?.categorical).toEqual(['red']);
    expect(resolved.defaults.defaultVisual?.sequential).toEqual(['orange', 'purple']);
    expect(resolved.layers.map(layer => ({ kind: layer.kind, path: layer.path }))).toEqual([
      { kind: 'neutral', path: '$default/light' },
      { kind: 'style', path: '$style/brand/light' },
    ]);
    expect(() => resolveTableThemeDefaults(theme)).toThrow(/Table theme 'brand'.*not registered/i);
    expect(() => resolveTableThemeDefaults(theme, [brand, brand])).toThrow(/already registered/i);
  });

  it('拒绝格式错误的 Source 默认值并保留样式回调原因', () => {
    expect(() => TableDefaultsSchema.parse({ unknown: true })).toThrow(/unknown/i);

    const cause = new Error('custom Table style failed');
    const definition = defineTableTheme({
      name: 'throwing-style',
      resolve: () => {
        throw cause;
      },
    });

    expect(() => resolveTableThemeDefaults({ ...lightTheme, name: definition.name }, [definition])).toThrowError(
      expect.objectContaining({
        code: RetikzTableErrorCode.ThemeInvalid,
        details: expect.objectContaining({ providerKey: definition.name }),
        cause,
      }),
    );
  });
});
