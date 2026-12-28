import { describe, expect, it } from 'vitest';

import { defineTheme } from '../../src/contract';
import { RetikzCoreErrorCode } from '../../src/error';
import { getDefaultCoreThemeTokens, resolveThemeRegistry } from '../../src/providers/theme';
import { DEFAULT_CANONICAL_THEME, resolveTheme } from '../../src/resolve/theme';
import { SceneSchema, ScopeSchema, ThemeSchema } from '../../src/schemas';
import { ThemeMode } from '../../src/shared';

describe('ADR-005 主题结构与 7 域 Token 解析', () => {
  it('T05-01：省略 theme 时返回冻结的 light 基线及完整 7 域 Token', () => {
    const resolved = resolveTheme(undefined);
    expect(resolved).toBe(DEFAULT_CANONICAL_THEME);
    expect(resolved.mode).toBe(ThemeMode.Light);
    expect(resolved.name).toBeUndefined();
    expect(Object.isFrozen(resolved)).toBe(true);
    expect(Object.isFrozen(resolved.tokens)).toBe(true);
    expect(Object.isFrozen(resolved.tokens.color.foreground)).toBe(true);
    expect(Object.isFrozen(resolved.tokens.palette.categorical)).toBe(true);

    expect(resolved.tokens.font.size).toBe(16);
    expect(resolved.tokens.font.lineHeight).toBe(1.2);
    expect(resolved.tokens.spacing).toEqual({ base: 4, xs: 2, sm: 4, md: 8, lg: 12, xl: 16 });
    expect(resolved.tokens.radius).toEqual({ base: 6, none: 0, sm: 3, md: 6, lg: 9, full: 9999 });
    expect(resolved.tokens.stroke).toEqual({ base: 1.5, thin: 0.75, normal: 1.5, thick: 2.25 });
    expect(resolved.tokens.palette.categorical).toHaveLength(16);
    expect(resolved.tokens.palette.sequential).toHaveLength(5);
    expect(resolved.tokens.palette.diverging).toHaveLength(5);
    expect(Object.keys(resolved.tokens.shadow).sort()).toEqual(['2xl', 'lg', 'md', 'sm', 'xl']);
  });

  it('T05-02：IRScope.theme 已彻底移除，ScopeSchema 与 SceneSchema 入口拒绝', () => {
    expect(ScopeSchema.safeParse({ type: 'scope', theme: { mode: 'dark' }, children: [] }).success).toBe(false);
    expect(
      SceneSchema.safeParse({
        version: 1,
        type: 'scene',
        children: [{ type: 'scope', theme: { mode: 'dark' }, children: [] }],
      }).success,
    ).toBe(false);
  });

  it('T05-03：IRThemeTokens 严格校验未知域/未知键/越界种子，并允许合法 custom 颜色与自定义色板', () => {
    expect(ThemeSchema.safeParse({ tokens: { colro: {} } }).success).toBe(false);
    expect(ThemeSchema.safeParse({ tokens: { color: { foreground: { foo: '#000' } } } }).success).toBe(false);
    expect(ThemeSchema.safeParse({ tokens: { spacing: 0 } }).success).toBe(false);
    expect(ThemeSchema.safeParse({ tokens: { radius: -1 } }).success).toBe(false);
    expect(ThemeSchema.safeParse({ tokens: { stroke: 0 } }).success).toBe(false);
    expect(ThemeSchema.safeParse({ tokens: { font: { size: 0 } } }).success).toBe(false);
    expect(ThemeSchema.safeParse({ tokens: { font: { lineHeight: 0 } } }).success).toBe(false);
    expect(ThemeSchema.safeParse({ tokens: { palette: { sequential: ['#fff'] } } }).success).toBe(false);
    expect(ThemeSchema.safeParse({ tokens: { palette: { diverging: ['#fff'] } } }).success).toBe(false);
    expect(ThemeSchema.safeParse({ tokens: { color: { custom: { 'bad.key': '#fff' } } } }).success).toBe(false);
    expect(ThemeSchema.safeParse({ tokens: { palette: { 'bad key': ['#fff'] } } }).success).toBe(false);
    expect(ThemeSchema.safeParse({ tokens: { palette: { empty: [] } } }).success).toBe(false);

    const parsed = ThemeSchema.parse({
      mode: 'light',
      tokens: {
        color: { custom: { brand: '#ff5500' } },
        palette: { heat: ['#fef0d9', '#fdcc8a', '#fc8d59'] },
      },
    });
    const resolved = resolveTheme(parsed);
    expect(resolved.tokens.color.custom.brand).toBe('#ff5500');
    expect(resolved.tokens.palette.heat).toEqual(['#fef0d9', '#fdcc8a', '#fc8d59']);
    expect(Object.isFrozen(resolved.tokens.palette.heat)).toBe(true);
  });

  it('T05-04：light 模式下不应用 dark 块，但 dark 块仍在 Schema 入口严格校验', () => {
    expect(ThemeSchema.safeParse({ mode: 'light', tokens: { radius: 4 }, dark: { radius: -1 } }).success).toBe(false);

    const resolved = resolveTheme({
      mode: ThemeMode.Light,
      tokens: { radius: 4, color: { emphasis: { primary: '#111111' } } },
      dark: { radius: 10, color: { emphasis: { primary: '#eeeeee' } } },
    });
    expect(resolved.tokens.radius.base).toBe(4);
    expect(resolved.tokens.color.emphasis.primary).toBe('#111111');
  });

  it('T05-05：CSS :root / .dark 同构 6 层层叠与 palette 整体替换、color 逐键合并', () => {
    const external = defineTheme({
      name: 'corporate',
      resolve: () => ({
        tokens: {
          color: {
            foreground: { primary: '#101010', secondary: '#202020' },
            emphasis: { primary: '#0055aa', accent: '#aa5500' },
            custom: { brand: '#123456' },
          },
          palette: { categorical: ['#111111', '#222222'] },
          spacing: 6,
          shadow: { md: { offsetX: 0, offsetY: 5, blur: 10, color: '$color.custom.brand', opacity: 0.3 } },
        },
        dark: {
          color: {
            foreground: { primary: '#f0f0f0' },
            emphasis: { accent: '#ffaa00' },
            custom: { brand: '#654321' },
          },
        },
      }),
    });

    const registry = new Map([[external.name, external]]);
    const resolved = resolveTheme(
      {
        name: 'corporate',
        mode: ThemeMode.Dark,
        tokens: {
          color: {
            foreground: { secondary: '#cccccc' },
            emphasis: { primary: '#3399ff' },
          },
        },
        dark: {
          color: {
            emphasis: { primary: '#66ccff' },
          },
          spacing: 8,
        },
      },
      ['theme'],
      registry,
    );

    // 内联 dark > 内联 tokens > 外部 dark > 外部 tokens > 内置 dark > 内置 tokens
    expect(resolved.name).toBe('corporate');
    expect(resolved.mode).toBe(ThemeMode.Dark);
    expect(resolved.tokens.color.emphasis.primary).toBe('#66ccff'); // 内联 dark 覆盖内联 tokens
    expect(resolved.tokens.color.foreground.secondary).toBe('#cccccc'); // 内联 tokens 覆盖外部 tokens
    expect(resolved.tokens.color.foreground.primary).toBe('#f0f0f0'); // 外部 dark 覆盖外部 tokens
    expect(resolved.tokens.color.emphasis.accent).toBe('#ffaa00'); // 外部 dark 覆盖外部 tokens
    expect(resolved.tokens.color.status.error).toBe(getDefaultCoreThemeTokens('dark').color.status.error); // 内置 dark
    expect(resolved.tokens.color.custom.brand).toBe('#654321'); // 外部 dark 覆盖外部 tokens
    expect(resolved.tokens.palette.categorical).toEqual(['#111111', '#222222']); // 整体替换
    expect(resolved.tokens.spacing.base).toBe(8); // 内联 dark 覆盖外部 tokens
    // 阴影内颜色在全层合并后解析，命中外部 dark 覆写后的 custom.brand
    expect(resolved.tokens.shadow.md).toEqual({
      offsetX: 0,
      offsetY: 5,
      blur: 10,
      color: '#654321',
      opacity: 0.3,
    });
  });

  it('T05-06：spacing / radius / stroke 标量 Seed 正确推导离散档位（含 radius = 0）', () => {
    const resolved = resolveTheme({
      tokens: { spacing: 5, radius: 0, stroke: 2 },
    });
    expect(resolved.tokens.spacing).toEqual({ base: 5, xs: 2.5, sm: 5, md: 10, lg: 15, xl: 20 });
    expect(resolved.tokens.radius).toEqual({ base: 0, none: 0, sm: 0, md: 0, lg: 0, full: 9999 });
    expect(resolved.tokens.stroke).toEqual({ base: 2, thin: 1, normal: 2, thick: 3 });
  });

  it('T05-07：未注册主题名称 fail-loud 并列出已注册主题与精确 fieldPath', () => {
    expect(() => resolveTheme({ name: 'missing' }, ['theme'])).toThrow(
      "Theme name 'missing' is not registered at 'theme'.",
    );

    const alpha = defineTheme({ name: 'alpha', resolve: () => ({}) });
    const zebra = defineTheme({ name: 'zebra', resolve: () => ({}) });
    const registry = new Map([
      [zebra.name, zebra],
      [alpha.name, alpha],
    ]);

    expect(() => resolveTheme({ name: 'missing' }, ['theme'], registry)).toThrowError(
      expect.objectContaining({
        code: RetikzCoreErrorCode.Resolve,
        message: "Theme name 'missing' is not registered at 'theme'. Registered themes: alpha, zebra.",
        details: expect.objectContaining({
          fieldPath: ['theme'],
          name: 'missing',
          available: ['alpha', 'zebra'],
        }),
      }),
    );
  });

  it('包装外部主题回调异常而不吞掉原始 cause', () => {
    const cause = new Error('custom Theme failed');
    const broken = defineTheme({
      name: 'throwing',
      resolve: () => {
        throw cause;
      },
    });

    expect(() => resolveTheme({ name: 'throwing' }, ['theme'], new Map([[broken.name, broken]]))).toThrowError(
      expect.objectContaining({
        code: RetikzCoreErrorCode.Resolve,
        cause,
        details: expect.objectContaining({ fieldPath: ['theme'], name: 'throwing' }),
      }),
    );
  });

  it('T06-06：tokens 内颜色别名在 6 层合并后统一展开，并检测循环与悬空引用', () => {
    // 合法别名：tokens 中指向 emphasis.primary，dark 中覆盖 emphasis.primary，展开结果应跟随 dark
    const aliased = resolveTheme({
      mode: ThemeMode.Dark,
      tokens: {
        color: {
          custom: { link: '$color.emphasis.primary', linkHover: '$color.custom.link' },
        },
      },
      dark: {
        color: {
          emphasis: { primary: '#99ccff' },
        },
      },
    });
    expect(aliased.tokens.color.custom.link).toBe('#99ccff');
    expect(aliased.tokens.color.custom.linkHover).toBe('#99ccff');

    // 循环引用 fail-loud 并指出环路径
    expect(() =>
      resolveTheme({
        tokens: {
          color: {
            custom: { a: '$color.custom.b', b: '$color.custom.a' },
          },
        },
      }),
    ).toThrowError(
      expect.objectContaining({
        code: RetikzCoreErrorCode.Resolve,
        message: expect.stringMatching(/Cyclic theme color token alias.*\$color\.custom\.a.*\$color\.custom\.b/),
        details: expect.objectContaining({
          fieldPath: ['theme', 'tokens', 'color', 'custom', 'b'],
          cycle: ['$color.custom.a', '$color.custom.b', '$color.custom.a'],
        }),
      }),
    );

    // 悬空别名 fail-loud
    expect(() =>
      resolveTheme({
        tokens: {
          color: {
            custom: { ghost: '$color.custom.missing' },
          },
        },
      }),
    ).toThrowError(
      expect.objectContaining({
        code: RetikzCoreErrorCode.Resolve,
        message: expect.stringMatching(/Invalid color token '\$color\.custom\.missing'/),
        details: expect.objectContaining({
          fieldPath: ['theme', 'tokens', 'color', 'custom', 'ghost'],
        }),
      }),
    );

    // dark 层触发的悬空别名精确指向 theme.dark.*
    expect(() =>
      resolveTheme({
        mode: ThemeMode.Dark,
        dark: {
          color: {
            custom: { ghost: '$color.custom.missing' },
          },
        },
      }),
    ).toThrowError(
      expect.objectContaining({
        code: RetikzCoreErrorCode.Resolve,
        details: expect.objectContaining({
          fieldPath: ['theme', 'dark', 'color', 'custom', 'ghost'],
        }),
      }),
    );

    // 非法色板引用格式（空索引/多余段）在直接调用 resolveTheme 时 fail-loud
    for (const malformed of ['$palette.categorical.', '$palette.categorical.0.extra'] as const) {
      expect(() =>
        resolveTheme({
          tokens: { color: { custom: { bad: malformed as unknown as '$palette.categorical.0' } } },
        }),
      ).toThrowError(expect.objectContaining({ code: RetikzCoreErrorCode.Resolve }));
    }
  });

  it('T05-04 补充：外部 ThemeDefinition 在 mode: light 下返回非法 dark 结构时同样立即报错', () => {
    const brokenDark = defineTheme({
      name: 'broken-dark',
      resolve: () => ({
        tokens: { spacing: 4 },
        dark: { spacing: -2 },
      }),
    });
    const registry = resolveThemeRegistry([brokenDark]);
    expect(() => resolveTheme({ name: 'broken-dark', mode: ThemeMode.Light }, ['theme'], registry)).toThrowError(
      expect.objectContaining({ code: RetikzCoreErrorCode.Contract }),
    );
  });

  it('默认暗色主题缓存为同一引用单例', () => {
    expect(resolveTheme({ mode: ThemeMode.Dark })).toBe(resolveTheme({ mode: ThemeMode.Dark }));
  });
});
