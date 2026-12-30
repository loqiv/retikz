import type { CanonicalTheme } from '@retikz/core';
import { DEFAULT_CANONICAL_THEME, ThemeMode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { LinkThemeDefinition } from '../src/_link';
import {
  LinkDefaultsSchema,
  getDefaultLinkTheme,
  resolveLinkDefinitionOptions,
  resolveLinkTheme,
  resolveLinkThemeRegistry,
} from '../src/_link';
import { RetikzLinkError, RetikzLinkErrorCode } from '../src/errors';

const themeWith = (overrides: Partial<CanonicalTheme>): CanonicalTheme => ({
  ...DEFAULT_CANONICAL_THEME,
  ...overrides,
});

const registryOf = (...definitions: ReadonlyArray<LinkThemeDefinition>): ReadonlyMap<string, LinkThemeDefinition> =>
  resolveLinkThemeRegistry(definitions);

describe('Diagram 主题 Definition 和注册表', () => {
  it('将 Definition 选项解析到共享只读样式注册表中', () => {
    const definition = {
      name: 'brand',
      resolve: () => ({ presentation: { title: { style: { textColor: '#123456' } } } }),
    } satisfies LinkThemeDefinition;

    const resolved = resolveLinkDefinitionOptions({ linkThemeDefinitions: [definition] });

    expect(resolved.linkThemeDefinitions).toBeInstanceOf(Map);
    expect(resolved.linkThemeDefinitions.get('brand')).toBe(definition);
    expect(resolveLinkDefinitionOptions().linkThemeDefinitions.size).toBe(0);
  });

  it('使用 Diagram 拥有的诊断拒绝重复的 Definition 名称', () => {
    const first = {
      name: 'brand',
      resolve: () => ({ presentation: { title: { style: { opacity: 1 } } } }),
    } satisfies LinkThemeDefinition;
    const second = {
      name: 'brand',
      resolve: () => ({ presentation: { description: { style: { opacity: 1 } } } }),
    } satisfies LinkThemeDefinition;

    for (const run of [
      () => resolveLinkThemeRegistry([first, second]),
      () => resolveLinkThemeRegistry([first, first]),
    ]) {
      try {
        run();

        expect.unreachable('Expected a Diagram registry error');
      } catch (error) {
        if (!(error instanceof RetikzLinkError)) throw error;

        expect(error.details).toMatchObject({ capability: 'link-theme' });

        expect(error.code).toBe(RetikzLinkErrorCode.ProviderDefinitionDuplicate);
        expect(error.details).toMatchObject({ key: 'brand', availableKeys: ['brand'] });
      }
    }
  });
});

describe('Diagram 中性主题', () => {
  it('解析精确的光基线并保持未指定的字段不存在', () => {
    const neutral = getDefaultLinkTheme(themeWith({ mode: ThemeMode.Light }));

    expect(neutral).toEqual({
      frame: {
        padding: 16,
        titleDescriptionGap: 6,
        headingMainGap: 16,
        drawingLegendGap: 16,
        cornerRadius: 0,
      },
      presentation: {
        title: {
          style: { textColor: '#000000', opacity: 1, font: { size: 18, weight: 600 } },
          layout: { textAlign: 'start', lineHeight: 22 },
        },
        description: {
          style: {
            textColor: DEFAULT_CANONICAL_THEME.tokens.color.foreground.muted,
            opacity: 1,
            font: { size: 14, weight: 400 },
          },
          layout: { textAlign: 'start', lineHeight: 20 },
        },
      },
    });
    expect(neutral.frame).not.toHaveProperty('background');
    expect(neutral.frame).not.toHaveProperty('border');
    expect(neutral.presentation?.title?.style?.font).not.toHaveProperty('family');
    expect(neutral.presentation?.title?.style?.font).not.toHaveProperty('style');
    expect(neutral.presentation?.title?.layout).not.toHaveProperty('maxTextWidth');
  });

  it('解析确切的深色标题和当前的 Core 弱化前景色', () => {
    const theme = themeWith({
      mode: ThemeMode.Dark,
      tokens: {
        ...DEFAULT_CANONICAL_THEME.tokens,
        color: {
          ...DEFAULT_CANONICAL_THEME.tokens.color,
          foreground: { ...DEFAULT_CANONICAL_THEME.tokens.color.foreground, muted: '#94a3b8' },
        },
      },
    });

    const neutral = getDefaultLinkTheme(theme);

    expect(neutral.presentation?.title?.style?.textColor).toBe('#ffffff');
    expect(neutral.presentation?.description?.style?.textColor).toBe('#94a3b8');
    expect(neutral.presentation?.description?.style?.font).not.toHaveProperty('family');
    expect(neutral.presentation?.description?.style?.font).not.toHaveProperty('style');
    expect(neutral.presentation?.description?.layout).not.toHaveProperty('maxTextWidth');
  });
});

describe('Diagram 主题级联', () => {
  it('应用命名默认值，然后应用作者默认值并进行整个字体替换', () => {
    const definition = {
      name: 'brand',
      resolve: theme => ({
        frame: {
          padding: { left: 20 },
          background: { fill: theme.tokens.color.foreground.muted },
          border: { stroke: '#64748b', strokeWidth: 1 },
        },
        presentation: {
          title: { style: { textColor: '#1d4ed8', font: { family: 'Inter', weight: 700, style: 'italic' } } },
        },
      }),
    } satisfies LinkThemeDefinition;
    const inline = LinkDefaultsSchema.parse({
      frame: {
        background: { fill: '#f8fafc', opacity: { fill: 0.8 } },
        border: { strokeWidth: 3 },
      },
      presentation: { title: { style: { opacity: 0.75, font: { size: 24, style: 'normal' } } } },
    });

    const resolved = resolveLinkTheme(themeWith({ name: 'brand' }), registryOf(definition), inline);

    expect(resolved.frame.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 20 });
    expect(resolved.frame.background).toEqual({ fill: '#f8fafc', opacity: { fill: 0.8 } });
    expect(resolved.frame.border).toEqual({ strokeWidth: 3 });
    expect(resolved.presentation.title).toMatchObject({
      textColor: '#1d4ed8',
      opacity: 0.75,
      font: { size: 24, style: 'normal' },
    });
  });

  it('忽略空和 undefined 的作者组，而不丢弃指定的默认值', () => {
    const definition = {
      name: 'paper',
      resolve: () => ({
        frame: { padding: 12 },
        presentation: { title: { style: { font: { family: 'serif', size: 24 } } } },
      }),
    } satisfies LinkThemeDefinition;
    const theme = themeWith({ name: 'paper' });
    const baseline = resolveLinkTheme(theme, registryOf(definition));
    const empty = resolveLinkTheme(theme, registryOf(definition), {
      frame: { padding: undefined },
      presentation: { title: { style: { font: {}, opacity: undefined }, layout: {} } },
    });

    expect(empty).toEqual(baseline);
  });

  it('当有效的 Core 样式缺少同名的 Diagram Definition 时失败', () => {
    try {
      resolveLinkTheme(themeWith({ name: 'missing' }), registryOf());

      expect.unreachable('Expected missing Diagram style failure');
    } catch (error) {
      if (!(error instanceof RetikzLinkError)) throw error;

      expect(error.code).toBe(RetikzLinkErrorCode.ProviderDefinitionNotRegistered);
      expect(error.details).toMatchObject({
        capability: 'link-theme',
        key: 'missing',
        availableKeys: [],
      });
    }
  });

  it('保留回调异常作为 Diagram 错误的原因', () => {
    const cause = new Error('external callback failed');
    const definition = {
      name: 'broken',
      resolve: () => {
        throw cause;
      },
    } satisfies LinkThemeDefinition;

    try {
      resolveLinkTheme(themeWith({ name: 'broken' }), registryOf(definition));

      expect.unreachable('Expected callback failure');
    } catch (error) {
      if (!(error instanceof RetikzLinkError)) throw error;

      expect(error.code).toBe(RetikzLinkErrorCode.ProviderDefinitionCallbackFailed);
      expect(error.cause).toBe(cause);
    }
  });

  it('接受空 Definition 默认值作为无操作', () => {
    const definition = { name: 'empty', resolve: () => ({}) } satisfies LinkThemeDefinition;

    expect(resolveLinkTheme(themeWith({ name: 'empty' }), registryOf(definition))).toEqual(
      resolveLinkTheme(themeWith({}), registryOf()),
    );
  });
});
