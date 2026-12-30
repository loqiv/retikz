import { describe, expect, it } from 'vitest';
import { ZodError, literal, strictObject, toJSONSchema, union } from 'zod';

import {
  BoundaryLabelSchema,
  CompositeBaseSchema,
  PathBaseSchema,
  RetikzCoreError,
  RetikzCoreErrorCode,
  StyleDefaultsSchema,
  ThemeSchema,
  ThemeTokensSchema,
  compileNode,
  createRootScopeInheritance,
  defineComposite,
  definePath,
  defineShape,
  fallbackMeasurer,
  getDefaultCoreThemeDefaults,
  isFatalProbeError,
  resolveArrowRegistry,
  resolveBoundaryRegistry,
  resolveCompositeRegistry,
  resolveMarkRegistry,
  resolveNode,
  resolvePath,
  resolvePathRegistry,
  resolvePatternRegistry,
  resolveScopeInheritance,
  resolveShapeRegistry,
  resolveTheme,
  resolveThemeRegistry,
} from '../../src';
import type { CompositeContext, IRScene, IRTheme, PlainCssColorValue, ThemeDefinition } from '../../src';
import { createPathLabelCallbacks } from '../../src/compile/path/label/callbacks';
import { parseProviderPayload } from '../../src/resolve/provider';
import { AtPositionSchema } from '../../src/schemas/position/position';

describe('theme audit regressions', () => {
  it('IRTheme 与 IRScene 允许省略 polygon/boundary 的默认参数', () => {
    const theme: IRTheme = {
      defaults: {
        node: {
          shape: { type: 'polygon', params: { cornerRadius: '$radius.md' } },
          boundary: { type: 'circle', params: { gap: 4 } },
        },
      },
      classes: {
        badge: {
          node: {
            shape: { type: 'polygon', params: {} },
            boundary: { type: 'rect', params: {} },
          },
        },
      },
    };
    const scene: IRScene = {
      type: 'scene',
      version: 1,
      theme,
      children: [{ type: 'scope', defaults: { node: { shape: { type: 'polygon', params: {} } } }, children: [] }],
    };
    expect(resolveTheme(scene.theme).defaults.node?.geometry.shape).toEqual({
      type: 'polygon',
      params: { cornerRadius: '$radius.md' },
    });
  });

  it('静态主题定义位拒绝 Token 引用时不给出自相矛盾的 Did you mean 自荐', () => {
    const fontResult = ThemeTokensSchema.shape.font.safeParse({ sans: '$font.sans' });
    expect(fontResult.success).toBe(false);
    if (!fontResult.success) {
      expect(fontResult.error.issues[0].message).toContain('not allowed');
      expect(fontResult.error.issues[0].message).not.toContain("Did you mean '$font.sans'");
    }

    const paletteResult = ThemeTokensSchema.shape.palette.safeParse({ categorical: ['$color.foreground.primary'] });
    expect(paletteResult.success).toBe(false);
    if (!paletteResult.success) {
      expect(paletteResult.error.issues[0].message).toContain('not allowed');
      expect(paletteResult.error.issues[0].message).not.toContain("Did you mean '$color.foreground.primary'");
    }
  });

  it('ThemePaletteTokensSchema 导出 Draft 2020-12 键正则约束，且 color.custom 与 palette 显式拒绝 __proto__', () => {
    const jsonSchema = toJSONSchema(ThemeTokensSchema.shape.palette.unwrap()) as Record<string, unknown>;
    expect(jsonSchema.additionalProperties).toBe(false);
    expect(jsonSchema.patternProperties).toBeDefined();
    expect(jsonSchema.propertyNames).toEqual({ not: { const: '__proto__' } });

    const protoPalette = JSON.parse('{"__proto__": ["#fff"]}') as Record<string, unknown>;
    expect(ThemeTokensSchema.shape.palette.safeParse(protoPalette).success).toBe(false);

    const protoCustom = JSON.parse('{"custom": {"__proto__": "#fff"}}') as Record<string, unknown>;
    expect(ThemeTokensSchema.shape.color.safeParse(protoCustom).success).toBe(false);
  });

  it('空主题注册表只读且内置默认样式嵌套对象深冻结', () => {
    const registry = resolveThemeRegistry() as Map<string, ThemeDefinition>;
    expect(() => registry.set('injected', { name: 'injected', resolve: () => ({}) })).toThrow();
    expect(resolveThemeRegistry().has('injected')).toBe(false);
    const defaults = getDefaultCoreThemeDefaults();
    const shape = defaults.node?.geometry.shape as { params: object };
    expect(Object.isFrozen(shape)).toBe(true);
    expect(Object.isFrozen(shape.params)).toBe(true);
  });

  it('带 defaultsSchema 的 Composite 注册校验 namespace:type 键合法性', () => {
    const bad = defineComposite({
      namespace: 'a:b',
      type: 'card',
      schema: CompositeBaseSchema.extend({ namespace: literal('a:b'), type: literal('card') }),
      defaultsSchema: strictObject({}),
      prepare: source => source,
      layout: () => ({ kind: 'contribution', contribution: { axis: 'x', width: 0 } }),
      compose: () => ({ children: [] }),
    });
    expect(() => resolveCompositeRegistry([bad])).toThrow(RetikzCoreError);
  });

  it('freezePalettes 拦截单色连续色板、派生倍率溢出与外部主题悬空别名来源', () => {
    expect(() =>
      resolveTheme({
        tokens: {
          palette: {
            sequential: ['#fff'] as unknown as [PlainCssColorValue, PlainCssColorValue, ...Array<PlainCssColorValue>],
          },
        },
      }),
    ).toThrow(expect.objectContaining({ code: RetikzCoreErrorCode.Resolve }));
    expect(() => resolveTheme({ tokens: { spacing: Number.MAX_VALUE } })).toThrow(
      expect.objectContaining({ code: RetikzCoreErrorCode.Resolve }),
    );

    const external: ThemeDefinition = {
      name: 'broken-ext',
      resolve: () => ({ tokens: { color: { foreground: { primary: '$color.custom.missing' } } } }),
    };
    const registry = resolveThemeRegistry([external]);
    try {
      resolveTheme({ name: 'broken-ext' }, ['theme'], registry);
      expect.unreachable('expected dangling alias error');
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzCoreError);
      expect((error as RetikzCoreError).details).toMatchObject({ name: 'broken-ext' });
    }
  });

  it('两层 Scope 折叠保留 pin: false 对全局 pin 字段的清除，reset 后恢复全局 pin', () => {
    const theme = resolveTheme({
      defaults: { node: { label: { pin: { stroke: '#ff0000' } } } },
      classes: { noPin: { node: { label: { pin: false } } } },
    });
    const outer = resolveScopeInheritance({ class: 'noPin' }, { theme, scopeDefaults: {}, defaults: theme.defaults });
    const inner = resolveScopeInheritance({ defaults: { node: { label: { pin: { strokeWidth: 2 } } } } }, outer);
    expect(inner.defaults.node?.label?.pin).toEqual({ strokeWidth: 2 });

    const reset = resolveScopeInheritance(
      { defaults: { reset: ['node'], node: { label: { pin: { strokeWidth: 2 } } } } },
      outer,
    );
    expect(reset.defaults.node?.label?.pin).toEqual({ stroke: '#ff0000', strokeWidth: 2 });
  });

  it('resolvePath 在颜色 Token 解析为 none 时将 isStrokeEnabled 设为 false', () => {
    const theme = resolveTheme({ tokens: { color: { custom: { off: 'none' } } } });
    const resolution = resolvePath(
      {
        type: 'path',
        style: { stroke: '$color.custom.off' },
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: [10, 0] },
        ],
      },
      {
        theme,
        round: value => value,
        isInlineMathEnabled: false,
        pathRegistry: resolvePathRegistry(),
        arrowRegistry: resolveArrowRegistry(),
        patternRegistry: resolvePatternRegistry(),
      },
    );
    expect(resolution.canonicalPath.isStrokeEnabled).toBe(false);
    expect(resolution.canonicalPath.stroke).toBe('none');
  });

  it('自定义 defaultsSchema 抛出空 ZodError([]) 仍登记为 fatal probe error', () => {
    const emptyZodComposite = defineComposite({
      namespace: 'test',
      type: 'emptyZod',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('emptyZod') }),
      defaultsSchema: strictObject({}).transform((): Record<string, never> => {
        throw new ZodError([]);
      }),
      prepare: source => source,
      layout: () => ({ kind: 'contribution', contribution: { axis: 'x', width: 0 } }),
      compose: () => ({ children: [] }),
    });
    const composites = resolveCompositeRegistry([emptyZodComposite]);
    try {
      resolveTheme({ defaults: { 'test:emptyZod': {} } }, ['theme'], undefined, composites);
      expect.unreachable('expected fatal contract error');
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzCoreError);
      expect((error as RetikzCoreError).code).toBe(RetikzCoreErrorCode.Contract);
      expect(isFatalProbeError(error)).toBe(true);
    }
  });

  it('fallbackMeasurer 识别内置 $font.mono 字体栈为等宽字体', () => {
    const mono = resolveTheme(undefined).tokens.font.mono;
    expect(fallbackMeasurer('iiii', { size: 16, family: mono }).width).toBe(
      fallbackMeasurer('WWWW', { size: 16, family: mono }).width,
    );
  });

  it('多图元自定义 Shape 在无旋转无正文且带 class 时使用单一宿主 group 承载 classes', () => {
    const rectShape = resolveShapeRegistry().get('rectangle')!;
    const multiShape = defineShape({
      name: 'multi-box',
      paramsSchema: strictObject({}),
      computeCircumscribedGeometry: rectShape.computeCircumscribedGeometry,
      computeBoundaryPoint: rectShape.computeBoundaryPoint,
      resolveAnchor: rectShape.resolveAnchor,
      emit: (bounds, style) => [
        {
          type: 'rect',
          x: bounds.x - bounds.width / 2,
          y: bounds.y - bounds.height / 2,
          width: bounds.width,
          height: bounds.height,
          stroke: style.stroke,
        },
        { type: 'rect', x: bounds.x - 2, y: bounds.y - 2, width: 4, height: 4, fill: style.stroke },
      ],
    });
    const shapeRegistry = resolveShapeRegistry([multiShape]);
    const canonical = resolveNode(
      { type: 'node', position: [0, 0], shape: 'multi-box', class: 'highlight' },
      {
        shapeRegistry,
        boundaryRegistry: resolveBoundaryRegistry(),
        patternRegistry: resolvePatternRegistry(),
        round: value => value,
        isInlineMathEnabled: false,
        irPath: [],
        warn: () => {},
      },
    );
    const compiled = compileNode(canonical, {
      measureText: fallbackMeasurer,
      round: value => value,
      registerPaint: () => 'p1',
      registerClipPath: () => 'c1',
      positionContext: {
        lookupReference: () => undefined,
        toLocal: position => position,
        toWorld: position => position,
        positionDistance: 24,
        evaluateNodeTargetPoint: () => [0, 0],
      },
    });
    expect(compiled.emit.overall.primitives).toHaveLength(1);
    expect(compiled.emit.overall.primitives[0]).toMatchObject({ type: 'group', classes: ['highlight'] });
  });

  it('StyleDefaultsSchema 对标量未知顶层键给出通道纠错自愈提示', () => {
    const result = StyleDefaultsSchema.safeParse({ color: '#fff' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toContain("Invalid default channel 'color'");
    }
  });

  it('Scope.class 与 Path.class 设置 path.style.color 时统一传递给未设色箭头与标记，且显式 stroke 覆写行为一致', () => {
    const external: ThemeDefinition = {
      name: 'ext-cls',
      resolve: () => ({ classes: { merged: { path: { style: { color: '#2563eb' } } } } }),
    };
    const theme = resolveTheme(
      {
        name: 'ext-cls',
        defaults: { path: { style: { stroke: '#333333' } } },
        classes: {
          accent: { path: { style: { color: '#2563eb' } } },
          strokeOnly: { path: { style: { stroke: '#00aa00' } } },
          merged: { path: { style: { stroke: '#00aa00' } } },
        },
      },
      undefined,
      resolveThemeRegistry([external]),
    );
    const arrowRegistry = resolveArrowRegistry();
    const markRegistry = resolveMarkRegistry(undefined, arrowRegistry);
    const baseCtx = {
      theme,
      arrowRegistry,
      markRegistry,
      pathRegistry: resolvePathRegistry(),
      patternRegistry: resolvePatternRegistry(),
      round: (v: number) => v,
      isInlineMathEnabled: false,
      irPath: [] as const,
    };
    const steps = [
      { type: 'step' as const, kind: 'move' as const, to: [0, 0] as [number, number] },
      { type: 'step' as const, kind: 'line' as const, to: [20, 0] as [number, number] },
    ];
    const scope = resolveScopeInheritance({ class: 'accent' }, createRootScopeInheritance(theme));
    const viaScopeClass = resolvePath(
      { type: 'path', arrow: { end: {} }, marks: [{ position: 0.5 }], children: steps },
      { ...baseCtx, scopeDefaults: scope.defaults },
    );
    const viaPathClass = resolvePath(
      { type: 'path', class: 'accent', arrow: { end: {} }, marks: [{ position: 0.5 }], children: steps },
      baseCtx,
    );
    expect(viaScopeClass.canonicalPath.arrow?.end?.color).toBe('#2563eb');
    expect(viaScopeClass.canonicalPath.marks?.[0].color).toBe('#2563eb');
    expect(viaPathClass.canonicalPath.arrow?.end?.color).toBe('#2563eb');
    expect(viaPathClass.canonicalPath.marks?.[0].color).toBe('#2563eb');

    // Path.class 与 Scope.class 在实例显式写 stroke 时一致回退给 stroke（箭头颜色为 undefined）
    const scopeWithStroke = resolvePath(
      { type: 'path', style: { stroke: '#00ff00' }, arrow: { end: {} }, children: steps },
      { ...baseCtx, scopeDefaults: scope.defaults },
    );
    const pathClassWithStroke = resolvePath(
      { type: 'path', class: 'accent', style: { stroke: '#00ff00' }, arrow: { end: {} }, children: steps },
      baseCtx,
    );
    expect(scopeWithStroke.canonicalPath.arrow?.end?.color).toBeUndefined();
    expect(pathClassWithStroke.canonicalPath.arrow?.end?.color).toBeUndefined();

    // 多类 ['accent', 'strokeOnly'] 在 Scope.class 与 Path.class 下行为一致
    const multiScope = resolveScopeInheritance({ class: ['accent', 'strokeOnly'] }, createRootScopeInheritance(theme));
    const viaMultiScope = resolvePath(
      { type: 'path', arrow: { end: {} }, children: steps },
      { ...baseCtx, scopeDefaults: multiScope.defaults },
    );
    const viaMultiPath = resolvePath(
      { type: 'path', class: ['accent', 'strokeOnly'], arrow: { end: {} }, children: steps },
      baseCtx,
    );
    expect(viaMultiScope.canonicalPath.arrow?.end?.color).toBeUndefined();
    expect(viaMultiPath.canonicalPath.arrow?.end?.color).toBeUndefined();

    // 外部类设 color、内联同类覆写 stroke 时清除类主色标记
    const viaMergedClass = resolvePath({ type: 'path', class: 'merged', arrow: { end: {} }, children: steps }, baseCtx);
    expect(viaMergedClass.canonicalPath.arrow?.end?.color).toBeUndefined();

    // 外层 Scope.class 后内层 Scope.defaults 覆写 color 时不再继承类主色标记
    const innerDefaults = resolveScopeInheritance({ defaults: { path: { style: { color: '#ff0000' } } } }, scope);
    const viaInnerDefaults = resolvePath(
      { type: 'path', arrow: { end: {} }, children: steps },
      { ...baseCtx, scopeDefaults: innerDefaults.defaults },
    );
    expect(viaInnerDefaults.canonicalPath.arrow?.end?.color).toBeUndefined();
  });

  it('CompositeContext.compositeDefaults 为 DeepReadonly，且 sequential/diverging 要求至少 2 色', () => {
    type NestedDefaults = { style?: { fill?: string; items?: Array<{ color: string }> } };
    type Layer = CompositeContext<NestedDefaults>['compositeDefaults'][number];
    const sample: Layer = { style: { fill: '#000', items: [{ color: '#fff' }] } };
    // @ts-expect-error DeepReadonly 禁止嵌套属性原地写回
    sample.style!.fill = '#111';
    // @ts-expect-error DeepReadonly 禁止嵌套数组元素原地写回
    sample.style!.items![0].color = '#222';
    expect(sample.style?.fill).toBe('#111');

    expect(ThemeSchema.safeParse({ tokens: { palette: { sequential: ['#fff'] } } }).success).toBe(false);
    expect(ThemeSchema.safeParse({ tokens: { palette: { sequential: ['#fff', '#000'] } } }).success).toBe(true);
    expect(ThemeSchema.safeParse({ tokens: { palette: { diverging: ['#f00', '#fff', '#00f'] } } }).success).toBe(true);
  });

  it('AtPositionSchema.distance 与 defaults.position.distance 统一允许 0 与负值', () => {
    expect(AtPositionSchema.parse({ direction: 'right', of: 'a', distance: 0 })).toMatchObject({ distance: 0 });
    expect(AtPositionSchema.parse({ direction: 'right', of: 'a', distance: -12 })).toMatchObject({ distance: -12 });
    expect(AtPositionSchema.parse({ direction: 'right', of: 'a', distance: '$spacing.md' })).toMatchObject({
      distance: '$spacing.md',
    });
  });

  it('Node.label.pin 默认线宽消费 theme.tokens.stroke.normal，经 BoundaryLabelSchema 解析的边界标签继承 path.label.distance', () => {
    const theme = resolveTheme({
      tokens: { stroke: 2.5, spacing: 5 },
      defaults: { path: { label: { distance: '$spacing.lg' } } },
    });
    const canonical = resolveNode(
      { type: 'node', position: [0, 0], label: { text: 'Pin', pin: true } },
      {
        theme,
        shapeRegistry: resolveShapeRegistry(),
        boundaryRegistry: resolveBoundaryRegistry(),
        patternRegistry: resolvePatternRegistry(),
        round: v => v,
        isInlineMathEnabled: false,
        irPath: [],
        warn: () => {},
      },
    );
    expect(canonical.labels[0].pin).toMatchObject({ strokeWidth: 2.5 });

    const customPath = definePath({
      name: 'custom-ribbon',
      schema: PathBaseSchema.extend({ kind: literal('custom-ribbon') }),
      layout: () => ({ boundsPoints: [], outputInput: undefined }),
      emit: () => [],
    });
    const resolution = resolvePath(
      { type: 'path', kind: 'custom-ribbon' },
      {
        theme,
        arrowRegistry: resolveArrowRegistry(),
        pathRegistry: resolvePathRegistry([customPath]),
        patternRegistry: resolvePatternRegistry(),
        round: v => v,
        isInlineMathEnabled: false,
        irPath: [],
      },
    );
    const callbacks = createPathLabelCallbacks(
      { ...resolution, canonicalPath: resolution.canonicalPath, targetMap: new Map() },
      { theme, measureText: fallbackMeasurer, round: v => v },
      () => {},
    );
    // 经真实 BoundaryLabelSchema.parse 解析，省略 distance 时不得被静态默认值 4 覆盖
    const parsedLabel = BoundaryLabelSchema.parse({ text: 'B' });
    const placed = callbacks.layoutBoundaryLabels([
      { label: parsedLabel, point: [10, 0], outward: [0, -1], sourcePath: ['label'] },
    ]);
    // theme.tokens.spacing.lg = 5 * 3 = 15
    expect(placed[0].label.distance).toBe(15);
  });

  it('parseProviderPayload 复用 unwrapZodIssue 展开嵌套 union 字段路径并输出精炼错误文案', () => {
    const nestedUnion = union([
      strictObject({ mode: literal('a'), count: strictObject({ value: literal(1) }) }),
      strictObject({ mode: literal('b'), label: literal('x') }),
    ]);
    try {
      parseProviderPayload({
        capability: 'shape',
        providerName: 'demo',
        irPath: ['children', 0],
        payloadName: 'params',
        schema: nestedUnion,
        value: { mode: 'a', count: { value: 2 } },
      });
      expect.unreachable('Expected validation error');
    } catch (error) {
      expect((error as Error).message).toMatch(/children\[0\]\.count\.value/);
      expect((error as Error).message).not.toContain('"code":');
    }
  });
});
