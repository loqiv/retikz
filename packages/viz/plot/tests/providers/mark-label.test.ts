import type { IRNode, IRNodeLabel, IRPath, IRScope } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { defineChannel, PlotWarningCode } from '../../src/contract';
import type { PlotsLoweringOptions } from '../../src/pipeline';
import { defineMarkLower, lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

const opts: PlotsLoweringOptions = { layout: { width: 200, height: 100 } };

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions = opts,
): IRScope => lowerPlotCandidate(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const markLayer = (root: IRScope, index: number): IRScope => root.children[index] as IRScope;

const collectPaths = (layer: IRScope): Array<IRPath> => {
  const out: Array<IRPath> = [];

  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const node = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (node.type === 'path') out.push(node as IRPath);
      else if (node.type === 'scope' && node.children) walk(node.children);
    }
  };

  walk(layer.children);

  return out;
};

const collectNodes = (scope: IRScope): Array<IRNode> =>
  scope.children.flatMap(child =>
    child.type === 'node' ? [child as IRNode] : child.type === 'scope' ? collectNodes(child as IRScope) : [],
  );

const baseSpec = (marks: unknown): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks,
    guides: [],
  });

const constantPoint = (label: unknown, properties: unknown = 'fixed') => ({
  type: 'point',
  encodings: { position: { x: { value: 0 }, y: { value: 0 } }, label },
  properties: { label: properties },
});

const fixedDomains = (marks: unknown): IRPlot => {
  const spec = baseSpec(marks);
  return {
    ...spec,
    scales: [
      { type: 'linear', name: 'x', domain: [0, 1] },
      { type: 'linear', name: 'y', domain: [0, 1] },
    ],
  };
};

describe('标记宿主标签下沉', () => {
  const BAR_ROWS = {
    d: [
      { month: 'Jan', revenue: 1234.5 },
      { month: 'Feb', revenue: 980 },
    ],
  };

  const intervalSpec = (extra: Record<string, unknown> = {}, id?: string): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          ...(id !== undefined ? { id } : {}),
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
          ...extra,
        },
      ],
      guides: [],
    });

  it('interval 宿主 label 写入每个 datum Node.label 且不新建额外节点', () => {
    const spec = intervalSpec({
      encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } }, label: { text: 'revenue' } },
      properties: { label: { position: 'top', distance: 6 } },
    });
    const nodes = collectNodes(expandOf(spec, BAR_ROWS));

    expect(nodes).toHaveLength(2);
    for (const node of nodes) {
      expect(node.label).toMatchObject({ position: 'top', distance: 6 });
    }
    expect((nodes[0].label as { text: string }).text).toBe('1234.5');
    expect((nodes[1].label as { text: string }).text).toBe('980');
  });

  it('interval 宿主 label 支持数值 displayFormat 与运行时 resolveLabel 覆盖且 IR 可序列化', () => {
    const formattedSpec = intervalSpec({
      encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } }, label: { text: 'revenue' } },
      properties: { label: { displayFormat: ',.0f' } },
    });
    const formattedNodes = collectNodes(expandOf(formattedSpec, BAR_ROWS));
    expect((formattedNodes[0].label as { text: string }).text).toBe('1,235');
    expect((formattedNodes[1].label as { text: string }).text).toBe('980');

    const runtimeSpec = intervalSpec(
      {
        encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } }, label: { text: 'revenue' } },
        properties: { label: { displayFormat: ',.0f' } },
      },
      'bars',
    );
    const layer = expandOf(runtimeSpec, BAR_ROWS, {
      ...opts,
      resolveLabel: { bars: row => `${row.month}=${row.revenue}` },
    });
    expect((collectNodes(layer)[0].label as { text: string }).text).toBe('Jan=1234.5');
    expect(JSON.stringify(layer)).not.toContain('function');
  });

  it('每个标签按自己的时间字段格式化', () => {
    const spec = baseSpec([
      {
        type: 'point',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, label: [{ text: 'date' }, { text: 'date' }] },
        properties: { label: [{ displayFormat: '%Y-%m' }, { displayFormat: '%Y' }] },
      },
    ]);
    const root = expandOf(
      {
        ...spec,
        data: {
          reference: 'd',
          model: [
            { name: 'x', type: 'continuous' },
            { name: 'y', type: 'continuous' },
            { name: 'date', type: 'temporal' },
          ],
        },
      },
      { d: [{ x: 1, y: 2, date: Date.UTC(2026, 10, 1) }] },
    );
    expect(collectNodes(root)[0].label).toMatchObject([{ text: '2026-11' }, { text: '2026' }]);
  });

  it('端点链接优先使用行标签回调', () => {
    const spec = baseSpec([
      {
        id: 'link',
        type: 'link',
        encodings: {
          label: { text: 'label' },
          from: { x: { field: 'x' }, y: { field: 'y' } },
          to: { x: { field: 'u' }, y: { field: 'v' } },
        },
      },
    ]);
    const root = expandOf(
      spec,
      { d: [{ x: 0, y: 0, u: 1, v: 1, label: 'source' }] },
      { ...opts, resolveLabel: { link: () => 'override' } },
    );
    expect(collectPaths(root)[0].label).toMatchObject({ text: 'override' });
  });

  it('PathMark label 下沉到 core Path.label 且不污染子步骤', () => {
    const root = expandOf(
      baseSpec([
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { label: { text: 'trend', position: 'midway', side: 'top', sloped: true } },
        },
      ]),
      {
        d: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      },
    );

    const [path] = collectPaths(markLayer(root, 0));

    expect(path.label).toEqual({ text: 'trend', position: 'midway', side: 'top', sloped: true });
    expect(path.children.some(step => 'label' in step && step.label !== undefined)).toBe(false);
  });

  it('在下沉过程中保留多行路径标签文本块', () => {
    const root = expandOf(
      baseSpec([
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: {
            label: { text: ['first line', { segments: [{ text: 'trend ' }, { tex: 'x' }] }], position: 'midway' },
          },
        },
      ]),
      {
        d: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      },
    );

    const [path] = collectPaths(markLayer(root, 0));

    expect(path.label).toEqual({
      text: ['first line', { segments: [{ text: 'trend ' }, { tex: 'x' }] }],
      position: 'midway',
    });
  });

  it('LinkMark 顶层 label 下沉到 core Path.label', () => {
    const root = expandOf(
      baseSpec([
        {
          type: 'link',
          encodings: {
            label: { text: 'label' },
            from: { x: { field: 'sourceX' }, y: { field: 'sourceY' } },
            to: { x: { field: 'targetX' }, y: { field: 'targetY' } },
          },
          properties: { label: { position: 0.5, side: 'top' } },
        },
      ]),
      {
        d: [{ sourceX: 0, sourceY: 0, targetX: 1, targetY: 1, label: 'A to B' }],
      },
    );

    const [path] = collectPaths(markLayer(root, 0));

    expect(path.label).toEqual({ text: 'A to B', position: 0.5, side: 'top' });
    expect(path.children.some(step => 'label' in step && step.label !== undefined)).toBe(false);
  });

  it('LinkMark 标签下沉到 Ribbon kindOptions.label', () => {
    const root = expandOf(
      baseSpec([
        {
          type: 'link',
          encodings: {
            from: { x: { field: 'sourceX' }, y: { field: 'sourceY' } },
            to: { x: { field: 'targetX' }, y: { field: 'targetY' } },
          },
          properties: {
            label: { text: 'flow', position: 'midway', side: 'center', sloped: true },
            kind: 'ribbon',
            ribbon: { width: { kind: 'fixed', value: 12 } },
          },
        },
      ]),
      {
        d: [{ sourceX: 0, sourceY: 0, targetX: 1, targetY: 1 }],
      },
    );

    const [ribbon] = collectPaths(markLayer(root, 0));

    expect(ribbon.kind).toBe('ribbon');
    expect(ribbon.kindOptions).toMatchObject({ width: { kind: 'fixed', value: 12 } });
    expect(ribbon.kindOptions?.label).toEqual({
      text: 'flow',
      position: 'midway',
      side: 'center',
      sloped: true,
    });
    expect(ribbon.label).toBeUndefined();
  });
});

describe('标签字段样式、依赖与自定义通道契约', () => {
  it('在下沉之前保留混合标签索引并映射字体叶', () => {
    const root = expandOf(
      baseSpec([
        {
          type: 'path',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: ['name', { text: 'value', font: { size: 'size', weight: 'weight' }, position: 'pos' }],
          },
          properties: { label: ['fallback', { font: { family: 'serif' }, side: 'bottom', distance: 9 }] },
        },
      ]),
      {
        d: [
          { x: 0, y: 0, name: 'A', value: 42, size: 18, weight: 700, pos: 0.25 },
          { x: 1, y: 1, name: 'B', value: 99, size: 30, weight: 400, pos: 0.75 },
        ],
      },
    );
    expect(collectPaths(markLayer(root, 0))[0].label).toEqual([
      { text: 'A' },
      {
        text: '42',
        font: { family: 'serif', size: 18, weight: 700 },
        position: 0.25,
        side: 'bottom',
        distance: 9,
      },
    ]);
  });

  it('缺失的样式数据回退到固定属性并发出告警', () => {
    const warnings: Array<{ code: string; channel: string }> = [];
    const root = expandOf(
      baseSpec([
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, label: { font: { size: 'size' } } },
          properties: { label: { text: 'constant', font: { size: 12 } } },
        },
      ]),
      {
        d: [
          { x: 0, y: 0, size: null },
          { x: 1, y: 1, size: 18 },
        ],
      },
      { ...opts, onWarning: warning => warnings.push({ code: warning.code, channel: warning.channel }) },
    );
    expect(collectPaths(markLayer(root, 0))[0].label).toEqual({ text: 'constant', font: { size: 12 } });
    expect(warnings).toEqual([{ code: 'missing-channel-value', channel: 'label.font.size' }]);
  });

  it('仅样式字段创建真实的行实例，空结果保持为空', () => {
    const spec = fixedDomains([constantPoint({ font: { size: 'size' } })]);
    expect(collectNodes(expandOf(spec, { d: [{ size: 12 }, { size: 24 }] })).map(node => node.label)).toEqual([
      { text: 'fixed', font: { size: 12 } },
      { text: 'fixed', font: { size: 24 } },
    ]);
    expect(collectNodes(expandOf(spec, { d: [] }))).toHaveLength(0);
  });

  it('常量简写产生没有数据的单个标签', () => {
    const spec = fixedDomains([constantPoint(undefined)]);
    expect(collectNodes(expandOf(spec, { d: [] }))[0].label).toEqual({ text: 'fixed' });
  });

  it('解析数字字体比例并保留固定字体族与字形配置', () => {
    const spec = fixedDomains([
      constantPoint(
        {
          font: {
            size: { field: 'value', scale: 'fontSize' },
            weight: { field: 'value', scale: 'weight' },
          },
        },
        { text: 'fixed', font: { family: 'serif', style: 'italic' } },
      ),
    ]);
    spec.scales.push(
      { type: 'linear', name: 'fontSize', domain: [0, 10], range: [10, 30] },
      { type: 'linear', name: 'weight', domain: [0, 10], range: [400, 800] },
    );
    const nodes = collectNodes(expandOf(spec, { d: [{ value: 5 }] }));
    expect(nodes[0].label).toEqual({
      text: 'fixed',
      font: { size: 20, weight: 600, family: 'serif', style: 'italic' },
    });
  });

  it('独立于宿主映射标签颜色和标量不透明度', () => {
    const spec = fixedDomains([constantPoint({ textColor: { field: 'category', scale: 'colors' }, opacity: 'alpha' })]);
    spec.scales.push({ type: 'ordinal', name: 'colors', domain: ['a', 'b'], range: ['red', 'blue'] });
    const labels = collectNodes(
      expandOf(spec, {
        d: [
          { category: 'a', alpha: 0 },
          { category: 'b', alpha: 10 },
        ],
      }),
    ).map(node => node.label);
    expect(labels).toEqual([
      { text: 'fixed', textColor: 'red', opacity: 0.2 },
      { text: 'fixed', textColor: 'blue', opacity: 1 },
    ]);
  });

  it('当较早的标签缺少内容且无固定回退时，不会改变样式索引', () => {
    const root = expandOf(fixedDomains([constantPoint(['missing', { text: 'name', font: { size: 'size' } }], {})]), {
      d: [{ missing: null, name: 'second', size: 15 }],
    });
    expect(collectNodes(root)[0].label).toEqual({ text: 'second', font: { size: 15 } });
  });

  it('对自定义标签通道使用相同的注册表与 MarkLowerDefinition.patch.nodeLabel 路径', () => {
    const definition = defineChannel<boolean>({
      channel: 'emphasis',
      bind: ctx => ({
        evaluate: row => ctx.read(row) === 'high',
      }),
    });
    const emphasisPatch = defineMarkLower({
      name: 'emphasis-label-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        nodeLabel: (label, ctx) => {
          const value = ctx.labelChannel(ctx.labelIndex, 'emphasis');
          if (typeof value === 'boolean') {
            label.font = { ...label.font, weight: value ? 'bold' : 'normal' };
          }
        },
      },
    });
    const mark = { ...constantPoint({ channels: { emphasis: 'active' } }), lower: 'emphasis-label-patch' };
    const root = expandOf(
      fixedDomains([mark]),
      { d: [{ active: 'high' }, { active: 'low' }] },
      { ...opts, definitions: { channels: [definition], markLowers: [emphasisPatch] } },
    );
    expect(collectNodes(root).map(node => node.label)).toEqual([
      { text: 'fixed', font: { weight: 'bold' } },
      { text: 'fixed', font: { weight: 'normal' } },
    ]);
  });

  it('拒绝原始标签位置未注册的目标和未知比例', () => {
    expect(() =>
      expandOf(fixedDomains([constantPoint({ channels: { unknown: 'value' } })]), { d: [{ value: 1 }] }),
    ).toThrow(/label\[0\].unknown/);
    expect(() =>
      expandOf(fixedDomains([constantPoint({ font: { size: { field: 'value', scale: 'missing' } } })]), {
        d: [{ value: 1 }],
      }),
    ).toThrow(/label\[0\].font.size/);

    // label.font.size 含负下界 range 时，绑定期仅检查有限数，逐行正值映射正常生效且非正行安全跳过
    const mixedFontSizeSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 1] },
        { type: 'linear', name: 'y', domain: [0, 1] },
        { type: 'linear', name: 'fs', domain: [0, 10], range: [-4, 16] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { value: 0 }, y: { value: 0 } },
            label: { font: { size: { field: 'v', scale: 'fs' } } },
          },
          properties: { label: { text: 'T', font: { size: 12 } } },
        },
      ],
    });
    const mixedFontNodes = collectNodes(expandOf(mixedFontSizeSpec, { d: [{ v: 0 }, { v: 10 }] }));
    expect((mixedFontNodes[0].label as IRNodeLabel).font?.size).toBe(12);
    expect((mixedFontNodes[1].label as IRNodeLabel).font?.size).toBe(16);
  });

  it('使用角度与关键字字段控制节点标签旋转并保留固定 keepUpright 策略', () => {
    const numericRoot = expandOf(
      fixedDomains([constantPoint({ rotate: 'angle' }, { text: 'fixed', keepUpright: true })]),
      { d: [{ angle: 180 }] },
    );
    expect(collectNodes(numericRoot)[0].label).toEqual({ text: 'fixed', keepUpright: true, rotate: 180 });

    const plot: IRPlot = {
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10] },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: { text: 'name', rotate: 'rot' },
          },
          properties: { label: { position: 'top' } },
        },
      ],
    };
    const nodes = (
      expandOf(plot, {
        d: [
          { x: 1, y: 2, name: 'A', rot: 'tangent' },
          { x: 3, y: 4, name: 'B', rot: 'radial' },
          { x: 5, y: 6, name: 'C', rot: 'none' },
          { x: 7, y: 8, name: 'D', rot: 45 },
        ],
      }).children[0] as IRScope
    ).children as Array<IRNode>;
    expect(nodes.map(node => (node.label as { rotate?: unknown } | undefined)?.rotate)).toEqual([
      'tangent',
      'radial',
      'none',
      45,
    ]);
  });

  it('将编码的字体叶子编译到与固定标签值相同的测量场景中', () => {
    const encoded = expandOf(fixedDomains([constantPoint({ font: { size: 'size', weight: 'weight' } })]), {
      d: [{ size: 24, weight: 700 }],
    });
    const fixed = expandOf(
      fixedDomains([constantPoint(undefined, { text: 'fixed', font: { size: 24, weight: 700 } })]),
      {
        d: [],
      },
    );
    const compile = (scope: IRScope) => compileTestResult({ version: 1, type: 'scene', children: [scope] }).scene;
    expect(compile(encoded)).toEqual(compile(fixed));
  });

  it('自定义标签补丁支持属性删除提交、抛错时嵌套属性回滚、nodeLabel/pathLabel 宿主分派与缺失诊断归因计数', () => {
    // 1. 成功时属性删除被完整同步到最终标签对象
    const stripDistance = defineChannel<boolean>({
      channel: 'stripDistance',
      bind: ctx => ({
        evaluate: row => ctx.read(row) === 'yes',
      }),
    });
    const stripDistancePatch = defineMarkLower({
      name: 'strip-distance-patch',
      mode: 'patch',
      patch: {
        nodeLabel: (label, ctx) => {
          if (ctx.labelChannel(ctx.labelIndex, 'stripDistance') === true) delete label.distance;
        },
        pathLabel: (label, ctx) => {
          if (ctx.labelChannel(ctx.labelIndex, 'stripDistance') === true) delete label.distance;
        },
      },
    });

    const nodeDeletionRoot = expandOf(
      fixedDomains([
        {
          ...constantPoint(
            { channels: { stripDistance: 'flag' } },
            { text: 'fixed', distance: 12, font: { weight: 'normal' } },
          ),
          lower: 'strip-distance-patch',
        },
      ]),
      { d: [{ flag: 'yes' }, { flag: 'no' }] },
      { ...opts, definitions: { channels: [stripDistance], markLowers: [stripDistancePatch] } },
    );
    const nodeLabels = collectNodes(nodeDeletionRoot).map(node => node.label as IRNodeLabel);
    expect(nodeLabels[0]).not.toHaveProperty('distance');
    expect(nodeLabels[1].distance).toBe(12);

    // 2. pathLabel 宿主正确分派
    const pathSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 1] },
        { type: 'linear', name: 'y', domain: [0, 1] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          lower: 'strip-distance-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: { channels: { stripDistance: 'flag' } },
          },
          properties: { label: { text: 'series', distance: 8 } },
        },
      ],
    });
    const pathRoot = expandOf(
      pathSpec,
      {
        d: [
          { x: 0, y: 0, flag: 'yes' },
          { x: 1, y: 1, flag: 'yes' },
        ],
      },
      { ...opts, definitions: { channels: [stripDistance], markLowers: [stripDistancePatch] } },
    );
    const [pathLabel] = collectPaths(pathRoot).map(path => path.label as { text: string; distance?: number });
    expect(pathLabel.text).toBe('series');
    expect(pathLabel).not.toHaveProperty('distance');

    // 3. 自定义标签补丁原地修改嵌套 font.weight 再抛错时，原嵌套对象不被污染且保留 cause
    const rawLabelBoom = new Error('writer exploded');
    const throwingLabelChannel = defineChannel<string>({
      channel: 'boomFont',
      bind: ctx => ({
        evaluate: row => {
          const raw = ctx.read(row);
          return typeof raw === 'string' ? raw : undefined;
        },
      }),
    });
    let liveEmittedLabel: IRNodeLabel | undefined;
    let liveEmittedFont: IRNodeLabel['font'] | undefined;
    const throwingLabelPatch = defineMarkLower({
      name: 'boom-font-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: node => {
          liveEmittedLabel = node.label as IRNodeLabel | undefined;
          liveEmittedFont = liveEmittedLabel?.font;
        },
        nodeLabel: (label, ctx) => {
          const value = ctx.labelChannel(ctx.labelIndex, 'boomFont');
          if (label.font !== undefined && typeof value === 'string') {
            label.font.weight = 'bold';
            label.font.family = value;
          }
          label.opacity = 0.25;
          delete (label as { position?: unknown }).position;
          throw rawLabelBoom;
        },
      },
    });
    const originalFont = { weight: 'normal' as const, family: 'sans' };
    const boomSpec = fixedDomains([
      {
        id: 'm1',
        type: 'point',
        lower: 'boom-font-patch',
        encodings: { position: { x: { value: 0 }, y: { value: 0 } }, label: { channels: { boomFont: 'tone' } } },
        properties: { label: { text: 'fixed', position: 'top', font: originalFont } },
      },
    ]);
    let caughtLabelError: unknown;
    try {
      expandOf(
        boomSpec,
        { d: [{ tone: 'mono' }] },
        { ...opts, definitions: { channels: [throwingLabelChannel], markLowers: [throwingLabelPatch] } },
      );
    } catch (error) {
      caughtLabelError = error;
    }
    expect(caughtLabelError).toBeInstanceOf(Error);
    expect((caughtLabelError as Error).message).toMatch(/Mark "m1" label\[0\]: mark lower label patch failed/);
    expect((caughtLabelError as Error & { cause?: unknown }).cause).toBe(rawLabelBoom);
    // 校验的是实际已发射的 live Core IRNodeLabel 与其嵌套 font 引用，证明草稿隔离在抛错时完整回滚
    expect(liveEmittedLabel).toBeDefined();
    expect(liveEmittedLabel).toMatchObject({ text: 'fixed', position: 'top' });
    expect(liveEmittedLabel?.opacity).toBeUndefined();
    expect(liveEmittedFont).toEqual({ weight: 'normal', family: 'sans' });

    // 4. 方法形态自定义标签 evaluate 访问 this.descriptor 时保持 receiver 不丢失
    const methodReceiverChannel = defineChannel<string>({
      channel: 'methodTag',
      bind: ctx => ({
        descriptor: {
          channel: 'methodTag',
          field: ctx.field.name,
          scaleType: 'ordinal',
          domain: ['ok'],
          range: ['#2563eb'],
        },
        evaluate(row) {
          return this.descriptor && ctx.read(row) === 'ok' ? '#2563eb' : undefined;
        },
      }),
    });
    const methodReceiverPatch = defineMarkLower({
      name: 'method-tag-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        nodeLabel: (label, ctx) => {
          const value = ctx.labelChannel(ctx.labelIndex, 'methodTag');
          if (typeof value === 'string') label.textColor = value as `#${string}`;
        },
      },
    });
    const receiverSpec = fixedDomains([
      {
        id: 'mRecv',
        type: 'point',
        lower: 'method-tag-patch',
        encodings: { position: { x: { value: 0 }, y: { value: 0 } }, label: { channels: { methodTag: 'flag' } } },
        properties: { label: { text: 'fixed' } },
      },
    ]);
    const receiverRoot = expandOf(
      receiverSpec,
      { d: [{ flag: 'ok' }] },
      { ...opts, definitions: { channels: [methodReceiverChannel], markLowers: [methodReceiverPatch] } },
    );
    const [receiverLabel] = collectNodes(receiverRoot).map(node => node.label as IRNodeLabel);
    expect(receiverLabel.textColor).toBe('#2563eb');

    // 5. 自定义 node 补丁抛出原始 Error 时统一包装并保留 cause
    const rawNodeBoom = new Error('node writer exploded');
    const throwingNodeChannel = defineChannel<string>({
      channel: 'boomNode',
      bind: ctx => ({
        evaluate: row => {
          const raw = ctx.read(row);
          return typeof raw === 'string' ? raw : undefined;
        },
      }),
    });
    const throwingNodePatch = defineMarkLower({
      name: 'boom-node-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (_node, ctx) => {
          ctx.channel('boomNode');
          throw rawNodeBoom;
        },
      },
    });
    const nodeBoomSpec = fixedDomains([
      {
        id: 'mNodeBoom',
        type: 'point',
        lower: 'boom-node-patch',
        encodings: { position: { x: { value: 0 }, y: { value: 0 } }, channels: { boomNode: 'tone' } },
      },
    ]);
    let caughtNodeError: unknown;
    try {
      expandOf(
        nodeBoomSpec,
        { d: [{ tone: 'x' }] },
        { ...opts, definitions: { channels: [throwingNodeChannel], markLowers: [throwingNodePatch] } },
      );
    } catch (error) {
      caughtNodeError = error;
    }
    expect(caughtNodeError).toBeInstanceOf(Error);
    expect((caughtNodeError as Error).message).toMatch(/Mark "mNodeBoom" lower "boom-node-patch": node patch failed/);
    expect((caughtNodeError as Error & { cause?: unknown }).cause).toBe(rawNodeBoom);

    // 6. 缺失值行级诊断归因与计数精确（channel = 'label.safeTag', labelIndex = 0, affectedRows = 2）
    const safeLabelChannel = defineChannel<string>({
      channel: 'safeTag',
      bind: ctx => ({
        evaluate: row => {
          const raw = ctx.read(row);
          return typeof raw === 'string' ? raw : undefined;
        },
      }),
    });
    const safeLabelPatch = defineMarkLower({
      name: 'safe-tag-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        nodeLabel: (label, ctx) => {
          const value = ctx.labelChannel(ctx.labelIndex, 'safeTag');
          if (typeof value === 'string') label.textColor = value as `#${string}`;
        },
      },
    });
    const diagSpec = fixedDomains([
      {
        id: 'mDiag',
        type: 'point',
        lower: 'safe-tag-patch',
        encodings: { position: { x: { value: 0 }, y: { value: 0 } }, label: { channels: { safeTag: 'tone' } } },
        properties: { label: { text: 'fixed' } },
      },
    ]);
    const diagResult = lowerPlotCandidate(
      diagSpec,
      { d: [{ tone: '#111' }, { tone: null }, { tone: undefined }] },
      {
        ...opts,
        definitions: { channels: [safeLabelChannel], markLowers: [safeLabelPatch] },
        warnings: Object.values(PlotWarningCode),
        textMeasurer: measureLabel,
      },
    );
    const labelWarning = diagResult.warnings.find(warning => warning.channel === 'label.safeTag');
    expect(labelWarning).toBeDefined();
    expect(labelWarning?.count).toBe(2);
    expect(labelWarning?.labelIndex).toBe(0);
    expect(labelWarning?.field).toBe('tone');

    // 7. 稀疏多标签隔离回归：label[0] 缺失被跳过、label[1] 自定义补丁改嵌套 font 后抛错时，nodeLabel 与 pathLabel 双宿主均不污染基础配置并保留精确下标 label[1]
    const dualHostBoom = new Error('dual-host boom');
    const dualThrowingChannel = defineChannel<string>({
      channel: 'dualBoom',
      bind: ctx => ({
        evaluate: row => {
          const raw = ctx.read(row);
          return typeof raw === 'string' ? raw : undefined;
        },
      }),
    });
    const dualThrowingPatch = defineMarkLower({
      name: 'dual-boom-patch',
      mode: 'patch',
      patch: {
        nodeLabel: (label, ctx) => {
          const value = ctx.labelChannel(ctx.labelIndex, 'dualBoom');
          if (label.font !== undefined && typeof value === 'string') label.font.family = value;
          throw dualHostBoom;
        },
        pathLabel: (label, ctx) => {
          const value = ctx.labelChannel(ctx.labelIndex, 'dualBoom');
          if (label.font !== undefined && typeof value === 'string') label.font.family = value;
          throw dualHostBoom;
        },
      },
    });

    const sparseNodeFont = { weight: 'normal' as const, family: 'sans' };
    const sparseNodeSpec = fixedDomains([
      {
        id: 'mSparseNode',
        type: 'point',
        lower: 'dual-boom-patch',
        encodings: {
          position: { x: { value: 0 }, y: { value: 0 } },
          label: [{ text: 'missingText' }, { channels: { dualBoom: 'tone' } }],
        },
        properties: { label: [{}, { text: 'second', font: sparseNodeFont }] },
      },
    ]);
    let sparseNodeErr: unknown;
    try {
      expandOf(
        sparseNodeSpec,
        { d: [{ missingText: null, tone: 'mutated' }] },
        { ...opts, definitions: { channels: [dualThrowingChannel], markLowers: [dualThrowingPatch] } },
      );
    } catch (error) {
      sparseNodeErr = error;
    }
    expect(sparseNodeErr).toBeInstanceOf(Error);
    expect((sparseNodeErr as Error).message).toMatch(/Mark "mSparseNode" label\[1\]/);
    expect((sparseNodeErr as Error & { cause?: unknown }).cause).toBe(dualHostBoom);
    expect(sparseNodeFont).toEqual({ weight: 'normal', family: 'sans' });

    const sparsePathFont = { weight: 'normal' as const, family: 'sans' };
    const sparsePathSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 1] },
        { type: 'linear', name: 'y', domain: [0, 1] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          id: 'mSparsePath',
          type: 'path',
          lower: 'dual-boom-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            label: [{ text: 'missingText' }, { channels: { dualBoom: 'tone' } }],
          },
          properties: { label: [{}, { text: 'second', font: sparsePathFont }] },
        },
      ],
    });
    let sparsePathErr: unknown;
    try {
      expandOf(
        sparsePathSpec,
        {
          d: [
            { x: 0, y: 0, missingText: null, tone: 'mutated' },
            { x: 1, y: 1, missingText: null, tone: 'mutated' },
          ],
        },
        { ...opts, definitions: { channels: [dualThrowingChannel], markLowers: [dualThrowingPatch] } },
      );
    } catch (error) {
      sparsePathErr = error;
    }
    expect(sparsePathErr).toBeInstanceOf(Error);
    expect((sparsePathErr as Error).message).toMatch(/Mark "mSparsePath" label\[1\]/);
    expect((sparsePathErr as Error & { cause?: unknown }).cause).toBe(dualHostBoom);
    expect(sparsePathFont).toEqual({ weight: 'normal', family: 'sans' });
  });
});
