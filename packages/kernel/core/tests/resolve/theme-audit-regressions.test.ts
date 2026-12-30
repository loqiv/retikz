import { describe, expect, it } from 'vitest';
import { ZodError, literal, strictObject, toJSONSchema } from 'zod';

import {
  CompositeBaseSchema,
  RetikzCoreError,
  RetikzCoreErrorCode,
  StyleDefaultsSchema,
  ThemeColorTokensSchema,
  ThemeFontTokensSchema,
  ThemePaletteTokensSchema,
  compileNode,
  defineComposite,
  defineShape,
  fallbackMeasurer,
  getDefaultCoreThemeDefaults,
  isFatalProbeError,
  resolveArrowRegistry,
  resolveBoundaryRegistry,
  resolveCompositeRegistry,
  resolveNode,
  resolvePath,
  resolvePathRegistry,
  resolvePatternRegistry,
  resolveScopeInheritance,
  resolveShapeRegistry,
  resolveTheme,
  resolveThemeRegistry,
} from '../../src';
import type { IRScene, IRTheme, ThemeDefinition } from '../../src';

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
    const fontResult = ThemeFontTokensSchema.safeParse({ sans: '$font.sans' });
    expect(fontResult.success).toBe(false);
    if (!fontResult.success) {
      expect(fontResult.error.issues[0].message).toContain('not allowed');
      expect(fontResult.error.issues[0].message).not.toContain("Did you mean '$font.sans'");
    }

    const paletteResult = ThemePaletteTokensSchema.safeParse({ categorical: ['$color.foreground.primary'] });
    expect(paletteResult.success).toBe(false);
    if (!paletteResult.success) {
      expect(paletteResult.error.issues[0].message).toContain('not allowed');
      expect(paletteResult.error.issues[0].message).not.toContain("Did you mean '$color.foreground.primary'");
    }
  });

  it('ThemePaletteTokensSchema 导出 Draft 2020-12 键正则约束，且 color.custom 与 palette 显式拒绝 __proto__', () => {
    const jsonSchema = toJSONSchema(ThemePaletteTokensSchema) as Record<string, unknown>;
    expect(jsonSchema.additionalProperties).toBe(false);
    expect(jsonSchema.patternProperties).toBeDefined();
    expect(jsonSchema.propertyNames).toEqual({ not: { const: '__proto__' } });

    const protoPalette = JSON.parse('{"__proto__": ["#fff"]}') as Record<string, unknown>;
    expect(ThemePaletteTokensSchema.safeParse(protoPalette).success).toBe(false);

    const protoCustom = JSON.parse('{"custom": {"__proto__": "#fff"}}') as Record<string, unknown>;
    expect(ThemeColorTokensSchema.safeParse(protoCustom).success).toBe(false);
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
    expect(() => resolveTheme({ tokens: { palette: { sequential: ['#fff'] } } })).toThrow(
      expect.objectContaining({ code: RetikzCoreErrorCode.Resolve }),
    );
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
        nodeDistance: 24,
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
});
