import { describe, expect, it } from 'vitest';
import { literal, toJSONSchema } from 'zod';

import type { Transform } from '../../src';
import {
  DEFAULT_CANONICAL_THEME,
  PathBaseSchema,
  RetikzCoreErrorCode,
  compileNode,
  compilePath,
  composeScopeTransform,
  createBoundaryStore,
  createClipRegistry,
  createPaintRegistry,
  createPathTargetResolver,
  createPositionEvaluateContext,
  definePath,
  fallbackMeasurer,
  resolveAnimations,
  resolveArrowRegistry,
  resolveBoundaryRegistry,
  resolveMarkRegistry,
  resolveNode,
  resolvePath,
  resolvePathRegistry,
  resolvePatternRegistry,
  resolveRadiusToken,
  resolveScopeInheritance,
  resolveShapeRegistry,
  resolveSpacingToken,
  resolveStrokeToken,
  resolveTheme,
  ThemeMode,
} from '../../src';
import type { IRNode, IRPathBase, IRScene, IRScope, PathLayoutPart } from '../../src';
import { NodeSchema, PathSchema, SceneSchema, ShadowValueSchema } from '../../src/schemas';
import { KeyframeSchema } from '../../src/schemas/scene/animation';

const shapeRegistry = resolveShapeRegistry();
const boundaryRegistry = resolveBoundaryRegistry();
const pathRegistry = resolvePathRegistry();
const arrowRegistry = resolveArrowRegistry();
const markRegistry = resolveMarkRegistry(undefined, arrowRegistry);
const patternRegistry = resolvePatternRegistry();

const resolveTestNode = (
  input: IRNode,
  options: {
    theme?: ReturnType<typeof resolveTheme>;
    scopeDefaults?: ReturnType<typeof resolveScopeInheritance>['defaults'];
    rootFontSize?: number;
  } = {},
) => {
  const theme = options.theme ?? DEFAULT_CANONICAL_THEME;
  return resolveNode(input, {
    nodeDistance: 24,
    rootFontSize: options.rootFontSize ?? theme.tokens.font.size,
    isInlineMathEnabled: false,
    scopeDefaults: options.scopeDefaults ?? {},
    theme,
    shapeRegistry,
    boundaryRegistry,
    patternRegistry,
    round: Math.round,
    irPath: ['children', 0],
    warn: () => {},
  });
};

const compileTestNode = (
  input: IRNode,
  options: {
    theme?: ReturnType<typeof resolveTheme>;
    scopeDefaults?: ReturnType<typeof resolveScopeInheritance>['defaults'];
    rootFontSize?: number;
  } = {},
) => {
  const canon = resolveTestNode(input, options);
  const paintRegistry = createPaintRegistry(Math.round);
  const clipRegistry = createClipRegistry(Math.round);
  const boundaryStore = createBoundaryStore();
  const positionContext = createPositionEvaluateContext({
    nodeDistance: 24,
    boundaryStore,
    transformChain: [],
    lookupReference: () => undefined,
  });
  const compiled = compileNode(canon, {
    positionContext,
    measureText: fallbackMeasurer,
    registerPaint: paintRegistry.register,
    registerClipPath: clipRegistry.registerPath,
    round: Math.round,
    irPath: ['children', 0],
    warn: () => {},
  });
  return { canon, compiled, paints: paintRegistry.getResources() };
};

const resolveTestPath = (
  input: IRPathBase,
  options: {
    theme?: ReturnType<typeof resolveTheme>;
    scopeDefaults?: ReturnType<typeof resolveScopeInheritance>['defaults'];
  } = {},
) => {
  const theme = options.theme ?? DEFAULT_CANONICAL_THEME;
  return resolvePath(input, {
    rootFontSize: theme.tokens.font.size,
    isInlineMathEnabled: false,
    scopeDefaults: options.scopeDefaults,
    theme,
    pathRegistry,
    arrowRegistry,
    markRegistry,
    patternRegistry,
    round: Math.round,
    irPath: ['children', 0],
  });
};

describe('ADR-006 Token 引用语法、Schema 校验与全链路解析', () => {
  it('T06-01 & T06-02：6 类原语在 Node / Path / 嵌套结构 / 绘制资源 / 动画全链路正确物化', () => {
    const theme = resolveTheme({
      mode: 'dark',
      tokens: {
        color: { custom: { brand: '#22aa88' } },
        palette: { heat: ['#fef0d9', '#fdcc8a', '#fc8d59'] },
        spacing: 5,
        radius: 8,
        stroke: 2,
        font: { mono: 'JetBrains Mono', size: 18, lineHeight: 1.5 },
      },
    });

    const node = NodeSchema.parse({
      type: 'node',
      id: 'card',
      position: [0, 0],
      shape: { type: 'rectangle', params: { cornerRadius: '$radius.lg' } },
      boundary: { type: 'diamond', params: { cornerRadius: '$radius.sm' } },
      layout: { padding: { x: '$spacing.lg', y: '$spacing.sm' }, margin: '$spacing.xs' },
      style: {
        fill: {
          kind: 'linearGradient',
          stops: [
            { offset: 0, color: '$color.custom.brand' },
            { offset: 1, color: '$palette.heat.2' },
          ],
        },
        stroke: '$color.foreground.muted',
        strokeWidth: '$stroke.thick',
        textColor: '$color.foreground.primary',
        font: { family: '$font.mono', size: 'lg' },
        shadow: '$shadow.md',
      },
      text: [{ segments: [{ text: 'Hello', fill: '$color.emphasis.accent', font: { family: '$font.sans' } }] }],
      label: {
        text: 'Pin',
        placement: 'outside',
        textColor: '$color.status.warning',
        pin: { stroke: '$color.foreground.subtle', strokeWidth: '$stroke.thin', shadow: '$shadow.sm' },
      },
      animations: [
        {
          property: 'stroke',
          duration: 300,
          keyframes: [
            { at: 0, value: '$color.emphasis.primary' },
            { at: 1, value: '$palette.categorical.0' },
          ],
        },
        {
          property: 'strokeWidth',
          duration: 300,
          keyframes: [
            { at: 0, value: '$stroke.thin' },
            { at: 1, value: '$stroke.thick' },
          ],
        },
      ],
    });

    const { canon, paints } = compileTestNode(node, { theme });

    expect(canon.shape.params).toMatchObject({ cornerRadius: 12 }); // radius.lg = 8 * 1.5
    expect(canon.boundary.params).toMatchObject({ cornerRadius: 4 }); // radius.sm = 8 * 0.5
    expect(canon.layout.padding).toEqual({ top: 5, right: 15, bottom: 5, left: 15 }); // spacing sm=5, lg=15
    expect(canon.layout.margin).toEqual({ top: 2.5, right: 2.5, bottom: 2.5, left: 2.5 }); // spacing xs=2.5
    expect(canon.style.stroke).toBe(theme.tokens.color.foreground.muted);
    expect(canon.style.strokeWidth).toBe(3); // stroke.thick = 2 * 1.5
    expect(canon.style.shadow).toEqual(theme.tokens.shadow.md);
    expect(canon.text?.font.family).toBe('JetBrains Mono');
    expect(canon.text?.font.size).toBeCloseTo(18 * 1.125); // lg = 1.125 * font.size
    expect(canon.text?.lineHeight).toBeCloseTo(18 * 1.125 * 1.5);
    expect(canon.text?.color).toBe(theme.tokens.color.foreground.primary);
    expect(canon.text?.lines[0].segments[0]).toMatchObject({
      fill: theme.tokens.color.emphasis.accent,
      font: expect.objectContaining({ family: theme.tokens.font.sans }),
    });
    expect(canon.labels[0].text.color).toBe(theme.tokens.color.status.warning);
    expect(canon.labels[0].pin).toMatchObject({
      stroke: theme.tokens.color.foreground.subtle,
      strokeWidth: 1,
      shadow: theme.tokens.shadow.sm,
    });
    expect(paints[0]).toMatchObject({
      kind: 'paint',
      spec: {
        kind: 'linearGradient',
        stops: [
          { offset: 0, color: '#22aa88' },
          { offset: 1, color: '#fc8d59' },
        ],
      },
    });
    expect(canon.animations[0].keyframes.map(k => k.value)).toEqual([
      theme.tokens.color.emphasis.primary,
      theme.tokens.palette.categorical[0],
    ]);
    expect(canon.animations[1].keyframes.map(k => k.value)).toEqual([1, 3]);

    // Path：cornerRadius、rectangle 步骤圆角、pattern 颜色/线宽/背景、arrow、mark、label 全部物化
    const path = PathSchema.parse({
      type: 'path',
      cornerRadius: '$radius.md',
      style: {
        fill: {
          kind: 'pattern',
          shape: 'grid',
          color: '$color.foreground.muted',
          background: '$color.background.subtle',
          strokeWidth: '$stroke.thin',
          shadow: '$shadow.sm',
        },
        stroke: '$color.emphasis.primary',
        strokeWidth: '$stroke.normal',
        shadow: { offsetX: 0, offsetY: 4, color: '$color.foreground.primary' },
      },
      arrow: { end: { stroke: '$color.status.error', strokeWidth: '$stroke.thin', shadow: '$shadow.sm' } },
      marks: [
        {
          position: 0.5,
          fill: '$color.status.success',
          stroke: '$color.foreground.primary',
          strokeWidth: '$stroke.thin',
        },
      ],
      children: [{ type: 'step', kind: 'rectangle', from: [0, 0], to: [40, 20], cornerRadius: '$radius.sm' }],
    });

    const pathRes = resolveTestPath(path, { theme });
    expect(pathRes.canonicalPath.cornerRadius).toBe(8);
    expect(pathRes.canonicalPath.strokeWidth).toBe(2);
    expect(pathRes.canonicalPath.shadow).toEqual({
      offsetX: 0,
      offsetY: 4,
      color: theme.tokens.color.foreground.primary,
    });
    expect(pathRes.canonicalPath.children?.[0]).toMatchObject({ kind: 'rectangle', cornerRadius: 4 });
    expect(pathRes.canonicalPath.fill).toMatchObject({
      spec: {
        kind: 'pattern',
        color: theme.tokens.color.foreground.muted,
        background: theme.tokens.color.background.subtle,
        strokeWidth: 1,
      },
      pattern: {
        style: {
          shadow: theme.tokens.shadow.sm,
        },
      },
    });

    // 确保 Path 端到端编译成功
    const paintRegistry = createPaintRegistry(Math.round);
    const clipRegistry = createClipRegistry(Math.round);
    const boundaryStore = createBoundaryStore();
    const resolvePositionContext = (chain: ReadonlyArray<Transform>) =>
      createPositionEvaluateContext({
        nodeDistance: 24,
        boundaryStore,
        transformChain: chain,
        lookupReference: () => undefined,
      });
    const compiledPath = compilePath(pathRes, {
      scopeChain: [],
      irPath: ['children', 0],
      scopeDefaults: {},
      theme,
      registries: { pathRegistry, arrowRegistry, markRegistry, patternRegistry },
      rootFontSize: theme.tokens.font.size,
      targetResolver: createPathTargetResolver(resolvePositionContext),
      boundaryStore,
      measureText: fallbackMeasurer,
      registerPaint: paintRegistry.register,
      registerClipPath: clipRegistry.registerPath,
      resources: () => ({ paints: paintRegistry.getResources(), clips: clipRegistry.getResources() }),
      resolveTransform: chain => composeScopeTransform(chain),
      round: Math.round,
      onWarn: () => {},
    });
    expect(compiledPath.emit?.primitives.length).toBeGreaterThan(0);
  });

  it('T06-03：排 $ 防误吞（含前导空白）、跨域拦截、旧裸预设拒绝、JSON Schema 可正常导出', () => {
    // 拼错的 $color 不被普通颜色吞掉，且给出 Did you mean 建议
    const typoColor = NodeSchema.safeParse({ type: 'node', style: { fill: '$color.foregroud.primary' } });
    expect(typoColor.success).toBe(false);
    if (!typoColor.success) {
      expect(typoColor.error.issues.some(i => i.message.includes('$color.foreground.primary'))).toBe(true);
    }

    // 前导空白绕过也被拒绝
    expect(NodeSchema.safeParse({ type: 'node', style: { fill: '  $color.typo' } }).success).toBe(false);
    expect(NodeSchema.safeParse({ type: 'node', style: { fill: '   ' } }).success).toBe(false);
    expect(NodeSchema.safeParse({ type: 'node', style: { font: { family: ' $font.comic' } } }).success).toBe(false);

    // 拼错 $font、跨域、旧裸阴影、负色板索引、算术表达式全部拒绝
    expect(NodeSchema.safeParse({ type: 'node', style: { font: { family: '$font.comic' } } }).success).toBe(false);
    expect(NodeSchema.safeParse({ type: 'node', layout: { padding: '$color.status.error' } }).success).toBe(false);
    expect(NodeSchema.safeParse({ type: 'node', layout: { padding: '$spacing*3' } }).success).toBe(false);
    expect(NodeSchema.safeParse({ type: 'node', style: { shadow: 'md' } }).success).toBe(false);
    expect(NodeSchema.safeParse({ type: 'node', style: { fill: '$palette.categorical.-1' } }).success).toBe(false);
    expect(NodeSchema.safeParse({ type: 'node', style: { fill: '$palette.categorical.01' } }).success).toBe(false);

    // JSON Schema 导出成功（与 CLI prepare.ts 参数一致）
    const jsonSchema = toJSONSchema(SceneSchema, { io: 'input', reused: 'ref' });
    expect(jsonSchema).toBeTypeOf('object');
    expect(JSON.stringify(jsonSchema)).toContain('$color.foreground.primary');
    expect(JSON.stringify(jsonSchema)).toContain('$shadow.md');
  });

  it('T06-04：TypeScript 静态类型防线校验（合法通过、非法拼写/跨域/旧裸预设 @ts-expect-error）', () => {
    const validScene: IRScene = {
      version: 1,
      type: 'scene',
      theme: {
        mode: 'dark',
        tokens: {
          color: { foreground: { primary: '#ffffff' }, custom: { brand: '$color.emphasis.primary' } },
          spacing: 4,
          radius: 6,
          stroke: 1.5,
          shadow: { md: 'none' },
        },
        dark: { color: { emphasis: { primary: '#60a5fa' } } },
      },
      children: [
        {
          type: 'node',
          shape: { type: 'rectangle', params: { cornerRadius: '$radius.md' } },
          layout: { padding: { x: '$spacing.lg', y: '$spacing.sm' } },
          style: {
            fill: '$color.background.surface',
            stroke: '$palette.categorical.0',
            strokeWidth: '$stroke.normal',
            textColor: 'contrast',
            font: { family: '$font.mono' },
            shadow: '$shadow.md',
          },
        },
      ],
    };
    expect(validScene.version).toBe(1);

    // @ts-expect-error 拼错内置颜色 Token
    const _badColor: IRNode = { type: 'node', style: { fill: '$color.typo' } };
    // @ts-expect-error 非法间距档位
    const _badSpacing: IRNode = { type: 'node', layout: { padding: '$spacing.xxl' } };
    // @ts-expect-error 跨域赋值：颜色 Token 不得用于 padding
    const _crossDomain: IRNode = { type: 'node', layout: { padding: '$color.status.error' } };
    // @ts-expect-error 旧裸阴影预设已移除
    const _legacyShadow: IRNode = { type: 'node', style: { shadow: 'md' } };
    // @ts-expect-error Scope.theme 已移除
    const _scopeTheme: IRScope = { type: 'scope', theme: { mode: 'dark' }, children: [] };
    expect([_badColor, _badSpacing, _crossDomain, _legacyShadow, _scopeTheme]).toHaveLength(5);
  });

  it('T06-05：动态缺失自定义色、未知色板名、越界索引给出精确 fieldPath、建议与可用键', () => {
    const theme = resolveTheme({
      tokens: {
        color: { custom: { brand: '#ff5500', surfaceAlt: '#eeeeee' } },
        palette: { heat: ['#fee8c8', '#fdbb84'] },
      },
    });

    // 自定义色拼写近似提示
    expect(() => resolveTestNode({ type: 'node', style: { fill: '$color.custom.brnad' } }, { theme })).toThrowError(
      expect.objectContaining({
        code: RetikzCoreErrorCode.Color,
        message: expect.stringMatching(/Did you mean '\$color\.custom\.brand'\?.*Available color tokens:/),
        details: expect.objectContaining({
          fieldPath: ['children', 0, 'style', 'fill'],
          token: '$color.custom.brnad',
        }),
      }),
    );

    // 未知色板名
    expect(() => resolveTestNode({ type: 'node', style: { fill: '$palette.haet.0' } }, { theme })).toThrowError(
      expect.objectContaining({
        code: RetikzCoreErrorCode.Color,
        message: expect.stringMatching(/Did you mean '\$palette\.heat\.0'\?.*Available palettes:/),
        details: expect.objectContaining({
          fieldPath: ['children', 0, 'style', 'fill'],
          token: '$palette.haet.0',
        }),
      }),
    );

    // 色板索引越界
    expect(() => resolveTestNode({ type: 'node', style: { fill: '$palette.heat.5' } }, { theme })).toThrowError(
      expect.objectContaining({
        code: RetikzCoreErrorCode.Color,
        message: expect.stringMatching(/out of range for '\$palette\.heat\.5'.*valid indices: 0\.\.1/),
        details: expect.objectContaining({
          fieldPath: ['children', 0, 'style', 'fill'],
          index: 5,
          length: 2,
        }),
      }),
    );
  });

  it('T06-07：多层 Scope.defaults 级联、$token 与字面量平权覆盖、reset 切断继承', () => {
    const theme = resolveTheme({ tokens: { spacing: 4, radius: 6 } });
    const outer = resolveScopeInheritance(
      {
        defaults: {
          node: {
            style: { fill: '$color.background.surface', strokeWidth: '$stroke.thick' },
            layout: { padding: '$spacing.lg' },
          },
        },
      },
      { theme, scopeDefaults: {}, defaults: theme.defaults },
    );
    const inner = resolveScopeInheritance(
      {
        defaults: {
          node: {
            style: { fill: '#ff0000' },
            layout: { padding: 10 },
          },
        },
      },
      outer,
    );
    const resetScope = resolveScopeInheritance({ defaults: { reset: ['node'] } }, inner);

    const nodeFromInner = resolveTestNode({ type: 'node' }, { theme, scopeDefaults: inner.defaults });
    expect(nodeFromInner.style.fill).toBe('#ff0000');
    expect(nodeFromInner.style.strokeWidth).toBe(2.25); // 继承自 outer $stroke.thick
    expect(nodeFromInner.layout.padding).toEqual({ top: 10, right: 10, bottom: 10, left: 10 });

    const nodeFromReset = resolveTestNode({ type: 'node' }, { theme, scopeDefaults: resetScope.defaults });
    expect(nodeFromReset.style.fill).toBe(theme.tokens.color.background.surface);
    expect(nodeFromReset.style.strokeWidth).toBe(theme.tokens.stroke.normal);
  });

  it('T06-08：上下文色权重基于 background.base 预合成并与 contrast 联动；半透明 background.base fail-loud', () => {
    const lightTheme = resolveTheme({ mode: 'light' });
    const darkTheme = resolveTheme({ mode: 'dark' });
    const customBackdropTheme = resolveTheme({
      mode: 'light',
      tokens: { color: { background: { base: '#111111' } } },
    });

    const nodeInput: IRNode = {
      type: 'node',
      text: 'Alert',
      style: { color: '$color.status.error', fill: 0.12, textColor: 'contrast' },
    };

    const lightNode = resolveTestNode(nodeInput, { theme: lightTheme });
    const darkNode = resolveTestNode(nodeInput, { theme: darkTheme });
    const customNode = resolveTestNode(nodeInput, { theme: customBackdropTheme });

    expect(lightNode.style.fill).not.toBe(darkNode.style.fill);
    expect(lightNode.text?.color).toBe('#000000'); // 浅底配黑字
    expect(darkNode.text?.color).toBe('#ffffff'); // 深底配白字
    expect(customNode.text?.color).toBe('#ffffff'); // 自定义深底同样配白字

    const translucentTheme = resolveTheme({
      tokens: { color: { background: { base: 'rgba(255, 255, 255, 0.5)' } } },
    });
    expect(() => resolveTestNode(nodeInput, { theme: translucentTheme })).toThrowError(
      expect.objectContaining({
        code: RetikzCoreErrorCode.Color,
        message: expect.stringMatching(/background\.base.*opaque/i),
        details: expect.objectContaining({
          backdrop: 'rgba(255, 255, 255, 0.5)',
          fieldPath: ['children', 0, 'style', 'fill'],
        }),
      }),
    );
  });

  it('T06-09：theme.tokens.font.size 与 font.lineHeight 联动字号预设、rem 与缺省行高', () => {
    const theme = resolveTheme({ tokens: { font: { size: 20, lineHeight: 1.5 } } });

    const smNode = resolveTestNode({ type: 'node', text: 'A', style: { font: { size: 'sm' } } }, { theme });
    expect(smNode.text?.font.size).toBeCloseTo(20 * 0.875);
    expect(smNode.text?.lineHeight).toBeCloseTo(20 * 0.875 * 1.5);

    const remNode = resolveTestNode({ type: 'node', text: 'B', style: { font: { size: '1.5rem' } } }, { theme });
    expect(remNode.text?.font.size).toBeCloseTo(30);
    expect(remNode.text?.lineHeight).toBeCloseTo(45);

    // 显式 rootFontSize（来自 CompileOptions.fontSize）优先于 theme.tokens.font.size
    const overrideNode = resolveTestNode(
      { type: 'node', text: 'C', style: { font: { size: '1rem' } } },
      { theme, rootFontSize: 14 },
    );
    expect(overrideNode.text?.font.size).toBe(14);
    expect(overrideNode.text?.lineHeight).toBeCloseTo(14 * 1.5);
  });

  it('T06-10：$shadow.* 指向 none 关闭阴影，preset 对象覆盖显式字段与 color Token', () => {
    const theme = resolveTheme({
      tokens: {
        color: { custom: { glow: '#3b82f6' } },
        shadow: { md: 'none' },
      },
    });

    const disabled = resolveTestNode({ type: 'node', style: { shadow: '$shadow.md' } }, { theme });
    expect(disabled.style.shadow).toBeUndefined();

    const presetOverNone = resolveTestNode(
      { type: 'node', style: { shadow: { preset: '$shadow.md', blur: 10 } } },
      { theme },
    );
    expect(presetOverNone.style.shadow).toBeUndefined();

    const overridden = resolveTestNode(
      { type: 'node', style: { shadow: { preset: '$shadow.sm', blur: 12, color: '$color.custom.glow' } } },
      { theme },
    );
    expect(overridden.style.shadow).toEqual({
      ...theme.tokens.shadow.sm,
      blur: 12,
      color: '#3b82f6',
    });
  });

  it('resolveAnimations 物化 $color.* 与 $stroke.* 且对无效动态 Token 报精确 fieldPath', () => {
    const theme = resolveTheme({ tokens: { stroke: 2, color: { custom: { pulse: '#10b981' } } } });
    const resolved = resolveAnimations(
      [
        {
          property: 'fill',
          duration: 200,
          keyframes: [
            { at: 0, value: '$color.custom.pulse' },
            { at: 1, value: '#000000' },
          ],
        },
        {
          property: 'strokeWidth',
          duration: 200,
          keyframes: [
            { at: 0, value: '$stroke.thin' },
            { at: 1, value: '$stroke.thick' },
          ],
        },
      ],
      { target: 'element', irPath: ['children', 0], onWarn: () => {}, tokens: theme.tokens },
    );
    expect(resolved?.[0].keyframes.map(k => k.value)).toEqual(['#10b981', '#000000']);
    expect(resolved?.[1].keyframes.map(k => k.value)).toEqual([1, 3]);

    expect(() =>
      resolveAnimations(
        [
          {
            property: 'stroke',
            duration: 200,
            keyframes: [{ at: 0, value: '$color.custom.missing' }],
          },
        ],
        { target: 'element', irPath: ['children', 0], onWarn: () => {}, tokens: theme.tokens },
      ),
    ).toThrowError(
      expect.objectContaining({
        code: RetikzCoreErrorCode.Color,
        details: expect.objectContaining({
          fieldPath: ['children', 0, 'animations', 0, 'keyframes', 0, 'value'],
        }),
      }),
    );
  });

  it('回归校验：原型键、Keyframe 负数值、ShadowValueSchema 自愈诊断及自定义 Path 暗色主题透传', () => {
    expect(() =>
      resolveSpacingToken('$spacing.toString', DEFAULT_CANONICAL_THEME.tokens.spacing, ['spacing']),
    ).toThrow();
    expect(() =>
      resolveRadiusToken('$radius.constructor', DEFAULT_CANONICAL_THEME.tokens.radius, ['radius']),
    ).toThrow();
    expect(() => resolveStrokeToken('$stroke.valueOf', DEFAULT_CANONICAL_THEME.tokens.stroke, ['stroke'])).toThrow();

    expect(KeyframeSchema.parse({ at: 0, value: -120 }).value).toBe(-120);

    const typoShadow = ShadowValueSchema.safeParse('$shadow.xxl');
    expect(typoShadow.success).toBe(false);
    if (!typoShadow.success) {
      expect(JSON.stringify(typoShadow.error.issues)).toMatch(/Did you mean '\$shadow\.xl'/);
    }
    const bareShadow = ShadowValueSchema.safeParse('md');
    expect(bareShadow.success).toBe(false);
    if (!bareShadow.success) {
      expect(JSON.stringify(bareShadow.error.issues)).toMatch(/Did you mean '\$shadow\.md'/);
    }

    const customDarkTheme = resolveTheme({
      mode: ThemeMode.Dark,
      tokens: {
        stroke: 3,
        color: { custom: { neon: '#22d3ee' } },
      },
    });
    const derivedPathDef = definePath<IRPathBase, PathLayoutPart<'stroke'>>({
      name: 'derived-token-test',
      schema: PathBaseSchema.extend({ kind: literal('derived-token-test') }),
      layout: context => {
        const part = context.layoutStroke({
          type: 'path',
          kind: 'stroke',
          style: { stroke: '$color.custom.neon', strokeWidth: '$stroke.thick' },
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [40, 0] },
          ],
        });
        return part === null ? null : { boundsPoints: part.boundsPoints, outputInput: part };
      },
      emit: (context, part) => context.emitPart(part),
    });
    const customPathRegistry = resolvePathRegistry([derivedPathDef]);
    const pathRes = resolvePath(
      {
        type: 'path',
        kind: 'derived-token-test',
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: [40, 0] },
        ],
      },
      {
        rootFontSize: 16,
        isInlineMathEnabled: false,
        theme: customDarkTheme,
        pathRegistry: customPathRegistry,
        arrowRegistry,
        markRegistry,
        patternRegistry,
        round: Math.round,
        irPath: ['children', 0],
      },
    );
    const bound = { ...pathRes, targetMap: new Map() };
    const boundaryStore = createBoundaryStore();
    const paintRegistry = createPaintRegistry(Math.round);
    const clipRegistry = createClipRegistry(Math.round);
    const resolvePositionContext = (chain: ReadonlyArray<Transform>) =>
      createPositionEvaluateContext({
        nodeDistance: 24,
        boundaryStore,
        transformChain: chain,
        lookupReference: () => undefined,
      });
    const compiled = compilePath(bound, {
      scopeChain: [],
      irPath: ['children', 0],
      scopeDefaults: {},
      theme: customDarkTheme,
      targetResolver: createPathTargetResolver(resolvePositionContext),
      onWarn: () => {},
      boundaryStore,
      resolveTransform: chain => composeScopeTransform(chain),
      rootFontSize: 16,
      registries: {
        pathRegistry: customPathRegistry,
        arrowRegistry,
        markRegistry,
        patternRegistry,
      },
      round: Math.round,
      measureText: fallbackMeasurer,
      registerPaint: paintRegistry.register,
      registerClipPath: clipRegistry.registerPath,
      resources: () => ({ paints: paintRegistry.getResources(), clips: clipRegistry.getResources() }),
    });
    const firstPrimitive = compiled.emit?.primitives[0];
    expect(firstPrimitive?.type).toBe('path');
    if (firstPrimitive?.type === 'path') {
      expect(firstPrimitive.stroke).toBe('#22d3ee');
      expect(firstPrimitive.strokeWidth).toBe(4.5);
    }
  });
});
