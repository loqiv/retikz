import type { CanonicalTheme, ScenePrimitive } from '@retikz/core';
import {
  DEFAULT_CANONICAL_THEME,
  defineTheme,
  getDefaultCoreThemeColors,
  resolveCoreProviderDependencies,
  ThemeMode,
} from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { RetikzLinkError, RetikzLinkErrorCode } from '../../src/errors';
import type { FlowThemeDefinition } from '../../src/flow';
import { createFlowDiagramProviderContribution, defineFlowTheme } from '../../src/flow';
import { resolveFlowDiagramDefinitionOptions, resolveFlowThemeRegistry } from '../../src/flow/providers';
import { resolveFlowDiagram } from '../../src/flow/resolve';
import { compileTestResultWithArtifacts } from '../helpers/compilation';
import { parseTestFlowDiagram } from './fixtures';

const themeWith = (overrides: Partial<CanonicalTheme>): CanonicalTheme => ({
  ...DEFAULT_CANONICAL_THEME,
  ...overrides,
});

const registryOf = (...definitions: ReadonlyArray<FlowThemeDefinition>): ReadonlyMap<string, FlowThemeDefinition> =>
  resolveFlowThemeRegistry(definitions);

describe('Flow 主题 Definition 和注册表', () => {
  it('装配阶段先去重共享的 Diagram 主题引用，同名不同对象仍冲突', () => {
    const shared = { name: 'shared', resolve: () => ({}) };
    const options = { linkThemeDefinitions: [shared] };
    expect(resolveFlowDiagramDefinitionOptions([options, options]).linkThemeDefinitions.get('shared')).toBe(shared);
    expect(() =>
      resolveFlowDiagramDefinitionOptions([options, { linkThemeDefinitions: [{ ...shared }] }]),
    ).toThrowError(
      expect.objectContaining({
        code: RetikzLinkErrorCode.ProviderDefinitionDuplicate,
        details: { capability: 'link-theme', key: 'shared' },
      }),
    );
  });

  it('将确切的 Definition 对象保留为类型标识', () => {
    const definition = {
      name: 'brand',
      resolve: () => ({ node: { style: { opacity: 0.8 } } }),
    } satisfies FlowThemeDefinition;

    expect(defineFlowTheme(definition)).toBe(definition);
  });

  it('删除相同身份的重复数据并拒绝冲突的名称', () => {
    const brand = defineFlowTheme({
      name: 'brand',
      resolve: () => ({ node: { style: { opacity: 0.8 } } }),
    });

    expect([...resolveFlowThemeRegistry([brand, brand]).keys()]).toEqual(['brand']);

    for (const run of [() => resolveFlowThemeRegistry([brand, { ...brand }])]) {
      expect(run).toThrowError(RetikzLinkError);
    }
  });

  it('当 Core 样式缺少同名的 Flow Definition 时，会明确报错', () => {
    const source = parseTestFlowDiagram({
      namespace: 'link',
      type: 'flow',
      nodes: [{ id: 'entity', text: 'Entity' }],
      groups: [],
      layouts: [],
      children: ['entity'],
    });

    try {
      resolveFlowDiagram(source, {
        theme: themeWith({ name: 'missing' }),
        flowThemeDefinitions: registryOf(),
      });

      expect.unreachable('Expected missing Flow Theme failure');
    } catch (error) {
      if (!(error instanceof RetikzLinkError)) throw error;

      expect(error.code).toBe(RetikzLinkErrorCode.ProviderDefinitionNotRegistered);
      expect(error.details).toMatchObject({
        capability: 'flow-theme',
        key: 'missing',
        availableKeys: [],
      });
    }
  });

  it.each([
    [
      'callback error',
      () => {
        throw new Error('external callback failed');
      },
    ],
  ])('以 Definition 为原因包装无效的 %s 输出', (_label, resolve) => {
    const source = parseTestFlowDiagram({
      namespace: 'link',
      type: 'flow',
      nodes: [{ id: 'entity', text: 'Entity' }],
      groups: [],
      layouts: [],
      children: ['entity'],
    });
    const definition = defineFlowTheme({ name: 'invalid', resolve });

    try {
      resolveFlowDiagram(source, {
        theme: themeWith({ name: 'invalid' }),
        flowThemeDefinitions: registryOf(definition),
      });

      expect.unreachable('Expected invalid Flow Theme callback output');
    } catch (error) {
      if (!(error instanceof RetikzLinkError)) throw error;

      expect(error.code).toBe(RetikzLinkErrorCode.ProviderDefinitionCallbackFailed);
      expect(error.details).toMatchObject({ capability: 'flow-theme', key: 'invalid' });
      expect(error.cause).toBeDefined();
    }
  });
});

describe('Flow 主题级联', () => {
  it('按顺序应用命名默认值、作者默认值、Group 布局和项目覆盖', () => {
    const brand = defineFlowTheme({
      name: 'brand',
      resolve: () => ({
        layout: { nodeGap: 8 },
        node: { style: { opacity: 0.4, dashed: true, fill: '#fef3c7', font: { family: 'Inter', size: 12 } } },
      }),
    });
    const source = parseTestFlowDiagram({
      namespace: 'link',
      type: 'flow',
      defaultFlow: {
        layout: { nodeGap: 12, rankGap: 24 },
        node: { style: { fill: 'transparent', opacity: 0.7, font: { size: 16 } }, layout: { margin: 2 } },
      },
      nodes: [
        {
          id: 'entity',
          text: 'Entity',
          style: { opacity: 0, dashed: false, font: { weight: 700 } },
          layout: { margin: 0 },
        },
      ],
      groups: [{ id: 'group', layout: { nodeGap: 20 }, children: ['entity'] }],
      layouts: [],
      children: ['group'],
    });

    const resolved = resolveFlowDiagram(source, {
      theme: themeWith({ name: 'brand' }),
      flowThemeDefinitions: registryOf(brand),
    });
    const group = resolved.elements[0];
    if (group.type !== 'group') throw new Error('Expected Group');

    const entity = group.elements[0];
    if (entity.type !== 'node') throw new Error('Expected Node');

    expect(resolved.layout).toMatchObject({ nodeGap: 12, rankGap: 24 });
    expect(group.layout).toEqual({ nodeGap: 20 });
    expect(entity.style).toMatchObject({
      opacity: 0,
      dashed: false,
      fill: 'transparent',
      font: { weight: 700 },
    });
    expect(entity.layout).toMatchObject({ margin: 0 });
  });

  it.each([
    [ThemeMode.Light, getDefaultCoreThemeColors(ThemeMode.Light).semantic.guide],
    [ThemeMode.Dark, getDefaultCoreThemeColors(ThemeMode.Dark).semantic.guide],
  ] as const)('在 %s 模式下提供内置 Neutral 节点与边基线', (mode, foreground) => {
    const source = parseTestFlowDiagram({
      namespace: 'link',
      type: 'flow',
      nodes: [
        { id: 'plain', text: 'Plain' },
        { id: 'accent', text: 'Accent', style: { color: 'dodgerblue' } },
      ],
      groups: [],
      layouts: [],
      children: ['plain', 'accent'],
      edges: [{ source: 'plain', target: 'accent', label: 'flow' }],
    });
    const resolved = resolveFlowDiagram(source, {
      theme: themeWith({ mode, colors: getDefaultCoreThemeColors(mode) }),
      flowThemeDefinitions: registryOf(),
    });
    const plain = resolved.elements[0];
    const accent = resolved.elements[1];
    if (plain.type !== 'node' || accent.type !== 'node') throw new Error('Expected Nodes');

    expect(plain.style).toEqual({
      color: foreground,
      textColor: 'contrast',
      fill: 0.12,
      stroke: 1,
      strokeWidth: 1,
    });
    expect(accent.style).toEqual({
      color: 'dodgerblue',
      textColor: 'contrast',
      fill: 0.12,
      stroke: 1,
      strokeWidth: 1,
    });
    expect(resolved.edges[0]?.style).toEqual({ stroke: foreground, strokeWidth: 1 });
    expect(resolved.edges[0]?.labelFont).toEqual({ size: 'sm' });
  });

  it('边默认采用 Neutral 灰色描边与箭头，局部 stroke 或 color 覆盖均同步生效', () => {
    const flatten = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
      primitives.flatMap(primitive =>
        primitive.type === 'group' ? [primitive, ...flatten(primitive.children)] : [primitive],
      );
    const source = parseTestFlowDiagram({
      namespace: 'link',
      type: 'flow',
      nodes: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
        { id: 'c', text: 'C' },
      ],
      groups: [],
      layouts: [],
      children: ['a', 'b', 'c'],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c', style: { stroke: '#cf3f3f' } },
        { source: 'a', target: 'c', style: { color: 'green' } },
      ],
    });
    const definitions = resolveCoreProviderDependencies({
      contributions: [createFlowDiagramProviderContribution()],
    });
    const result = compileTestResultWithArtifacts(
      { type: 'scene', version: 1, theme: { mode: ThemeMode.Light }, children: [source] },
      {
        ...definitions,
        padding: 0,
        measureText: text => ({ width: text.length * 8, height: 12, ascent: 9, descent: 3 }),
      },
    );
    const paths = flatten(result.scene.primitives).filter(
      (primitive): primitive is Extract<ScenePrimitive, { type: 'path' }> => primitive.type === 'path',
    );
    const arrowFillOf = (stroke: string) => {
      const edge = paths.find(path => path.stroke === stroke);
      const marker = edge?.arrowEnd?.marker.find(
        (primitive): primitive is Extract<ScenePrimitive, { type: 'path' }> => primitive.type === 'path',
      );
      return marker?.fill;
    };

    expect(arrowFillOf(getDefaultCoreThemeColors(ThemeMode.Light).semantic.guide)).toEqual({ kind: 'contextStroke' });
    expect(arrowFillOf('#cf3f3f')).toEqual({ kind: 'contextStroke' });
    expect(arrowFillOf('green')).toBe('green');
  });

  it('自定义 Core Theme 的 semantic.guide 直接驱动 Neutral 默认节点主色与边描边', () => {
    const source = parseTestFlowDiagram({
      namespace: 'link',
      type: 'flow',
      nodes: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      groups: [],
      layouts: [],
      children: ['a', 'b'],
      edges: [{ source: 'a', target: 'b' }],
    });
    const resolved = resolveFlowDiagram(source, {
      theme: themeWith({
        colors: {
          ...DEFAULT_CANONICAL_THEME.colors,
          semantic: { ...DEFAULT_CANONICAL_THEME.colors.semantic, guide: '#336699' },
        },
      }),
      flowThemeDefinitions: registryOf(),
    });
    const first = resolved.elements[0];
    if (first.type !== 'node') throw new Error('Expected Node');

    expect(first.style.color).toBe('#336699');
    expect(resolved.edges[0]?.style.stroke).toBe('#336699');
  });

  it('Group 局部 theme 覆盖渗透到子分组外壳与子节点，且切换命名主题不泄漏外层主题字段', () => {
    const outerTheme = defineFlowTheme({
      name: 'outer',
      resolve: () => ({
        node: { style: { dashed: true, color: '#2563eb' } },
      }),
    });
    const innerTheme = defineFlowTheme({
      name: 'inner',
      resolve: theme => ({
        group: { border: { stroke: theme.colors.semantic.guide, strokeWidth: 2 } },
        node: { style: { color: '#059669' } },
      }),
    });
    const coreOuter = defineTheme({ name: 'outer', resolve: () => ({}) });
    const coreInner = defineTheme({
      name: 'inner',
      resolve: () => ({ semantic: { guide: '#0d9488' } }),
    });
    const source = parseTestFlowDiagram({
      namespace: 'link',
      type: 'flow',
      theme: { name: 'outer' },
      nodes: [
        { id: 'outside', text: 'Outside' },
        { id: 'inside', text: 'Inside' },
        { id: 'darkLeaf', text: 'DarkLeaf' },
      ],
      groups: [
        {
          id: 'themed',
          theme: { name: 'inner' },
          children: ['inside'],
        },
        {
          id: 'darkZone',
          theme: { mode: ThemeMode.Dark },
          children: ['darkLeaf'],
        },
      ],
      layouts: [],
      children: ['outside', 'themed', 'darkZone'],
    });
    const definitions = resolveCoreProviderDependencies({
      contributions: [
        createFlowDiagramProviderContribution({
          linkThemeDefinitions: [
            { name: 'outer', resolve: () => ({}) },
            { name: 'inner', resolve: () => ({}) },
          ],
          flowThemeDefinitions: [outerTheme, innerTheme],
        }),
      ],
    });
    const result = compileTestResultWithArtifacts(
      { type: 'scene', version: 1, children: [source] },
      {
        ...definitions,
        themeDefinitions: [coreOuter, coreInner],
        padding: 0,
        measureText: text => ({ width: text.length * 8, height: 12, ascent: 9, descent: 3 }),
      },
    );
    const flatten = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
      primitives.flatMap(primitive =>
        primitive.type === 'group' ? [primitive, ...flatten(primitive.children)] : [primitive],
      );
    const rects = flatten(result.scene.primitives).filter(
      (primitive): primitive is Extract<ScenePrimitive, { type: 'rect' }> => primitive.type === 'rect',
    );
    const paths = flatten(result.scene.primitives).filter(
      (primitive): primitive is Extract<ScenePrimitive, { type: 'path' }> => primitive.type === 'path',
    );

    // outside 节点保持 outer 主题的虚线与蓝色主色
    expect(rects.some(rect => rect.stroke === '#2563eb' && (rect.dashPattern?.length ?? 0) > 0)).toBe(true);
    // inside 节点切换为 inner 主题的绿色主色，且不泄漏 outer 主题的 dashed
    expect(rects.some(rect => rect.stroke === '#059669' && (rect.dashPattern?.length ?? 0) === 0)).toBe(true);
    // themed 分组外壳采用 inner 主题的边框色与线宽
    expect(paths.some(path => path.stroke === '#0d9488' && path.strokeWidth === 2)).toBe(true);
    // darkZone 仅覆写 mode 为 dark，纯 resolveFlowDiagram 也会把子节点切到暗色 guide 基线
    const directDark = resolveFlowDiagram(
      parseTestFlowDiagram({
        namespace: 'link',
        type: 'flow',
        nodes: [
          { id: 'light', text: 'Light' },
          { id: 'dark', text: 'Dark' },
        ],
        groups: [{ id: 'g', theme: { mode: ThemeMode.Dark }, children: ['dark'] }],
        layouts: [],
        children: ['light', 'g'],
      }),
      { theme: DEFAULT_CANONICAL_THEME, flowThemeDefinitions: registryOf() },
    );
    const lightNode = directDark.elements[0];
    const darkGroup = directDark.elements[1];
    if (lightNode.type !== 'node' || darkGroup.type !== 'group') throw new Error('Expected node and group');
    const darkNode = darkGroup.elements[0];
    if (darkNode.type !== 'node') throw new Error('Expected dark node');

    expect(lightNode.style.color).toBe(getDefaultCoreThemeColors(ThemeMode.Light).semantic.guide);
    expect(darkNode.style.color).toBe(getDefaultCoreThemeColors(ThemeMode.Dark).semantic.guide);
  });

  it('节点仅指定 color 时，依托 Neutral 基线编译出主色描边、同色浅底与高对比文字色', () => {
    const flatten = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
      primitives.flatMap(primitive =>
        primitive.type === 'group' ? [primitive, ...flatten(primitive.children)] : [primitive],
      );
    const source = parseTestFlowDiagram({
      namespace: 'link',
      type: 'flow',
      nodes: [{ id: 'accent', text: 'Accent', style: { color: 'dodgerblue' } }],
      groups: [],
      layouts: [],
      children: ['accent'],
    });
    const definitions = resolveCoreProviderDependencies({
      contributions: [createFlowDiagramProviderContribution()],
    });
    const warnings: Array<unknown> = [];
    const result = compileTestResultWithArtifacts(
      { type: 'scene', version: 1, theme: { mode: ThemeMode.Light }, children: [source] },
      {
        ...definitions,
        padding: 0,
        measureText: text => ({ width: text.length * 8, height: 12, ascent: 9, descent: 3 }),
        onWarn: warning => {
          warnings.push(warning);
        },
      },
    );
    const primitives = flatten(result.scene.primitives);
    const box = primitives.find(
      (primitive): primitive is Extract<ScenePrimitive, { type: 'rect' }> => primitive.type === 'rect',
    );
    const label = primitives.find(
      (primitive): primitive is Extract<ScenePrimitive, { type: 'text' }> =>
        primitive.type === 'text' && primitive.lines.some(line => line.text === 'Accent'),
    );

    expect(box?.stroke).toBe('#1e90ff');
    expect(box?.fill).not.toBe('#1e90ff');
    expect(box?.fill).not.toBe('dodgerblue');
    expect(box?.fill).not.toBe('transparent');
    expect(label?.fill).toBe('#000000');
    expect(warnings).toEqual([]);
  });
});
