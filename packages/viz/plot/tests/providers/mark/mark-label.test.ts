import type { IRNode, IRPath, IRScope } from '@retikz/core';
import { readFieldPath } from '@retikz/data';
import { describe, expect, it } from 'vitest';

import { defineChannel } from '../../../src/contract';
import type { PlotsLoweringOptions } from '../../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../../src/pipeline/expand/lower';
import type { IRPlot } from '../../../src/schemas';
import { PlotSchema } from '../../../src/schemas';
import { compileTestResult } from '../../helpers/compilation';
import { measureLabel } from '../../helpers/text-measurement';

const opts: PlotsLoweringOptions = { layout: { width: 200, height: 100 } };

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions = opts,
): IRScope => lowerPlotWithDataArtifact(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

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

describe('契约标记宿主标签下沉', () => {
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
  it('path-mark-host-path-label：PathMark label lowering 到 core Path.label', () => {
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

  it('路径标记宿主路径标签接受规范的侧面名称', () => {
    const root = expandOf(
      baseSpec([
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { label: { text: 'trend', position: 'midway', side: 'top' } },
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

    expect(path.label).toEqual({ text: 'trend', position: 'midway', side: 'top' });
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

  it('endpoint-link-host-label：LinkMark 顶层 label lowering 到 core Path.label', () => {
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

describe('标签字段样式和简写', () => {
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
});

const collectNodes = (scope: IRScope): Array<IRNode> =>
  scope.children.flatMap(child =>
    child.type === 'node' ? [child as IRNode] : child.type === 'scope' ? collectNodes(child as IRScope) : [],
  );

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

describe('标签依赖关系和目标契约', () => {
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

  it('组合字段 placement=inside 与固定 pin=true 时直接透传给 Core 处理，不触发 Plot 告警', () => {
    const warnings: Array<{ code: string; channel: string }> = [];
    const root = expandOf(
      fixedDomains([constantPoint({ placement: 'placement' }, { text: 'x', pin: true })]),
      { d: [{ placement: 'inside' }] },
      {
        ...opts,
        onWarning: warning => warnings.push({ code: warning.code, channel: warning.channel }),
      },
    );
    expect(collectNodes(root)[0].label).toEqual({ text: 'x', pin: true, placement: 'inside' });
    expect(warnings).toEqual([]);
  });

  it('当较早的标签缺少内容且无固定回退时，不会改变样式索引', () => {
    const root = expandOf(fixedDomains([constantPoint(['missing', { text: 'name', font: { size: 'size' } }], {})]), {
      d: [{ missing: null, name: 'second', size: 15 }],
    });
    expect(collectNodes(root)[0].label).toEqual({ text: 'second', font: { size: 15 } });
  });

  it('对自定义标签通道使用相同的注册表和依赖路径', () => {
    const definition = defineChannel<boolean>({
      channel: 'emphasis',
      resolve: (_context, binding) => ({
        resolver: row => readFieldPath(row, typeof binding === 'string' ? binding : binding.field) === 'high',
      }),
      deliver: {
        nodeLabel: (label, value) => {
          label.font = { ...label.font, weight: value ? 'bold' : 'normal' };
        },
      },
    });
    const root = expandOf(
      fixedDomains([constantPoint({ channels: { emphasis: 'active' } })]),
      { d: [{ active: 'high' }, { active: 'low' }] },
      { ...opts, definitions: { channels: [definition] } },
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
  });
});

it('使用角度字段控制节点标签旋转并保留固定 keepUpright 策略', () => {
  const root = expandOf(fixedDomains([constantPoint({ rotate: 'angle' }, { text: 'fixed', keepUpright: true })]), {
    d: [{ angle: 180 }],
  });
  expect(collectNodes(root)[0].label).toEqual({ text: 'fixed', keepUpright: true, rotate: 180 });
});

it('将编码的字体叶子编译到与固定标签值相同的测量场景中', () => {
  const encoded = expandOf(fixedDomains([constantPoint({ font: { size: 'size', weight: 'weight' } })]), {
    d: [{ size: 24, weight: 700 }],
  });
  const fixed = expandOf(fixedDomains([constantPoint(undefined, { text: 'fixed', font: { size: 24, weight: 700 } })]), {
    d: [],
  });
  const compile = (scope: IRScope) => compileTestResult({ version: 1, type: 'scene', children: [scope] }).scene;
  expect(compile(encoded)).toEqual(compile(fixed));
});

it('encodings.label.rotate 接受关键字（tangent/radial/none）与数值角度', () => {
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
  const layer = expandOf(plot, {
    d: [
      { x: 1, y: 2, name: 'A', rot: 'tangent' },
      { x: 3, y: 4, name: 'B', rot: 'radial' },
      { x: 5, y: 6, name: 'C', rot: 'none' },
      { x: 7, y: 8, name: 'D', rot: 45 },
    ],
  }).children[0] as IRScope;
  const nodes = layer.children as Array<IRNode>;
  expect(nodes.map(node => (node.label as { rotate?: unknown } | undefined)?.rotate)).toEqual([
    'tangent',
    'radial',
    'none',
    45,
  ]);
});
