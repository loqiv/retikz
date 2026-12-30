import type { IRNode, IRScope } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { defineChannel } from '../../src/contract';
import type { PlotsLoweringOptions } from '../../src/pipeline';
import { defineMarkLower, lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

type Datasets = Record<string, Array<Record<string, unknown>>>;

const WIDTH = 400;

const HEIGHT = 300;

const expandOf = (
  spec: IRPlot,
  datasets: Datasets,
  options: PlotsLoweringOptions = { layout: { width: WIDTH, height: HEIGHT } },
): IRScope => lowerPlotCandidate(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const nodesOf = (layer: IRScope): Array<IRNode> => {
  const out: Array<IRNode> = [];

  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const node = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (node.type === 'node') out.push(child as IRNode);
      else if (node.type === 'scope' && node.children) walk(node.children);
    }
  };

  walk(layer.children);

  return out;
};

const textSpec = (extra: Record<string, unknown> = {}): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [{ type: 'point', encodings: { position: { x: { field: 'px' }, y: { field: 'py' } } }, ...extra }],
    guides: [],
  });

const POINT_ROWS: Datasets = {
  d: [
    { px: 1, py: 2, label: 'A', cat: 'x' },
    { px: 3, py: 4, label: 'B', cat: 'y' },
  ],
};

describe('PointMark 自由文本模式', () => {
  it('text={field} → 每行 Node.text 为字段值转串', () => {
    const nodes = nodesOf(
      expandOf(
        textSpec({ encodings: { position: { x: { field: 'px' }, y: { field: 'py' } }, text: 'label' } }),
        POINT_ROWS,
      ),
    );

    expect(nodes).toHaveLength(2);
    expect(nodes[0].text).toBe('A');
    expect(nodes[1].text).toBe('B');
  });

  it('text={value} → 所有行 Node.text 为同一常量串', () => {
    const nodes = nodesOf(expandOf(textSpec({ properties: { text: 'lbl' } }), POINT_ROWS));

    expect(nodes.map(n => n.text)).toEqual(['lbl', 'lbl']);
  });

  it('同 x/y 的文本模式与点图元投影位置逐字节相等', () => {
    const textNodes = nodesOf(
      expandOf(
        textSpec({ encodings: { position: { x: { field: 'px' }, y: { field: 'py' } }, text: 'label' } }),
        POINT_ROWS,
      ),
    );
    const pointNodes = nodesOf(expandOf(textSpec(), POINT_ROWS));

    expect(textNodes.map(n => n.position)).toEqual(pointNodes.map(n => n.position));
  });

  it('text.field 解析缺失的行跳过，全跳过时不产节点', () => {
    const spec = textSpec({ encodings: { position: { x: { field: 'px' }, y: { field: 'py' } }, text: 'label' } });
    const partial = nodesOf(
      expandOf(spec, {
        d: [
          { px: 1, py: 2, label: 'A' },
          { px: 3, py: 4 },
        ],
      }),
    );

    expect(partial).toHaveLength(1);
    expect(partial[0].text).toBe('A');
    expect(nodesOf(expandOf(spec, { d: [{ px: 1, py: 2, label: null }] }))).toHaveLength(0);
  });

  it('dx/dy 微调相对锚点偏移 Node.position', () => {
    const base = nodesOf(
      expandOf(
        textSpec({ encodings: { position: { x: { field: 'px' }, y: { field: 'py' } }, text: 'label' } }),
        POINT_ROWS,
      ),
    );
    const shifted = nodesOf(
      expandOf(
        textSpec({
          encodings: { position: { x: { field: 'px' }, y: { field: 'py' } }, text: 'label' },
          properties: { dx: 5, dy: -8 },
        }),
        POINT_ROWS,
      ),
    );
    const [bx, by] = base[0].position as [number, number];

    expect(shifted[0].position).toEqual([bx + 5, by - 8]);
  });

  it('color 通道按色分子 Scope 且将 textColor 落到 nodeDefault（非 fill）', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'ordinal', name: 'c' },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: {
            color: { field: 'cat', scale: 'c' },
            text: 'label',
            position: { x: { field: 'px' }, y: { field: 'py' } },
          },
        },
      ],
      guides: [],
    });
    const layer = expandOf(spec, POINT_ROWS);
    const scopes: Array<{ defaults?: { node?: { style?: Record<string, unknown> } } }> = [];

    const walk = (children: ReadonlyArray<unknown>): void => {
      for (const child of children) {
        const c = child as {
          type?: string;
          defaults?: { node?: { style?: Record<string, unknown> } };
          children?: ReadonlyArray<unknown>;
        };
        if (c.type === 'scope') {
          if (c.defaults?.node?.style) scopes.push(c);
          if (c.children) walk(c.children);
        }
      }
    };

    walk(layer.children);
    const withDefault = scopes.filter(s => s.defaults?.node?.style !== undefined);

    expect(withDefault.length).toBeGreaterThanOrEqual(2);

    for (const s of withDefault) {
      expect(s.defaults?.node?.style).toHaveProperty('textColor');
      expect(s.defaults?.node?.style).toHaveProperty('fill', 'none');
      expect(s.defaults?.node?.style).toHaveProperty('stroke', 'none');
      expect(s.defaults?.node?.style).toHaveProperty('strokeWidth', 0);
    }
  });

  it('resolveLabel(row) 按 mark id 覆盖 text.field', () => {
    const nodes = nodesOf(
      expandOf(
        textSpec({ encodings: { position: { x: { field: 'px' }, y: { field: 'py' } }, text: 'label' }, id: 't1' }),
        POINT_ROWS,
        {
          layout: { width: WIDTH, height: HEIGHT },
          resolveLabel: { t1: row => `<${row.label}>` },
        },
      ),
    );

    expect(nodes[0].text).toBe('<A>');
    expect(nodes[1].text).toBe('<B>');
  });

  it('PointMark.encodings.textColor 支持显式 { field, scale } 绑定', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        { type: 'ordinal', name: 'tc', domain: ['lo', 'hi'], range: ['#112233', '#cc3344'] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            text: 'lbl',
            textColor: { field: 'lvl', scale: 'tc' },
          },
        },
      ],
    });
    const nodes = nodesOf(
      expandOf(spec, {
        d: [
          { x: 2, y: 2, lbl: 'Low', lvl: 'lo' },
          { x: 8, y: 8, lbl: 'High', lvl: 'hi' },
        ],
      }),
    );
    expect(nodes.map(node => node.style?.textColor)).toEqual(['#112233', '#cc3344']);
  });

  it('T06: 文本点缺失主文本但存在附属标签时仍发射节点，且附属标签在节点 patch 之前构造', () => {
    const observedLabelsInWriter: Array<unknown> = [];
    const inspectLabelChannel = defineChannel<number>({
      channel: 'inspectLabel',
      bind: ctx => ({ evaluate: row => (typeof ctx.read(row) === 'number' ? (ctx.read(row) as number) : undefined) }),
    });
    const inspectLabelPatch = defineMarkLower({
      name: 'inspect-label-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (node, ctx) => {
          if (ctx.channel('inspectLabel') !== undefined) {
            observedLabelsInWriter.push(node.label);
          }
        },
      },
    });
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          lower: 'inspect-label-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            text: 'main',
            label: { text: 'sub' },
            channels: { inspectLabel: 'flag' },
          },
          properties: { autoPadding: false },
        },
      ],
    });
    const nodes = nodesOf(
      expandOf(
        spec,
        { d: [{ x: 5, y: 5, main: null, sub: 'attached', flag: 1 }] },
        {
          layout: { width: WIDTH, height: HEIGHT },
          definitions: { channels: [inspectLabelChannel], markLowers: [inspectLabelPatch] },
        },
      ),
    );
    expect(nodes).toHaveLength(1);
    expect(nodes[0].text).toBeUndefined();
    expect(nodes[0].label).toEqual({ text: 'attached' });
    expect(observedLabelsInWriter).toEqual([{ text: 'attached' }]);
  });
});
