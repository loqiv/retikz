import type { ScenePrimitive } from '@retikz/core';
import { resolveCoreProviderDependencies } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import * as Flow from '../../src/flow';
import { compileTestResultWithArtifacts } from '../helpers/compilation';

const compileFlow = (source: unknown, options: Flow.FlowDiagramDefinitionOptions = {}) => {
  const flow = Flow.FlowDiagramSchema.parse(source);
  const definitions = resolveCoreProviderDependencies({
    contributions: [Flow.createFlowDiagramProviderContribution(options)],
  });

  return compileTestResultWithArtifacts(
    { type: 'scene', version: 1, children: [flow] },
    {
      ...definitions,
      padding: 0,
      measureText: text => ({ width: text.length * 8, height: 12, ascent: 9, descent: 3 }),
    },
  );
};

const artifactOf = (output: ReturnType<typeof compileFlow>) => {
  const envelope = output.artifacts.find(artifact => artifact.namespace === 'link' && artifact.type === 'flow');
  return Flow.FlowDiagramArtifactSchema.parse(envelope?.value);
};

const flattenPrimitives = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
  primitives.flatMap(primitive =>
    primitive.type === 'group' ? [primitive, ...flattenPrimitives(primitive.children)] : [primitive],
  );

const textPrimitive = (primitives: ReadonlyArray<ScenePrimitive>, text: string) =>
  flattenPrimitives(primitives).find(
    (primitive): primitive is Extract<ScenePrimitive, { type: 'text' }> =>
      primitive.type === 'text' && primitive.lines.some(line => line.text === text),
  );

const baseFlow = {
  namespace: 'link',
  type: 'flow',
  nodes: [{ id: 'source', text: 'Source' }],
  groups: [],
  layouts: [],
  children: ['source'],
};

describe('Flow 默认值和正式的 Source 片段', () => {
  it.each([undefined, 0, 48])('使用低于自动范围的自定义轴默认值，但继承编写的父间隙：%s', gap => {
    const inputs: Array<Flow.InputFlowLayoutComputation> = [];
    const definition = Flow.defineFlowLayout({
      ...Flow.layeredFlowLayoutDefinition,
      name: 'custom-axis-spacing',
      defaults: { ...Flow.layeredFlowLayoutDefinition.defaults, placementGap: { horizontal: 60, vertical: 24 } },
      layout: (input, context) => {
        inputs.push(input);
        return Flow.layeredFlowLayoutDefinition.layout(input, context);
      },
    });
    compileFlow(
      {
        ...baseFlow,
        nodes: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
        groups: [{ id: 'group', children: ['grid'] }],
        layouts: [
          { kind: 'linear', id: 'outer', direction: 'right', gap, children: ['group'] },
          {
            kind: 'grid',
            id: 'grid',
            gap: gap === undefined ? undefined : { row: 0, column: gap },
            children: ['a', 'b'],
            placements: [['a', 'b']],
          },
        ],
        children: ['outer'],
      },
      { flowLayouts: [definition], defaultFlowLayout: definition.name },
    );
    const outer = inputs[0].elements[0];
    if (outer.kind !== 'layout') throw new Error('Expected Layout');

    expect(outer.placement).toMatchObject({ gap: gap ?? 60 });

    const group = outer.elements[0];
    if (group.kind !== 'group') throw new Error('Expected Group');

    const grid = group.elements[0];
    if (grid.kind !== 'layout') throw new Error('Expected Grid');

    expect(grid.placement).toMatchObject({ gap: { row: gap === undefined ? 24 : 0, column: gap ?? 60 } });
  });

  it.each(['right', 'left', 'down', 'up'] as const)('使用物理轴默认值进行 %s 放置，而不更改自动布局', direction => {
    const inputs: Array<Flow.InputFlowLayoutComputation> = [];
    const definition = Flow.defineFlowLayout({
      ...Flow.layeredFlowLayoutDefinition,
      name: 'observe-axis-defaults',
      layout: (input, context) => {
        inputs.push(input);
        return Flow.layeredFlowLayoutDefinition.layout(input, context);
      },
    });
    compileFlow(
      {
        ...baseFlow,
        nodes: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
        groups: [{ id: 'outer', children: ['lane'] }],
        layouts: [{ kind: 'linear', id: 'lane', direction, children: ['a', 'b'] }],
        children: ['outer'],
      },
      { flowLayouts: [definition], defaultFlowLayout: definition.name },
    );

    expect(inputs[0].layout).toMatchObject({ nodeGap: 48, rankGap: 48 });

    const outer = inputs[0].elements[0];
    if (outer.kind !== 'group') throw new Error('Expected Group');

    expect(outer.layout).toMatchObject({ nodeGap: 48, rankGap: 48 });

    const lane = outer.elements[0];
    if (lane.kind !== 'layout') throw new Error('Expected Layout');

    expect(lane.placement).toMatchObject({ gap: direction === 'down' || direction === 'up' ? 32 : 48 });
  });

  it.each([undefined, 0, 48, 19])('通过嵌套布局：%s，仅将编写的 nodeGap 继承到 Grid 中', nodeGap => {
    const inputs: Array<Flow.InputFlowLayoutComputation> = [];
    const definition = Flow.defineFlowLayout({
      ...Flow.layeredFlowLayoutDefinition,
      name: 'observe-grid-defaults',
      layout: (input, context) => {
        inputs.push(input);
        return Flow.layeredFlowLayoutDefinition.layout(input, context);
      },
    });
    compileFlow(
      {
        ...baseFlow,
        defaultFlow: { layout: { nodeGap } },
        nodes: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
        layouts: [
          { kind: 'linear', id: 'outer', direction: 'right', children: ['grid'] },
          { kind: 'grid', id: 'grid', children: ['a', 'b'], placements: [['a'], ['b']] },
        ],
        children: ['outer'],
      },
      { flowLayouts: [definition], defaultFlowLayout: definition.name },
    );
    const outer = inputs[0].elements[0];
    if (outer.kind !== 'layout') throw new Error('Expected Layout');

    const grid = outer.elements[0];
    if (grid.kind !== 'layout') throw new Error('Expected Grid');

    expect(grid.placement).toMatchObject({ gap: { row: nodeGap ?? 32, column: nodeGap ?? 48 } });
  });

  it('接受表示、Diagram 默认值、Flow 默认值和正式路由并往返它们', () => {
    const source = {
      namespace: 'link',
      type: 'flow',
      presentation: {
        title: {
          text: 'Pipeline',
          style: { textColor: '#0f172a', font: { size: 18 } },
          layout: { textAlign: 'start', maxTextWidth: 320 },
        },
        description: { text: 'Service graph', style: { opacity: 0 }, layout: { lineHeight: 14 } },
      },
      defaultLink: {
        presentation: { title: { style: { font: { size: 22 } } } },
        frame: {
          padding: 0,
          titleDescriptionGap: 0,
          headingMainGap: 0,
          drawingLegendGap: 0,
          background: { fill: 'none' },
          border: { stroke: 'none' },
          cornerRadius: 0,
        },
      },
      defaultFlow: {
        layout: { nodeGap: 12, rankGap: 24 },
        node: { style: { font: { size: 14 } }, layout: { maxTextWidth: 180 } },
        group: { padding: 12, caption: { title: { font: { size: 12 } } } },
        edge: { style: { strokeWidth: 2 }, labelFont: { size: 11 } },
      },
      layout: { direction: 'right', nodeGap: 20, rankGap: 40 },
      routing: { kind: 'orthogonal', cornerRadius: 9 },
      nodes: [
        { id: 'source', text: 'Source', style: { font: { size: 14 } }, layout: { maxTextWidth: 120 } },
        { id: 'target', text: 'Target' },
      ],
      groups: [
        {
          id: 'group',
          layout: { direction: 'down', nodeGap: 8, rankGap: 16 },
          routing: { kind: 'orthogonal', cornerRadius: 4 },
          caption: { title: { text: 'Group', font: { size: 12 } } },
          children: ['source'],
        },
      ],
      layouts: [
        { kind: 'linear' as const, id: 'lane', direction: 'down', gap: 4, align: 'center', children: ['target'] },
      ],
      children: ['group', 'lane'],
      edges: [
        {
          source: 'source',
          target: 'target',
          label: 'edge',
          style: { stroke: '#334155' },
          sourceMarker: { color: '#334155' },
          labelTextForeground: '#475569',
          labelFont: { size: 10 },
          labelOpacity: 0.8,
          routing: { kind: 'straight' },
        },
      ],
    };

    const parsed = Flow.FlowDiagramSchema.parse(source);

    const expected = { ...source, position: [0, 0] };
    expect(parsed).toEqual(expected);
    expect(JSON.parse(JSON.stringify(parsed))).toEqual(expected);
  });

  it('拒绝遗留字段和错位字段及其真实 schema 路径和键', () => {
    const presentation = Flow.FlowDiagramSchema.safeParse({
      ...baseFlow,
      presentation: { title: 'Legacy title' },
    });

    expect(presentation.success).toBe(false);

    if (presentation.success) return;

    expect(presentation.error.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: ['presentation', 'title'] })]),
    );

    const legacy = Flow.FlowDiagramSchema.safeParse({
      ...baseFlow,
      diagramTheme: { frame: { padding: 0 } },
      flowThemeTokens: { 'flow.layout.nodeGap': 1 },
      flowTheme: { layout: { nodeGap: 1 } },
    });

    expect(legacy.success).toBe(false);

    if (legacy.success) return;

    const legacyIssue = legacy.error.issues.find(
      issue => issue.code === 'unrecognized_keys' && issue.path.length === 0,
    );

    expect(legacyIssue).toMatchObject({
      keys: expect.arrayContaining(['diagramTheme', 'flowThemeTokens', 'flowTheme']),
    });

    const groupLayout = Flow.FlowDiagramSchema.safeParse({
      ...baseFlow,
      groups: [{ id: 'group', layout: { direction: 'right', routing: { kind: 'straight' } }, children: ['source'] }],
      children: ['group'],
    });

    expect(groupLayout.success).toBe(false);

    if (groupLayout.success) return;

    expect(groupLayout.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ['groups', 0, 'layout'],
          keys: expect.arrayContaining(['routing']),
        }),
      ]),
    );

    const relationLayout = Flow.FlowDiagramSchema.safeParse({
      ...baseFlow,
      nodes: [
        { id: 'source', text: 'Source' },
        { id: 'target', text: 'Target' },
      ],
      children: ['source', 'target'],
      edges: [{ source: 'source', target: 'target', layout: { routing: { kind: 'straight' } } }],
    });

    expect(relationLayout.success).toBe(false);

    if (relationLayout.success) return;

    expect(relationLayout.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ['edges', 0],
          keys: expect.arrayContaining(['layout']),
        }),
      ]),
    );

    const defaults = Flow.FlowDiagramSchema.safeParse({
      ...baseFlow,
      defaultFlow: { layout: { direction: 'right', routing: { kind: 'straight' } } },
    });

    expect(defaults.success).toBe(false);

    if (defaults.success) return;

    expect(defaults.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ['defaultFlow', 'layout'],
          keys: expect.arrayContaining(['direction', 'routing']),
        }),
      ]),
    );
  });

  it('仅创建编写的演示区域并应用 Diagram 标题默认值', () => {
    const output = compileFlow({
      ...baseFlow,
      presentation: { title: { text: 'Pipeline' } },
      defaultLink: { presentation: { title: { style: { font: { size: 22 } } } } },
    });
    const artifact = artifactOf(output);
    const title = textPrimitive(output.scene.primitives, 'Pipeline');

    expect(artifact.regions.title).toBeDefined();
    expect(artifact.regions.description).toBeUndefined();
    expect(title).toEqual(expect.objectContaining({ fontSize: 22 }));
  });

  it('通过嵌套的 Layout 从最近的公共 Group 范围获取路由', () => {
    const source = {
      namespace: 'link',
      type: 'flow',
      layout: { direction: 'right', nodeGap: 16, rankGap: 32 },
      routing: { kind: 'straight' },
      nodes: [
        { id: 'source', text: 'Source' },
        { id: 'target', text: 'Target' },
      ],
      groups: [
        {
          id: 'group',
          routing: { kind: 'orthogonal', cornerRadius: 9 },
          children: ['lane'],
        },
      ],
      layouts: [{ kind: 'linear' as const, id: 'lane', direction: 'right', gap: 0, children: ['source', 'target'] }],
      children: ['group'],
      edges: [{ source: 'source', target: 'target' }],
    };
    const inputs: Array<Flow.InputFlowLayoutComputation> = [];
    const layout = Flow.defineFlowLayout({
      ...Flow.layeredFlowLayoutDefinition,
      name: 'observe-routing',
      layout: (input, context) => {
        inputs.push(input);
        return Flow.layeredFlowLayoutDefinition.layout(input, context);
      },
    });
    const output = compileFlow(source, { flowLayouts: [layout], defaultFlowLayout: layout.name });
    const artifact = artifactOf(output);

    expect(inputs).toHaveLength(1);
    expect(inputs[0]?.edges[0]?.routing).toEqual({ kind: 'orthogonal', cornerRadius: 9 });
    expect(artifact.edges[0]?.route).toMatchObject({ kind: 'orthogonal', cornerRadius: 9 });

    const straightOnly = Flow.defineFlowLayout({
      ...layout,
      name: 'straight-only',
      capabilities: { ...layout.capabilities, routing: [{ kind: 'straight' }] },
    });

    expect(() => compileFlow(source, { flowLayouts: [straightOnly], defaultFlowLayout: straightOnly.name })).toThrow();
    expect(inputs).toHaveLength(1);
  });

  it('整体替换 Entity Node 字体，同时按字段补全 Relation labelFont', () => {
    const output = compileFlow({
      namespace: 'link',
      type: 'flow',
      defaultFlow: {
        node: { style: { font: { family: 'EntityWholeFont', size: 16, weight: 700 } } },
        edge: { labelFont: { family: 'RelationLabelFont', size: 16, weight: 700 } },
      },
      nodes: [
        { id: 'source', text: 'Source', style: { font: { size: 12 } } },
        { id: 'target', text: 'Target' },
      ],
      groups: [],
      layouts: [],
      children: ['source', 'target'],
      edges: [{ source: 'source', target: 'target', label: 'edge', labelFont: { size: 13 } }],
    });
    const entity = textPrimitive(output.scene.primitives, 'Source');
    const label = textPrimitive(output.scene.primitives, 'edge');

    expect(entity).toEqual(expect.objectContaining({ fontSize: 12 }));
    expect(entity?.fontFamily).not.toBe('EntityWholeFont');
    expect(entity?.fontWeight).not.toBe(700);
    expect(label).toEqual(expect.objectContaining({ fontFamily: 'RelationLabelFont', fontSize: 13, fontWeight: 700 }));
  });

  it.each([{}, { size: undefined }])('当编写字体为空时，保留标题默认值：%j', font => {
    const output = compileFlow({
      namespace: 'link',
      type: 'flow',
      defaultFlow: { group: { caption: { title: { font: { family: 'CaptionFont', size: 19, weight: 700 } } } } },
      nodes: [{ id: 'node', text: 'Node' }],
      groups: [{ id: 'group', caption: { title: { text: 'Caption', font } }, children: ['node'] }],
      layouts: [],
      children: ['group'],
    });

    expect(textPrimitive(output.scene.primitives, 'Caption')).toMatchObject({
      fontFamily: 'CaptionFont',
      fontSize: 19,
      fontWeight: 700,
    });
  });

  it('在应用本地覆盖之前，通过 Group 和 Layout 继承显式祖先间距', () => {
    const inputs: Array<Flow.InputFlowLayoutComputation> = [];
    const layout = Flow.defineFlowLayout({
      ...Flow.layeredFlowLayoutDefinition,
      name: 'observe-spacing',
      layout: (input, context) => {
        inputs.push(input);
        return Flow.layeredFlowLayoutDefinition.layout(input, context);
      },
    });
    compileFlow(
      {
        namespace: 'link',
        type: 'flow',
        defaultFlow: { layout: { nodeGap: 12, rankGap: 24 } },
        layout: { direction: 'right', nodeGap: 50, rankGap: 60 },
        nodes: [{ id: 'node', text: 'Node' }],
        groups: [
          { id: 'outer', children: ['lane'] },
          { id: 'inner', layout: { nodeGap: 0 }, children: ['node'] },
        ],
        layouts: [{ kind: 'linear' as const, id: 'lane', direction: 'down', children: ['inner'] }],
        children: ['outer'],
      },
      { flowLayouts: [layout], defaultFlowLayout: layout.name },
    );
    const outer = inputs[0]?.elements[0];
    if (outer.kind !== 'group') throw new Error('Expected outer Group');

    const lane = outer.elements[0];
    if (lane.kind !== 'layout') throw new Error('Expected Layout');

    const inner = lane.elements[0];
    if (inner.kind !== 'group') throw new Error('Expected inner Group');

    expect(outer.layout).toMatchObject({ direction: 'right', nodeGap: 50, rankGap: 60 });
    expect(lane.layout).toMatchObject({ direction: 'down', nodeGap: 50, rankGap: 60 });
    expect(inner.layout).toMatchObject({ direction: 'down', nodeGap: 0, rankGap: 60 });
  });
});
