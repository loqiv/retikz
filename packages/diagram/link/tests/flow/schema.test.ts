import { describe, expect, it } from 'vitest';

import { FlowDiagramSchema, FlowRoutingSchema } from '../../src/flow';

describe('Flow 折弯编写', () => {
  it('结构互斥区分对称弯曲与切线弯曲并拒绝混写参数族', () => {
    expect(FlowRoutingSchema.parse({ kind: 'bend' })).toEqual({ kind: 'bend' });

    const symmetric = { kind: 'bend', bendDirection: 'right', bendAngle: 0 };
    expect(FlowRoutingSchema.parse(JSON.parse(JSON.stringify(symmetric)))).toEqual(symmetric);

    const tangent = { kind: 'bend', outAngle: 45, looseness: 2 };
    expect(FlowRoutingSchema.parse(JSON.parse(JSON.stringify(tangent)))).toEqual(tangent);

    const mixed = { kind: 'bend', bendDirection: 'right', bendAngle: 0, outAngle: 45, looseness: 2 };
    expect(FlowRoutingSchema.safeParse(mixed).success).toBe(false);
    expect(FlowRoutingSchema.safeParse({ kind: 'bend', looseness: 2 }).success).toBe(false);
  });

  it.each([-180, 180, Infinity])('拒绝其场内无效的弯曲角度 %s', bendAngle => {
    const parsed = FlowRoutingSchema.safeParse({ kind: 'bend', bendAngle });

    expect(parsed.success).toBe(false);

    if (!parsed.success) {
      const issues = parsed.error.issues.flatMap(issue =>
        issue.code === 'invalid_union' ? issue.errors.flat() : [issue],
      );

      expect(issues.some(issue => issue.path.join('.') === 'bendAngle')).toBe(true);
    }
  });
});

const completeFlow = {
  namespace: 'link',
  type: 'flow',
  id: 'ir-centric',
  nodes: [
    {
      id: 'sugar',
      text: 'Sugar JSX',
      rank: 0,
      style: {
        fill: '#eff6ff',
        textColor: '#1e3a8a',
        font: { size: 14, weight: 600 },
      },
      layout: { textAlign: 'middle', minimumSize: { width: 96, height: 40 }, margin: { x: 4, y: 2 } },
    },
    {
      id: 'ir',
      text: ['IR (JSON)', { text: 'Portable source', fill: 'gray' }],
      style: { fill: '#ffffff', stroke: '#94a3b8', font: { weight: 700 } },
      layout: { minimumSize: { width: 180, height: 48 } },
    },
  ],
  groups: [
    {
      id: 'compile',
      caption: { title: { text: 'Compile', textColor: '#334155', opacity: 0.9, font: { weight: 600 } } },
      rank: 1,
      layout: {
        direction: 'down',
        nodeGap: 12,
        rankGap: 24,
      },
      routing: { kind: 'orthogonal', cornerRadius: 6 },
      padding: 12,
      background: { fill: '#f8fafc' },
      border: { stroke: '#cbd5e1', strokeWidth: 1 },
      cornerRadius: 8,
      overflow: 'visible',

      children: ['pipeline'],
    },
  ],
  layouts: [{ kind: 'linear' as const, id: 'pipeline', direction: 'down', gap: 12, align: 'center', children: ['ir'] }],
  children: ['sugar', 'compile'],
  edges: [
    {
      source: 'sugar',
      target: 'ir',
      label: 'normalize',
      direction: 'forward',
      style: {
        stroke: '#475569',
        strokeWidth: 2,
        dashPattern: [4, 2],
      },
      targetMarker: { fill: '#475569', opacity: 1 },
      labelTextForeground: '#334155',
      routing: { kind: 'orthogonal', cornerRadius: 4 },
    },
  ],
  layout: { direction: 'right', nodeGap: 18 },
  routing: { kind: 'orthogonal', cornerRadius: 8 },
  defaultFlow: {
    layout: { nodeGap: 16, rankGap: 32 },
    node: { style: { fill: '#ffffff', opacity: 0.95 }, layout: { minimumSize: 48, margin: 4 } },
    group: { padding: 12 },
    edge: { style: { strokeWidth: 2, opacity: { stroke: 0.8 } } },
  },
} as const;

describe('Flow Source 的 schema', () => {
  it('默认省略的目录为空数组，同时保留所需的成员', () => {
    const source = {
      namespace: 'link',
      type: 'flow',
      nodes: [{ id: 'item', text: 'Item' }],
      children: ['item'],
    };
    expect(FlowDiagramSchema.parse(source)).toEqual({ ...source, position: [0, 0], groups: [], layouts: [] });
    expect(FlowDiagramSchema.safeParse({ ...source, nodes: [] }).success).toBe(false);
    expect(FlowDiagramSchema.safeParse({ ...source, children: [] }).success).toBe(false);
  });

  it('节点与 defaultFlow.node 完整支持 Core fillRule/lineCap/lineJoin 与 textWrap/textOverflow 原子字段', () => {
    const parsed = FlowDiagramSchema.parse({
      namespace: 'link',
      type: 'flow',
      defaultFlow: {
        node: {
          style: { fillRule: 'evenodd', lineCap: 'round', lineJoin: 'bevel' },
          layout: { textWrap: 'nowrap', textOverflow: { mode: 'ellipsis', maxLines: 2 } },
        },
      },
      nodes: [
        {
          id: 'item',
          text: 'Atomic styling',
          style: { fillRule: 'nonzero', lineCap: 'square', lineJoin: 'round' },
          layout: { textWrap: 'wrap', textOverflow: { mode: 'clip', maxLines: 1 } },
        },
      ],
      children: ['item'],
    });

    expect(parsed.defaultFlow?.node?.style).toEqual({ fillRule: 'evenodd', lineCap: 'round', lineJoin: 'bevel' });
    expect(parsed.defaultFlow?.node?.layout).toEqual({
      textWrap: 'nowrap',
      textOverflow: { mode: 'ellipsis', maxLines: 2 },
    });
    expect(parsed.nodes[0].style).toEqual({ fillRule: 'nonzero', lineCap: 'square', lineJoin: 'round' });
    expect(parsed.nodes[0].layout).toEqual({ textWrap: 'wrap', textOverflow: { mode: 'clip', maxLines: 1 } });
  });

  it('拒绝已移除的 Graph 规则、角色与状态字段', () => {
    expect(
      FlowDiagramSchema.safeParse({
        namespace: 'link',
        type: 'flow',
        graphRules: [{ type: 'entity', style: { color: 'dodgerblue' } }],
        nodes: [{ id: 'node', text: 'Node' }],
        children: ['node'],
      }).success,
    ).toBe(false);
    expect(
      FlowDiagramSchema.safeParse({
        namespace: 'link',
        type: 'flow',
        nodes: [{ id: 'node', text: 'Node', role: 'activity' }],
        children: ['node'],
      }).success,
    ).toBe(false);
    expect(
      FlowDiagramSchema.safeParse({
        namespace: 'link',
        type: 'flow',
        nodes: [{ id: 'node', text: 'Node', status: 'success' }],
        children: ['node'],
      }).success,
    ).toBe(false);
    expect(
      FlowDiagramSchema.safeParse({
        ...completeFlow,
        edges: [{ source: 'sugar', target: 'ir', group: 'g' }],
      }).success,
    ).toBe(false);
  });

  it('解析平面目录 Source 并往返而不改变它', () => {
    const parsed = FlowDiagramSchema.parse(completeFlow);

    expect(parsed).toEqual({ ...completeFlow, position: [0, 0] });
    expect(JSON.parse(JSON.stringify(parsed))).toEqual(parsed);
    expect(Object.keys(parsed).at(-1)).toBe('children');
    expect(JSON.stringify(parsed)).not.toContain('parentId');
    expect(JSON.stringify(parsed)).not.toContain('members');
  });

  it('接受所需的空组，同时保持实体和每个子列表非空', () => {
    const parsed = FlowDiagramSchema.parse({
      namespace: 'link',
      type: 'flow',
      nodes: [{ id: 'only', text: 'Only' }],
      groups: [],
      layouts: [],
      children: ['only'],
    });

    expect(parsed.groups).toEqual([]);
  });

  it('接受 Core 兼容的多行 Entity 文本，不带元素类型判别字段', () => {
    const text = [
      'Frontend form',
      { text: 'Complete user details', fill: 'gray', font: { size: 'sm' } },
      { segments: [{ text: 'Field ' }, { tex: 'x' }] },
    ];
    const parsed = FlowDiagramSchema.parse({
      namespace: 'link',
      type: 'flow',
      nodes: [
        {
          id: 'form',
          text,
          layout: { textAlign: 'start', lineHeight: 18, maxTextWidth: 160 },
        },
      ],
      groups: [],
      layouts: [],
      children: ['form'],
    });

    expect(parsed.nodes[0]).toMatchObject({
      id: 'form',
      text,
      layout: { textAlign: 'start', lineHeight: 18, maxTextWidth: 160 },
    });
  });

  it('接受非空白 Core TextBlock 作为 Relation 标签', () => {
    const label = ['编译', { text: '生成 Scene', fill: 'gray' }];
    const parsed = FlowDiagramSchema.parse({
      namespace: 'link',
      type: 'flow',
      nodes: [
        { id: 'source', text: 'Source' },
        { id: 'target', text: 'Target' },
      ],
      groups: [],
      layouts: [],
      children: ['source', 'target'],
      edges: [{ source: 'source', target: 'target', label }],
    });

    expect(parsed.edges?.[0]?.label).toEqual(label);
  });

  it('保持 Group 可见，并为 Layout 提供单独的封闭 schema', () => {
    const source = {
      namespace: 'link',
      type: 'flow',
      nodes: [{ id: 'entity', text: 'Entity' }],
      groups: [],
      layouts: [
        { kind: 'linear' as const, id: 'layout', direction: 'left', gap: 8, align: 'end', children: ['entity'] },
      ],
      children: ['layout'],
    };

    expect(FlowDiagramSchema.parse(source)).toEqual({ ...source, position: [0, 0] });
    expect(
      FlowDiagramSchema.safeParse({
        ...source,
        layouts: [{ ...source.layouts[0], label: 'Not visible' }],
      }).success,
    ).toBe(false);
    expect(
      FlowDiagramSchema.safeParse({
        ...source,
        layouts: [{ ...source.layouts[0], style: { padding: 8 } }],
      }).success,
    ).toBe(false);
    expect(
      FlowDiagramSchema.safeParse({
        ...source,
        layouts: [{ kind: 'linear' as const, id: 'layout', children: ['entity'] }],
      }).success,
    ).toBe(false);
    expect(
      FlowDiagramSchema.safeParse({
        ...source,
        groups: [{ kind: 'visible', id: 'group', children: ['entity'] }],
        layouts: [],
        children: ['group'],
      }).success,
    ).toBe(false);
  });

  it('接受直接 Entity 项宽度策略并拒绝无效值', () => {
    const source = {
      namespace: 'link',
      type: 'flow',
      nodes: [{ id: 'entity', text: 'Entity', layout: { width: 80 } }],
      groups: [],
      layouts: [
        {
          kind: 'linear' as const,
          id: 'layout',
          direction: 'down',
          itemWidth: 'match-largest' as const,
          children: ['entity'],
        },
      ],
      children: ['layout'],
    };

    expect(FlowDiagramSchema.parse(source)).toEqual({ ...source, position: [0, 0] });
    expect(FlowDiagramSchema.safeParse({ ...source, layouts: [{ ...source.layouts[0], itemWidth: 0 }] }).success).toBe(
      false,
    );
    expect(
      FlowDiagramSchema.safeParse({ ...source, layouts: [{ ...source.layouts[0], itemWidth: 'largest' }] }).success,
    ).toBe(false);
  });

  it.each([
    { type: 'relation', source: 'sugar', target: 'ir' },
    { id: 'sugar-to-ir', source: 'sugar', target: 'ir' },
  ])('拒绝冗余的 Flow 关系标识字段：%j', relation => {
    expect(FlowDiagramSchema.safeParse({ ...completeFlow, edges: [relation] }).success).toBe(false);
  });

  it.each([
    { ...completeFlow, unknown: true },
    { ...completeFlow, nodes: [] },
    { ...completeFlow, children: [] },
    { ...completeFlow, layouts: [{ kind: 'linear' as const, id: 'empty', direction: 'right', children: [] }] },
    { ...completeFlow, edges: [] },
    { ...completeFlow, nodes: [{ type: 'entity', id: 'typed', text: 'Typed' }] },
    { ...completeFlow, nodes: [{ id: '', text: 'blank id' }] },
    { ...completeFlow, nodes: [{ id: 'blank-text', text: '' }] },
    { ...completeFlow, nodes: [{ id: 'blank-lines', text: ['', { text: ' ' }] }] },
    { ...completeFlow, nodes: [{ id: 'blank-segments', text: [{ segments: [{ text: ' ' }, { tex: ' ' }] }] }] },
    { ...completeFlow, nodes: [{ id: 'negative-rank', text: 'x', rank: -1 }] },
    { ...completeFlow, flowTheme: {} },
    { ...completeFlow, flowThemeTokens: {} },
    {
      namespace: 'link',
      type: 'flow',
      nodes: [{ id: 'entity', text: 'Entity' }],
      groups: [{ id: 'g', children: ['entity'] }],
      layouts: [],
    },
    {
      namespace: 'link',
      type: 'flow',
      elements: [{ type: 'entity', id: 'legacy', text: 'Legacy' }],
    },
  ])('拒绝非规范、空或无效的 Source 输入：%j', input => {
    expect(FlowDiagramSchema.safeParse(input).success).toBe(false);
  });

  it('扁平 Flow 图可省略 children / groups / layouts，且支持空覆盖对象', () => {
    const flat = FlowDiagramSchema.parse({
      namespace: 'link',
      type: 'flow',
      nodes: [
        { id: 'a', text: 'A', style: {}, layout: {} },
        { id: 'b', text: 'B' },
      ],
      edges: [{ source: 'a', target: 'b', style: {} }],
      layout: {},
    });
    expect(flat.children).toBeUndefined();
    expect(flat.groups).toEqual([]);
    expect(flat.layouts).toEqual([]);
  });

  it.each([
    { id: 'position', text: 'x', position: [0, 0] },
    { id: 'shape', text: 'x', style: { shape: 'circle' } },
    { id: 'padding', text: 'x', style: { padding: 8 } },
    { id: 'boundary', text: 'x', style: { boundary: 'rectangle' } },
  ])('拒绝 Entity 声明上的 Graph 几何图形：%j', entity => {
    expect(
      FlowDiagramSchema.safeParse({
        namespace: 'link',
        type: 'flow',
        nodes: [entity],
        groups: [],
        layouts: [],
        children: [entity.id],
      }).success,
    ).toBe(false);
  });

  it('拒绝不受支持的 Flow Block 声明', () => {
    expect(
      FlowDiagramSchema.safeParse({
        namespace: 'link',
        type: 'flow',
        nodes: [{ id: 'entity', text: 'Entity' }],
        groups: [],
        layouts: [],
        blocks: [{ id: 'block', title: { text: 'Block' } }],
        children: ['entity'],
      }).success,
    ).toBe(false);
  });

  it.each([
    {
      source: 'sugar',
      target: 'ir',
      route: [
        [0, 0],
        [10, 0],
      ],
    },
  ])('拒绝根边上仅 Graph 的路由字段：%j', edge => {
    expect(FlowDiagramSchema.safeParse({ ...completeFlow, edges: [edge] }).success).toBe(false);
  });

  it.each([
    { node: { style: { shape: 'circle' } } },
    { block: { layout: { minWidth: 160 } } },
    { layout: { nodeGap: -1 } },
    { layout: { direction: 'right' } },
    { edge: { routing: { kind: 'straight' } } },
  ])('拒绝结构性或无效的 Flow 默认值：%j', defaultFlow => {
    expect(FlowDiagramSchema.safeParse({ ...completeFlow, defaultFlow }).success).toBe(false);
  });

  it('拒绝不支持的结构化 Flow Block 主题切片', () => {
    expect(
      FlowDiagramSchema.safeParse({
        namespace: 'link',
        type: 'flow',
        nodes: [{ id: 'entity', text: 'Entity' }],
        groups: [],
        layouts: [],
        children: ['entity'],
        defaultFlow: { block: { layout: { minWidth: 160 } } },
      }).success,
    ).toBe(false);
  });
});
