import type { IRNode, IRPath, IRScope } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { defineChannel } from '../../src/contract';
import { RetikzPlotErrorCode } from '../../src/error';
import { defineMarkLower, lowerPlotCandidate } from '../../src/pipeline/lower';
import { BUILTIN_CHANNELS, resolveChannelRegistry } from '../../src/providers';
import { isBuiltinChannelName, PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const collectNodes = (scope: IRScope): Array<IRNode> => {
  const out: Array<IRNode> = [];
  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const node = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (node.type === 'node') out.push(child as IRNode);
      else if (node.type === 'scope' && node.children) walk(node.children);
    }
  };
  walk(scope.children);
  return out;
};

const collectPaths = (scope: IRScope): Array<IRPath> => {
  const out: Array<IRPath> = [];
  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const node = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (node.type === 'path') out.push(child as IRPath);
      else if (node.type === 'scope' && node.children) walk(node.children);
    }
  };
  walk(scope.children);
  return out;
};

describe('视觉通道统一注册表', () => {
  const registry = resolveChannelRegistry();

  it('所有内置通道名称全局 1:1 唯一且均为纯映射通道（无 deliver / legend）', () => {
    expect(registry.size).toBe(BUILTIN_CHANNELS.length);
    expect(new Set(BUILTIN_CHANNELS.map(def => def.channel)).size).toBe(BUILTIN_CHANNELS.length);
    expect([...registry.keys()]).toEqual(expect.arrayContaining(['opacity', 'shape', 'size', 'strokeWidth', 'color']));
    for (const def of BUILTIN_CHANNELS) {
      expect(isBuiltinChannelName(def.channel)).toBe(true);
      expect(def).not.toHaveProperty('deliver');
      expect(def).not.toHaveProperty('legend');
    }
  });

  it('拒绝重复自定义通道与内置保留名冲突', () => {
    const custom = defineChannel<number>({
      channel: 'customMetric',
      bind: () => undefined,
    });

    expect(() => resolveChannelRegistry({ custom: [custom, custom] })).toThrow(/duplicate custom channel/);

    for (const reserved of ['opacity', 'placement', 'position', 'font.size', 'x', 'y', 'z', 'label', 'text']) {
      expect(() =>
        resolveChannelRegistry({
          custom: [
            defineChannel<number>({
              channel: reserved,
              bind: () => undefined,
            }),
          ],
        }),
      ).toThrow(/collides with a built-in channel name/);
    }
  });
});

describe('统一视觉通道行为契约矩阵（TC-04）', () => {
  it('纯映射通道宿主无关（不含 target / mark / palette），可跨四类绑定面复用并经 MarkLowerDefinition 写入对应宿主', () => {
    const observedFields: Array<string> = [];
    const dualChannel = defineChannel<number>({
      channel: 'dualAlpha',
      bind: ctx => {
        observedFields.push(ctx.field.name);
        expect(ctx).not.toHaveProperty('target');
        expect(ctx).not.toHaveProperty('mark');
        expect(ctx).not.toHaveProperty('channel');
        expect(ctx).not.toHaveProperty('inferFieldType');
        expect(ctx.mapping).not.toHaveProperty('palette');
        return {
          evaluate: row => {
            const value = ctx.read(row);
            return typeof value === 'number' ? value : undefined;
          },
        };
      },
    });
    const dualPatch = defineMarkLower({
      name: 'dual-alpha-patch',
      mode: 'patch',
      patch: {
        node: (node, ctx) => {
          const value = ctx.channel('dualAlpha');
          if (typeof value === 'number') node.style = { ...node.style, opacity: value };
        },
        path: (path, ctx) => {
          const value = ctx.channel('dualAlpha');
          if (typeof value === 'number') path.style = { ...path.style, opacity: value };
        },
        nodeLabel: (label, ctx) => {
          const value = ctx.labelChannel(ctx.labelIndex, 'dualAlpha');
          if (typeof value === 'number') label.opacity = value;
        },
        pathLabel: (label, ctx) => {
          const value = ctx.labelChannel(ctx.labelIndex, 'dualAlpha');
          if (typeof value === 'number') label.opacity = value;
        },
      },
    });

    const nodeAndPathSpec = PlotSchema.parse({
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
          lower: 'dual-alpha-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { dualAlpha: 'a' },
            label: { channels: { dualAlpha: 'la' } },
          },
          properties: { label: { text: 'P' } },
        },
        {
          type: 'path',
          lower: 'dual-alpha-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { dualAlpha: 'a' },
            label: { channels: { dualAlpha: 'la' } },
          },
          properties: { label: { text: 'L' } },
        },
      ],
    });

    const root = lowerPlotCandidate(
      nodeAndPathSpec,
      {
        d: [
          { x: 1, y: 2, a: 0.4, la: 0.7 },
          { x: 8, y: 9, a: 0.9, la: 0.5 },
        ],
      },
      {
        layout: { width: 200, height: 100 },
        definitions: { channels: [dualChannel], markLowers: [dualPatch] },
        textMeasurer: measureLabel,
      },
    ).child as IRScope;

    expect(observedFields).toEqual(['la', 'a', 'la', 'a']);
    const nodes = collectNodes(root.children[0] as IRScope);
    const paths = collectPaths(root.children[1] as IRScope);
    expect(nodes.map(n => n.style?.opacity)).toEqual([0.4, 0.9]);
    expect(nodes.map(n => (n.label as { opacity?: number } | undefined)?.opacity)).toEqual([0.7, 0.5]);
    expect(paths[0]?.style?.opacity).toBe(0.4);
    expect((paths[0]?.label as { opacity?: number } | undefined)?.opacity).toBe(0.7);
  });

  it('TC-04 绑定准入分层：Schema 拒绝内置通道写入 channels 与 Path 标签非法字段，resolver 拒绝 polar.pull 绑定到 label.channels 或错误坐标系', () => {
    // 1. Schema 入口拒绝内置保留名进入 encodings.channels / encodings.label.channels 及 Path 标签 placement/rotate
    expect(
      PlotSchema.safeParse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'point',
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, channels: { color: 'c' } },
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      PlotSchema.safeParse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'path',
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, label: { placement: 'outside' } },
            properties: { label: { text: 'L' } },
          },
        ],
      }).success,
    ).toBe(false);

    // 2. 通过 Schema 的合法输入进入 resolver：polar.pull 绑定于 encodings.label.channels 或非 polar2D 坐标系均报 ChannelInvalid
    const polarLabelSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'polar2D', x: 'angle', y: 'radius' },
      scales: [
        { type: 'linear', name: 'angle', domain: [0, 10] },
        { type: 'linear', name: 'radius', domain: [0, 10] },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            bounds: { x: { from: { field: 'x0' }, to: { field: 'x1' } }, y: { from: { value: 0 }, to: { value: 5 } } },
            label: { channels: { 'polar.pull': 'p' } },
          },
          properties: { label: { text: 'S' } },
        },
      ],
    });
    expect(() =>
      lowerPlotCandidate(
        polarLabelSpec,
        { d: [{ x0: 0, x1: 5, p: 4 }] },
        { layout: { width: 200, height: 200 }, textMeasurer: measureLabel },
      ),
    ).toThrow(expect.objectContaining({ code: RetikzPlotErrorCode.ChannelInvalid }));

    const wrongCoordPullSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { 'polar.pull': 'p' },
          },
        },
      ],
    });
    expect(() =>
      lowerPlotCandidate(
        wrongCoordPullSpec,
        { d: [{ x: 'A', y: 5, p: 4 }] },
        { layout: { width: 200, height: 200 }, textMeasurer: measureLabel },
      ),
    ).toThrow(expect.objectContaining({ code: RetikzPlotErrorCode.ChannelInvalid }));
  });

  it('静态 properties 作为基线：行值有效时被通道覆盖，行值缺失时自然回退静态属性，未编码样式上提至 Scope', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'sw', domain: [0, 10], range: [1, 5] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            strokeWidth: { field: 'w', scale: 'sw' },
          },
          properties: {
            strokeWidth: 2.5,
            opacity: 0.6,
          },
        },
      ],
    });

    const root = lowerPlotCandidate(
      spec,
      {
        d: [
          { x: 2, y: 3, w: 10 },
          { x: 6, y: 7, w: null },
        ],
      },
      { layout: { width: 200, height: 100 }, textMeasurer: measureLabel },
    ).child as IRScope;

    const layer = root.children[0] as IRScope;
    expect(layer.defaults?.style).toEqual({ opacity: { overall: 0.6 } });
    const nodes = collectNodes(layer);
    expect(nodes[0]?.style?.strokeWidth).toBe(5);
    expect(nodes[1]?.style?.strokeWidth).toBe(2.5);
  });

  it('内置标签文本与自定义通道名完全隔离，且自定义标签补丁支持属性删除同步', () => {
    const collidingCustom = defineChannel<string>({
      channel: 'label.1.text',
      bind: () => ({ evaluate: () => 'hijacked' }),
    });
    const stripOpacityLabel = defineChannel<boolean>({
      channel: 'clearOpacity',
      bind: ctx => ({ evaluate: row => Boolean(ctx.read(row)) }),
    });
    const stripOpacityPatch = defineMarkLower({
      name: 'strip-opacity-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: () => {},
        nodeLabel: (label, ctx) => {
          if (ctx.labelChannel(ctx.labelIndex, 'clearOpacity') === true) {
            delete label.opacity;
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
          lower: 'strip-opacity-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { 'label.1.text': 'second' },
            label: [{ text: 'first', channels: { clearOpacity: 'clear' } }, { text: 'second' }],
          },
          properties: {
            label: [{ opacity: 0.5 }, { position: 'bottom' }],
          },
        },
      ],
    });

    const root = lowerPlotCandidate(
      spec,
      { d: [{ x: 5, y: 5, first: 'A', second: 'B', clear: true }] },
      {
        layout: { width: 200, height: 100 },
        definitions: { channels: [collidingCustom, stripOpacityLabel], markLowers: [stripOpacityPatch] },
        textMeasurer: measureLabel,
      },
    ).child as IRScope;

    const labels = collectNodes(root.children[0] as IRScope)[0]?.label as Array<{ text?: string; opacity?: number }>;
    expect(labels).toHaveLength(2);
    expect(labels[0]?.text).toBe('A');
    expect(labels[0]?.opacity).toBeUndefined();
    expect(labels[1]?.text).toBe('B');
  });
});
