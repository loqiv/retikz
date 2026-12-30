import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import {
  DEFAULT_CANONICAL_THEME,
  EMPTY_STYLE_DEFAULTS,
  PathBaseSchema,
  PathPositionMode,
  RetikzCoreError,
  RetikzCoreErrorCode,
  SceneSchema,
  ScopeDefaultsSchema,
  StyleDefaultsSchema,
  ThemeSchema,
  createRootScopeInheritance,
  definePath,
  defineTheme,
  mergeThemes,
  resolveArrowRegistry,
  resolveBoundaryRegistry,
  resolveMarkRegistry,
  resolveNode,
  resolvePath,
  resolvePathLabelPlacement,
  resolvePathRegistry,
  resolvePatternRegistry,
  resolveScopeInheritance,
  resolveShapeRegistry,
  resolveTheme,
  resolveThemeRegistry,
} from '../../src';
import type { AnyPathDefinition, CanonicalScopeInheritance, IRNode, IRPathBase } from '../../src';
import { mergeRawStyleDefaults } from '../../src/resolve/style';

const shapeRegistry = resolveShapeRegistry();
const boundaryRegistry = resolveBoundaryRegistry();
const patternRegistry = resolvePatternRegistry();
const arrowRegistry = resolveArrowRegistry();
const markRegistry = resolveMarkRegistry(undefined, arrowRegistry);
const defaultPathRegistry = resolvePathRegistry();

const customRibbonLikePath: AnyPathDefinition = definePath({
  name: 'customRibbon',
  schema: PathBaseSchema.extend({ kind: literal('customRibbon') }),
  layout: () => null,
  emit: () => [],
});

const customPathRegistry = resolvePathRegistry([customRibbonLikePath]);

const resolveTestNode = (
  input: IRNode,
  options: {
    theme?: ReturnType<typeof resolveTheme>;
    scopeDefaults?: CanonicalScopeInheritance['defaults'];
    irPath?: Array<string | number>;
  } = {},
) => {
  const theme = options.theme ?? DEFAULT_CANONICAL_THEME;
  return resolveNode(input, {
    isInlineMathEnabled: false,
    scopeDefaults: options.scopeDefaults,
    theme,
    shapeRegistry,
    boundaryRegistry,
    patternRegistry,
    round: Math.round,
    irPath: options.irPath ?? ['children', 0],
    warn: () => {},
  });
};

const resolveTestPath = (
  input: Partial<IRPathBase>,
  options: {
    theme?: ReturnType<typeof resolveTheme>;
    scopeDefaults?: CanonicalScopeInheritance['defaults'];
    pathRegistry?: ReturnType<typeof resolvePathRegistry>;
    irPath?: Array<string | number>;
  } = {},
) => {
  const theme = options.theme ?? DEFAULT_CANONICAL_THEME;
  const path: IRPathBase = {
    type: 'path',
    children: [
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'line', to: [100, 0] },
    ],
    ...input,
  };
  return resolvePath(path, {
    isInlineMathEnabled: false,
    scopeDefaults: options.scopeDefaults,
    theme,
    pathRegistry: options.pathRegistry ?? defaultPathRegistry,
    arrowRegistry,
    markRegistry,
    patternRegistry,
    round: Math.round,
    irPath: options.irPath ?? ['children', 0],
    warn: () => {},
  });
};

describe('ADR-007 Theme Defaults & Style Cascade', () => {
  it('T07-01: StyleDefaultsSchema 与 ScopeDefaultsSchema 边界清晰，且 path.mark 与间距 Token 可校验', () => {
    expect(StyleDefaultsSchema.safeParse({ reset: true }).success).toBe(false);
    expect(ThemeSchema.safeParse({ defaults: { reset: true } }).success).toBe(false);
    expect(ScopeDefaultsSchema.safeParse({ reset: true }).success).toBe(true);
    expect(ScopeDefaultsSchema.safeParse({ reset: ['node'] }).success).toBe(true);

    const parsedTheme = ThemeSchema.parse({
      mode: 'light',
      defaults: {
        node: {
          shape: { type: 'rectangle', params: { cornerRadius: '$radius.lg' } },
          label: { distance: '$spacing.xl' },
        },
        path: {
          label: { distance: '$spacing.md', gap: '$spacing.sm' },
          mark: { shape: 'circle', scale: 1.5, positionMode: 'step', positionGeometry: 'original', rotate: 45 },
        },
      },
    });
    expect(parsedTheme.defaults?.path?.mark).toEqual({
      shape: 'circle',
      scale: 1.5,
      positionMode: 'step',
      positionGeometry: 'original',
      rotate: 45,
    });

    const parsedScene = SceneSchema.parse({
      type: 'scene',
      version: 1,
      theme: parsedTheme,
      children: [
        {
          type: 'node',
          id: 'a',
          label: { text: 'L', distance: '$spacing.md' },
        },
        {
          type: 'path',
          label: { text: 'E', distance: '$spacing.xs', gap: '$spacing.lg' },
          marks: [{ position: 0.5, shape: 'stealth' }],
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [40, 0] },
          ],
        },
      ],
    });
    // PG-B1: PathMarkPlacementSchema.positionMode 不在 parse 阶段物化默认值，保留 undefined 供 defaults.path.mark 继承
    const pathChild = parsedScene.children[1];
    expect(pathChild.type).toBe('path');
    if (pathChild.type === 'path' && Array.isArray(pathChild.marks)) {
      expect(pathChild.marks[0].positionMode).toBeUndefined();
    }
  });

  it('T07-02: resolveTheme 统一解析 tokens 与三层 defaults（内置 -> 外部预设 -> 场景内联），且 dark 仅覆写 tokens', () => {
    const brandTheme = defineTheme({
      name: 'brand',
      resolve: () => ({
        tokens: {
          color: {
            background: { surface: '#eef6ff' },
            emphasis: { primary: '#1d4ed8' },
          },
        },
        dark: {
          color: {
            background: { surface: '#0f172a' },
          },
        },
        defaults: {
          node: {
            style: { stroke: '$color.emphasis.primary', strokeWidth: '$stroke.thick' },
            layout: { padding: '$spacing.xl' },
          },
          path: {
            mark: { shape: 'circle', scale: 1.25 },
          },
        },
      }),
    });
    const registry = resolveThemeRegistry([brandTheme]);

    const lightResolved = resolveTheme(
      {
        name: 'brand',
        mode: 'light',
        defaults: {
          node: { style: { strokeWidth: '$stroke.thin' } },
        },
      },
      ['theme'],
      registry,
    );
    expect(lightResolved.defaults.node?.style.stroke).toBe('$color.emphasis.primary');
    expect(lightResolved.defaults.node?.style.strokeWidth).toBe('$stroke.thin');
    expect(lightResolved.defaults.node?.style.fill).toBe('transparent');
    expect(lightResolved.defaults.node?.layout.padding).toBe('$spacing.xl');
    expect(lightResolved.defaults.path?.mark).toEqual({
      shape: 'circle',
      scale: 1.25,
      positionMode: PathPositionMode.Length,
    });
    expect(Object.isFrozen(lightResolved)).toBe(true);
    expect(Object.isFrozen(lightResolved.defaults)).toBe(true);

    const darkResolved = resolveTheme({ name: 'brand', mode: 'dark' }, ['theme'], registry);
    const darkNode = resolveTestNode({ type: 'node', text: 'Dark' }, { theme: darkResolved });
    expect(darkNode.style.fill).toBe('transparent');
    expect(darkNode.style.stroke).toBe('#1d4ed8');
  });

  it('T07-03: 内置默认样式由 Token 驱动并在 Light / Dark 模式下自动适配', () => {
    const lightTheme = resolveTheme({ mode: 'light' });
    const darkTheme = resolveTheme({ mode: 'dark' });

    const lightNode = resolveTestNode({ type: 'node', text: 'Hello', label: { text: 'Cap' } }, { theme: lightTheme });
    expect(lightNode.shape.name).toBe('rectangle');
    expect(lightNode.shape.params).toMatchObject({ cornerRadius: lightTheme.tokens.radius.md });
    expect(lightNode.style.fill).toBe('transparent');
    expect(lightNode.style.stroke).toBe(lightTheme.tokens.color.foreground.primary);
    expect(lightNode.style.strokeWidth).toBe(lightTheme.tokens.stroke.normal);
    expect(lightNode.text?.color).toBe(lightTheme.tokens.color.foreground.primary);
    expect(lightNode.text?.font.family).toBe(lightTheme.tokens.font.sans);
    expect(lightNode.layout.padding).toEqual({
      top: lightTheme.tokens.spacing.md,
      right: lightTheme.tokens.spacing.lg,
      bottom: lightTheme.tokens.spacing.md,
      left: lightTheme.tokens.spacing.lg,
    });
    expect(lightNode.labels[0].distance).toBe(lightTheme.tokens.spacing.lg);

    const darkNode = resolveTestNode({ type: 'node', text: 'Hello' }, { theme: darkTheme });
    expect(darkNode.style.fill).toBe('transparent');
    expect(darkNode.style.stroke).toBe(darkTheme.tokens.color.foreground.primary);
    expect(darkNode.text?.color).toBe(darkTheme.tokens.color.foreground.primary);
    expect(darkNode.style.stroke).not.toBe(lightNode.style.stroke);

    const lightPath = resolveTestPath({ label: { text: 'Edge' } }, { theme: lightTheme });
    expect(lightPath.canonicalPath.stroke).toBe(lightTheme.tokens.color.foreground.primary);
    expect(lightPath.canonicalPath.strokeWidth).toBe(lightTheme.tokens.stroke.normal);
    expect(lightPath.canonicalPath.isStrokeEnabled).toBe(true);
    expect(lightPath.canonicalPath.label?.[0].distance).toBe(lightTheme.tokens.spacing.sm);
    expect(lightPath.canonicalPath.label?.[0].gap).toBe(lightTheme.tokens.spacing.sm);

    const darkPath = resolveTestPath({}, { theme: darkTheme });
    expect(darkPath.canonicalPath.stroke).toBe(darkTheme.tokens.color.foreground.primary);
    expect(darkPath.canonicalPath.stroke).not.toBe(lightPath.canonicalPath.stroke);

    // 6 层完整级联：builtin < external < inline < outer Scope < inner Scope < instance
    const layeredExt = defineTheme({
      name: 'layered',
      resolve: () => ({
        defaults: {
          node: { style: { fill: '#111111', stroke: '#222222', strokeWidth: 2 }, layout: { padding: 10 } },
        },
      }),
    });
    const layeredTheme = resolveTheme(
      {
        name: 'layered',
        defaults: {
          node: { style: { stroke: '#333333', strokeWidth: 3 }, layout: { padding: 12 } },
        },
      },
      ['theme'],
      resolveThemeRegistry([layeredExt]),
    );
    const outerScope = resolveScopeInheritance(
      { defaults: { node: { style: { strokeWidth: 4 }, layout: { padding: 14 } } } },
      createRootScopeInheritance(layeredTheme),
    );
    const innerScope = resolveScopeInheritance({ defaults: { node: { layout: { padding: 16 } } } }, outerScope);
    const leaf = resolveTestNode(
      { type: 'node', style: { strokeWidth: 5 } },
      { theme: layeredTheme, scopeDefaults: innerScope.defaults },
    );
    expect(leaf.style.fill).toBe('#111111'); // external
    expect(leaf.style.stroke).toBe('#333333'); // inline
    expect(leaf.style.strokeWidth).toBe(5); // instance overrides outerScope
    expect(leaf.layout.padding).toEqual({ top: 16, right: 16, bottom: 16, left: 16 }); // innerScope
    expect(leaf.shape.name).toBe('rectangle'); // builtin
  });

  it('T07-04: Scope.defaults.reset 仅清除 Scope 链路并回落到 theme.defaults（含外部与内联），不抹除主题默认样式', () => {
    const extTheme = defineTheme({
      name: 'ext-reset',
      resolve: () => ({
        defaults: {
          node: { style: { stroke: '#112233' } },
          path: { style: { strokeWidth: 3 } },
        },
      }),
    });
    const theme = resolveTheme(
      {
        name: 'ext-reset',
        defaults: {
          node: { style: { fill: '#ddeeff' } },
          path: { style: { stroke: '#334455' } },
        },
      },
      ['theme'],
      resolveThemeRegistry([extTheme]),
    );
    const root = createRootScopeInheritance(theme);

    const scope1 = resolveScopeInheritance(
      {
        defaults: {
          node: { style: { fill: '#ff0000', stroke: '#880000' } },
          path: { style: { stroke: '#00ff00', strokeWidth: 7 } },
        },
      },
      root,
    );
    expect(resolveTestNode({ type: 'node' }, { theme, scopeDefaults: scope1.defaults }).style.fill).toBe('#ff0000');
    expect(resolveTestPath({}, { theme, scopeDefaults: scope1.defaults }).canonicalPath.stroke).toBe('#00ff00');

    // reset: true 清除全部 scopeDefaults，回落 theme.defaults（外部 + 内联均保留）
    const resetAll = resolveScopeInheritance({ defaults: { reset: true } }, scope1);
    expect(resetAll).toBe(root);
    const nodeAfterResetAll = resolveTestNode({ type: 'node' }, { theme, scopeDefaults: resetAll.defaults });
    expect(nodeAfterResetAll.style.fill).toBe('#ddeeff');
    expect(nodeAfterResetAll.style.stroke).toBe('#112233');
    const pathAfterResetAll = resolveTestPath({}, { theme, scopeDefaults: resetAll.defaults });
    expect(pathAfterResetAll.canonicalPath.stroke).toBe('#334455');
    expect(pathAfterResetAll.canonicalPath.strokeWidth).toBe(3);

    // reset: ['node'] 仅清除 node 通道，保留 path 的 scope 覆写
    const resetNodeOnly = resolveScopeInheritance({ defaults: { reset: ['node'] } }, scope1);
    expect(resolveTestNode({ type: 'node' }, { theme, scopeDefaults: resetNodeOnly.defaults }).style.fill).toBe(
      '#ddeeff',
    );
    expect(resolveTestPath({}, { theme, scopeDefaults: resetNodeOnly.defaults }).canonicalPath.stroke).toBe('#00ff00');

    // reset: ['path'] 仅清除 path 通道，保留 node 的 scope 覆写
    const resetPathOnly = resolveScopeInheritance({ defaults: { reset: ['path'] } }, scope1);
    expect(resolveTestNode({ type: 'node' }, { theme, scopeDefaults: resetPathOnly.defaults }).style.fill).toBe(
      '#ff0000',
    );
    const pathAfterResetPath = resolveTestPath({}, { theme, scopeDefaults: resetPathOnly.defaults });
    expect(pathAfterResetPath.canonicalPath.stroke).toBe('#334455');
    expect(pathAfterResetPath.canonicalPath.strokeWidth).toBe(3);

    // reset: true + 同层新覆写：先清 scopeDefaults，再叠加同层覆写到 theme.defaults 上
    const resetWithOverride = resolveScopeInheritance(
      { defaults: { reset: true, node: { style: { stroke: '#999999' } } } },
      scope1,
    );
    const resolvedResetOverride = resolveTestNode(
      { type: 'node' },
      { theme, scopeDefaults: resetWithOverride.defaults },
    );
    expect(resolvedResetOverride.style.fill).toBe('#ddeeff');
    expect(resolvedResetOverride.style.stroke).toBe('#999999');

    // 正交嵌套 Scope 复用未变通道引用；无操作 defaults 保持父引用不变
    const noopScope = resolveScopeInheritance({ defaults: {} }, scope1);
    expect(noopScope).toBe(scope1);
    const pathOnlyChild = resolveScopeInheritance({ defaults: { path: { style: { strokeWidth: 9 } } } }, scope1);
    expect(pathOnlyChild.defaults.node).toBe(scope1.defaults.node);
  });

  it('T07-05: Node.style.color 正交；Path.style.color 同步描边/箭头/标记/标签；显式 path.style.stroke 在自定义主题下保持 contextStroke 继承', () => {
    const theme = resolveTheme({ mode: 'light' });
    const nodeWithColorOnly = resolveTestNode({ type: 'node', text: 'A', style: { color: '#ff0000' } }, { theme });
    expect(nodeWithColorOnly.style.fill).toBe('transparent');
    expect(nodeWithColorOnly.style.stroke).toBe(theme.tokens.color.foreground.primary);
    expect(nodeWithColorOnly.text?.color).toBe(theme.tokens.color.foreground.primary);

    const nodeWithNumericTint = resolveTestNode(
      { type: 'node', text: 'B', style: { color: '#ff0000', fill: 0.2, stroke: 0.8, textColor: 1 } },
      { theme },
    );
    expect(nodeWithNumericTint.style.fill).not.toBe('transparent');
    expect(nodeWithNumericTint.style.stroke).not.toBe(theme.tokens.color.foreground.primary);
    expect(nodeWithNumericTint.text?.color).toBe('#ff0000');

    // Path 设置 style.color 同步影响描边、端点箭头、沿线标记与路径标签
    const coloredPath = resolveTestPath(
      {
        style: { color: '$color.emphasis.primary' },
        arrow: { end: {} },
        marks: [{ position: 0.5 }],
        label: { text: 'Link' },
      },
      { theme },
    );
    const accent = theme.tokens.color.emphasis.primary;
    expect(coloredPath.canonicalPath.stroke).toBe(accent);
    expect(coloredPath.canonicalPath.arrow?.end?.color).toBe(accent);
    expect(coloredPath.canonicalPath.marks?.[0].color).toBe(accent);
    expect(coloredPath.canonicalPath.label?.[0].text.color).toBe(accent);

    // 显式 theme.defaults.path.style.color 与内置基线保持同构：实例仅写 style.stroke 时，未显式设色的箭头/标记保留 undefined 以继承 contextStroke
    const customPathColorTheme = resolveTheme({
      defaults: { path: { style: { color: '$color.foreground.secondary' } } },
    });
    const strokeOnlyPath = resolveTestPath(
      { style: { stroke: '#dc2626' }, arrow: { end: {} }, marks: [{ position: 0.5 }] },
      { theme: customPathColorTheme },
    );
    expect(strokeOnlyPath.canonicalPath.stroke).toBe('#dc2626');
    expect(strokeOnlyPath.canonicalPath.arrow?.end?.color).toBeUndefined();
    expect(strokeOnlyPath.canonicalPath.marks?.[0].color).toBeUndefined();
  });

  it('T07-06: path.mark 独立于 path.arrow 级联，且支持 positionMode / positionGeometry / rotate / color 继承', () => {
    const theme = resolveTheme({
      defaults: {
        path: {
          arrow: { shape: 'stealth', color: '#aa0000', scale: 2 },
          mark: {
            shape: 'circle',
            color: '#00aa00',
            scale: 1.5,
            positionMode: PathPositionMode.Step,
            positionGeometry: 'original',
            rotate: 30,
          },
        },
      },
    });

    const resolved = resolveTestPath(
      {
        arrow: { end: {} },
        marks: [{ position: 0.5 }, { position: 0.75, shape: 'star', positionMode: PathPositionMode.Length }],
      },
      { theme },
    );
    // arrow 不被 mark 污染，mark 不被 arrow 污染
    expect(resolved.canonicalPath.arrow?.end?.shape).toBe('stealth');
    expect(resolved.canonicalPath.arrow?.end?.color).toBe('#aa0000');
    expect(resolved.canonicalPath.arrow?.end?.scale).toBe(2);

    const [inheritedMark, overriddenMark] = resolved.canonicalPath.marks ?? [];
    expect(inheritedMark).toMatchObject({
      shape: 'circle',
      color: '#00aa00',
      scale: 1.5,
      positionMode: PathPositionMode.Step,
      positionGeometry: 'original',
      rotate: 30,
    });
    expect(overriddenMark).toMatchObject({
      shape: 'star',
      color: '#00aa00',
      scale: 1.5,
      positionMode: PathPositionMode.Length,
      positionGeometry: 'original',
      rotate: 30,
    });

    // 无 defaults.path.mark 时，默认 positionMode 仍回落 'length'
    const defaultMarkPath = resolveTestPath({ marks: [{ position: 0.5, shape: 'circle' }] });
    expect(defaultMarkPath.canonicalPath.marks?.[0].positionMode).toBe(PathPositionMode.Length);

    // 裸 Path 不因配置 defaults.path.arrow / mark 而自动创建装饰
    const barePath = resolveTestPath({}, { theme });
    expect(barePath.canonicalPath.arrow).toBeUndefined();
    expect(barePath.canonicalPath.marks).toBeUndefined();
  });

  it('T07-07: NodeLabel.distance 与 PathLabel.distance / gap 支持 $spacing.* Token 并提供准确字段路径诊断', () => {
    const theme = resolveTheme({ tokens: { spacing: 5 } });

    const node = resolveTestNode(
      {
        type: 'node',
        label: [
          { text: 'First', distance: '$spacing.sm' },
          { text: 'Second', distance: 11 },
        ],
      },
      { theme },
    );
    expect(node.labels[0].distance).toBe(5);
    expect(node.labels[1].distance).toBe(11);

    const path = resolveTestPath(
      {
        label: { text: 'Edge', distance: '$spacing.md', gap: '$spacing.xl' },
      },
      { theme },
    );
    expect(path.canonicalPath.label?.[0].distance).toBe(10);
    expect(path.canonicalPath.label?.[0].gap).toBe(20);

    const directPlacement = resolvePathLabelPlacement({ distance: '$spacing.lg', gap: '$spacing.xs' }, false, {
      theme,
    });
    expect(directPlacement.distance).toBe(15);
    expect(directPlacement.gap).toBe(2.5);

    expect(() =>
      resolveTestNode(
        { type: 'node', label: [{ text: 'Ok' }, { text: 'Bad', distance: '$spacing.xxl' as never }] },
        { theme, irPath: ['children', 2] },
      ),
    ).toThrowError(RetikzCoreError);
    try {
      resolveTestNode(
        { type: 'node', label: [{ text: 'Ok' }, { text: 'Bad', distance: '$spacing.xxl' as never }] },
        { theme, irPath: ['children', 2] },
      );
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzCoreError);
      expect((error as RetikzCoreError).code).toBe(RetikzCoreErrorCode.Resolve);
      expect((error as RetikzCoreError).message).toContain('children[2].label[1].distance');
    }

    try {
      resolveTestPath({ label: { text: 'Bad', gap: '$spacing.nope' as never } }, { theme, irPath: ['children', 3] });
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzCoreError);
      expect((error as RetikzCoreError).code).toBe(RetikzCoreErrorCode.Resolve);
      expect((error as RetikzCoreError).message).toContain('children[3].label.gap');
    }
  });

  it('T07-08: 自定义 PathDefinition 在仅继承内置默认样式时保持 isStrokeEnabled=false，显式描边或 Scope 覆写时开启', () => {
    const theme = resolveTheme(undefined);
    const defaultCustom = resolveTestPath(
      { kind: 'customRibbon', style: { color: '#2563eb' } },
      { theme, pathRegistry: customPathRegistry },
    );
    expect(defaultCustom.canonicalPath.isStrokeEnabled).toBe(false);
    expect(defaultCustom.canonicalPath.color).toBe('#2563eb');

    const explicitStroke = resolveTestPath(
      { kind: 'customRibbon', style: { stroke: '#111111' } },
      { theme, pathRegistry: customPathRegistry },
    );
    expect(explicitStroke.canonicalPath.isStrokeEnabled).toBe(true);
    expect(explicitStroke.canonicalPath.stroke).toBe('#111111');

    const explicitStrokeWidth = resolveTestPath(
      { kind: 'customRibbon', style: { strokeWidth: 3 } },
      { theme, pathRegistry: customPathRegistry },
    );
    expect(explicitStrokeWidth.canonicalPath.isStrokeEnabled).toBe(true);
    expect(explicitStrokeWidth.canonicalPath.stroke).toBe(theme.tokens.color.foreground.primary);

    const root: CanonicalScopeInheritance = {
      theme,
      scopeDefaults: EMPTY_STYLE_DEFAULTS,
      defaults: theme.defaults,
    };
    const scopeStroke = resolveScopeInheritance({ defaults: { path: { style: { stroke: '#22c55e' } } } }, root);
    const inheritedCustom = resolveTestPath(
      { kind: 'customRibbon' },
      { theme, scopeDefaults: scopeStroke.defaults, pathRegistry: customPathRegistry },
    );
    expect(inheritedCustom.canonicalPath.isStrokeEnabled).toBe(true);
    expect(inheritedCustom.canonicalPath.stroke).toBe('#22c55e');

    // 实例 stroke: 'none' 显式关闭描边
    const disabledByInstance = resolveTestPath(
      { kind: 'customRibbon', style: { stroke: 'none' } },
      { theme, scopeDefaults: scopeStroke.defaults, pathRegistry: customPathRegistry },
    );
    expect(disabledByInstance.canonicalPath.isStrokeEnabled).toBe(false);

    // 主题仅调粗 path.style.strokeWidth 时，不会意外激活自定义填充路径描边
    const thickConnectorsTheme = resolveTheme({
      defaults: { path: { style: { strokeWidth: '$stroke.thick' } } },
    });
    const customUnderThickTheme = resolveTestPath(
      { kind: 'customRibbon' },
      { theme: thickConnectorsTheme, pathRegistry: customPathRegistry },
    );
    expect(customUnderThickTheme.canonicalPath.isStrokeEnabled).toBe(false);

    // reset: true 清掉 Scope 的显式描边后恢复 isStrokeEnabled: false
    const resetScope = resolveScopeInheritance({ defaults: { reset: true } }, scopeStroke);
    const afterReset = resolveTestPath(
      { kind: 'customRibbon' },
      { theme, scopeDefaults: resetScope.defaults, pathRegistry: customPathRegistry },
    );
    expect(afterReset.canonicalPath.isStrokeEnabled).toBe(false);
  });

  it('T07-09: 外部 ThemeDefinition 返回非法 defaults 时在 resolveTheme 期快速失败并给出精确 fieldPath 与自愈建议', () => {
    const assertInvalidDefaults = (
      name: string,
      defaults: unknown,
      expectedPath: ReadonlyArray<string | number>,
      expectedHint?: string,
    ) => {
      const def = defineTheme({
        name,
        resolve: () => ({ defaults: defaults as never }),
      });
      try {
        resolveTheme({ name }, ['theme'], resolveThemeRegistry([def]));
        expect.unreachable(`Expected theme '${name}' to throw RetikzCoreError`);
      } catch (error) {
        expect(error).toBeInstanceOf(RetikzCoreError);
        const coreError = error as RetikzCoreError;
        expect(coreError.code).toBe(RetikzCoreErrorCode.Contract);
        expect(coreError.details.fieldPath).toEqual(expectedPath);
        if (expectedHint !== undefined) {
          expect(coreError.message).toContain(expectedHint);
        }
      }
    };

    assertInvalidDefaults('bad-reset', { reset: true }, ['theme', 'defaults', 'reset'], 'Scope.defaults');
    assertInvalidDefaults('bad-width', { node: { style: { strokeWidth: -1 } } }, [
      'theme',
      'defaults',
      'node',
      'style',
      'strokeWidth',
    ]);
    assertInvalidDefaults(
      'bad-padding-token',
      { node: { layout: { padding: { x: '$spacing.xxl' } } } },
      ['theme', 'defaults', 'node', 'layout', 'padding', 'x'],
      '$spacing.xl',
    );
    assertInvalidDefaults(
      'bad-fill-token',
      { node: { style: { fill: '$color.foregroud.primary' } } },
      ['theme', 'defaults', 'node', 'style', 'fill'],
      '$color.foreground.primary',
    );
    assertInvalidDefaults(
      'bad-gradient-stop',
      { path: { style: { fill: { kind: 'linearGradient', angle: 90, stops: [{ offset: 2, color: '#000' }] } } } },
      ['theme', 'defaults', 'path', 'style', 'fill', 'stops', 0, 'offset'],
    );
    assertInvalidDefaults(
      'bad-shape-radius',
      { node: { shape: { type: 'rectangle', params: { cornerRadius: '$radius.xxl' } } } },
      ['theme', 'defaults', 'node', 'shape', 'type'],
      'Built-in shape type must match its built-in params schema.',
    );
  });

  it('defaults.*.label.color 仅在存在实际消费的标签时惰性解析，并报告合法 Schema 字段路径', () => {
    const theme = resolveTheme({
      defaults: {
        node: { label: { color: '$color.custom.missing' } },
        path: { label: { color: '$color.custom.missing' } },
      },
    });

    // 无标签的节点与路径不受 defaults.*.label.color 影响
    expect(() => resolveTestNode({ type: 'node', text: 'NoLabel' }, { theme })).not.toThrow();
    expect(() => resolveTestPath({}, { theme })).not.toThrow();

    // 显式指定了字符串 textColor 的标签同样不触发未消费的 label.color
    expect(() =>
      resolveTestNode({ type: 'node', label: { text: 'Fixed', textColor: '#111111' } }, { theme }),
    ).not.toThrow();
    expect(() => resolveTestPath({ label: { text: 'Fixed', textColor: '#111111' } }, { theme })).not.toThrow();

    // 消费了 label.color 时按合法 Schema 路径报错（不出现虚构的 label.color）
    try {
      resolveTestNode({ type: 'node', label: { text: 'Cap' } }, { theme, irPath: ['children', 0] });
      expect.unreachable('Expected missing token error');
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzCoreError);
      expect((error as RetikzCoreError).message).toContain('children[0].label.textColor');
    }
    try {
      resolveTestPath({ label: { text: 'Edge' } }, { theme, irPath: ['children', 1] });
      expect.unreachable('Expected missing token error');
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzCoreError);
      expect((error as RetikzCoreError).message).toContain('children[1].label.textColor');
    }
  });

  it('mergeRawStyleDefaults 与 mergeThemes 保持跨通道优先级与单层引用稳定', () => {
    const baseDefaults = {
      node: { style: { stroke: '#111111' as const, fill: '#eeeeee' as const } },
      path: { style: { stroke: '#222222' as const }, mark: { shape: 'circle' as const } },
    };
    const merged = mergeRawStyleDefaults(baseDefaults, {
      style: { stroke: '#ff0000' },
      path: { mark: { scale: 2 } },
    });
    expect(merged?.style?.stroke).toBe('#ff0000');
    expect(merged?.node?.style?.stroke).toBe('#ff0000');
    expect(merged?.node?.style?.fill).toBe('#eeeeee');
    expect(merged?.path?.style?.stroke).toBe('#ff0000');
    expect(merged?.path?.mark).toEqual({ shape: 'circle', scale: 2 });

    // 未触碰通道保持引用复用
    const untouchedNode = mergeRawStyleDefaults(baseDefaults, { path: { mark: { scale: 3 } } });
    expect(untouchedNode?.node).toBe(baseDefaults.node);

    // mergeThemes 单层直接返回原引用
    const single = { mode: 'dark' as const, defaults: baseDefaults };
    expect(mergeThemes(undefined, single, undefined)).toBe(single);
  });

  it('defaults.position.distance 级联、$spacing.* 距离解析、默认 path.label 字体与 contrast 回退主题前景色', () => {
    // 1. 内置默认 nodeDistance = 24，path.label 默认字体为 theme.tokens.font.sans
    const defaultNode = resolveTestNode({ type: 'node', position: { direction: 'right', of: 'A' } });
    expect(defaultNode.layout.position).toEqual({ direction: 'right', of: 'A', distance: 24 });

    const defaultPath = resolveTestPath({ label: { text: 'Edge' } });
    expect(defaultPath.canonicalPath.label?.[0]?.text.font.family).toBe(DEFAULT_CANONICAL_THEME.tokens.font.sans);

    // 2. theme.defaults.position.distance 与 Scope.defaults.position.distance（含负值与 $spacing.*）级联与 reset 行为
    const theme = resolveTheme({
      mode: 'dark',
      tokens: { spacing: 5, font: { lineHeight: 1.5 } },
      defaults: { position: { distance: '$spacing.xl' } }, // 5 * 4 = 20
    });
    const rootInheritance = createRootScopeInheritance(theme);
    expect(
      resolveTestNode(
        { type: 'node', position: { direction: 'right', of: 'A' } },
        { theme, scopeDefaults: rootInheritance.defaults },
      ).layout.position,
    ).toEqual({ direction: 'right', of: 'A', distance: 20 });

    const scopeNeg = resolveScopeInheritance({ defaults: { position: { distance: -12 } } }, rootInheritance);
    expect(
      resolveTestNode(
        { type: 'node', position: { direction: 'bottom', of: 'A' } },
        { theme, scopeDefaults: scopeNeg.defaults },
      ).layout.position,
    ).toEqual({ direction: 'bottom', of: 'A', distance: -12 });

    // reset: ['node'] 不影响 position 通道；reset: ['position'] 与 reset: true 均回落至 theme.defaults.position.distance
    const resetNodeOnly = resolveScopeInheritance({ defaults: { reset: ['node'] } }, scopeNeg);
    expect(
      resolveTestNode(
        { type: 'node', position: { direction: 'bottom', of: 'A' } },
        { theme, scopeDefaults: resetNodeOnly.defaults },
      ).layout.position,
    ).toEqual({ direction: 'bottom', of: 'A', distance: -12 });

    const resetPositionOnly = resolveScopeInheritance({ defaults: { reset: ['position'] } }, scopeNeg);
    expect(
      resolveTestNode(
        { type: 'node', position: { direction: 'bottom', of: 'A' } },
        { theme, scopeDefaults: resetPositionOnly.defaults },
      ).layout.position,
    ).toEqual({ direction: 'bottom', of: 'A', distance: 20 });

    const resetAll = resolveScopeInheritance({ defaults: { reset: true } }, scopeNeg);
    expect(
      resolveTestNode(
        { type: 'node', position: { direction: 'bottom', of: 'A' } },
        { theme, scopeDefaults: resetAll.defaults },
      ).layout.position,
    ).toEqual({ direction: 'bottom', of: 'A', distance: 20 });

    // AtPosition.distance 支持显式 $spacing.*
    expect(
      resolveTestNode(
        { type: 'node', position: { direction: 'left', of: 'A', distance: '$spacing.lg' } },
        { theme, scopeDefaults: scopeNeg.defaults },
      ).layout.position,
    ).toEqual({ direction: 'left', of: 'A', distance: 15 });

    // mergeThemes 保留并覆盖 defaults.position.distance
    const mergedThemes = mergeThemes(
      { defaults: { position: { distance: 40 } } },
      { defaults: { position: { distance: '$spacing.md' } } },
    );
    expect(mergedThemes?.defaults?.position?.distance).toBe('$spacing.md');

    // 3. textColor: 'contrast' 在透明底无法计算时 warning 并回退 theme.tokens.color.foreground.primary（不再是 currentColor）
    const warnings: Array<string> = [];
    const darkContrastNode = resolveNode(
      { type: 'node', text: 'Auto', style: { fill: 'transparent', textColor: 'contrast' } },
      {
        isInlineMathEnabled: false,
        theme,
        shapeRegistry,
        boundaryRegistry,
        patternRegistry,
        round: Math.round,
        irPath: ['children', 0],
        warn: (code, message) => warnings.push(`${code}:${message}`),
      },
    );
    expect(darkContrastNode.text?.color).toBe(theme.tokens.color.foreground.primary);
    expect(warnings.some(w => w.includes('TEXT_AUTO_CONTRAST_UNRESOLVED'))).toBe(true);
  });
});
