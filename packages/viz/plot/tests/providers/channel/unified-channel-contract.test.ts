import type { IRNode, IRPath, IRScope } from '@retikz/core';
import { defineScale, resolveScale } from '@retikz/data';
import { describe, expect, it } from 'vitest';
import { strictObject } from 'zod';

import { channelField, defineChannel } from '../../../src/contract';
import { lowerPlotWithDataArtifact } from '../../../src/pipeline/expand/lower';
import { resolveChannelRegistry } from '../../../src/providers';
import { resolvePositionScalePolicy } from '../../../src/resolve/scale';
import { PlotSchema } from '../../../src/schemas';
import { measureLabel } from '../../helpers/text-measurement';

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

describe('统一视觉通道行为契约矩阵', () => {
  it('多宿主通道按 deliver 键精确路由至 node / path / nodeLabel / pathLabel，越界宿主 fail-loud', () => {
    const dualChannel = defineChannel<number>({
      channel: 'dualAlpha',
      output: { outputKind: 'number', range: [0.1, 1] },
      resolve: (_ctx, binding) => {
        const field = channelField(binding);
        return {
          resolver: row => (typeof row[field] === 'number' ? row[field] : undefined),
        };
      },
      deliver: {
        node: (node, value) => {
          node.style = { ...node.style, opacity: value };
        },
        path: (path, value) => {
          path.style = { ...path.style, opacity: value };
        },
        nodeLabel: (label, value) => {
          label.opacity = value;
        },
        pathLabel: (label, value) => {
          label.opacity = value;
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
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { dualAlpha: 'a' },
            label: { channels: { dualAlpha: 'la' } },
          },
          properties: { label: { text: 'P' } },
        },
        {
          type: 'path',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { dualAlpha: 'a' },
            label: { channels: { dualAlpha: 'la' } },
          },
          properties: { label: { text: 'L' } },
        },
      ],
    });

    const root = lowerPlotWithDataArtifact(
      nodeAndPathSpec,
      {
        d: [
          { x: 1, y: 2, a: 0.4, la: 0.7 },
          { x: 8, y: 9, a: 0.9, la: 0.5 },
        ],
      },
      { layout: { width: 200, height: 100 }, definitions: { channels: [dualChannel] }, textMeasurer: measureLabel },
    ).child as IRScope;

    const nodes = collectNodes(root.children[0] as IRScope);
    const paths = collectPaths(root.children[1] as IRScope);
    expect(nodes.map(n => n.style?.opacity)).toEqual([0.4, 0.9]);
    expect(nodes.map(n => (n.label as { opacity?: number } | undefined)?.opacity)).toEqual([0.7, 0.5]);
    expect(paths[0]?.style?.opacity).toBe(0.4);
    expect((paths[0]?.label as { opacity?: number } | undefined)?.opacity).toBe(0.7);

    // 仅支持标签宿主的通道挂到 mark.encodings.channels 上 fail-loud
    const labelOnly = defineChannel<number>({
      channel: 'badgeGap',
      resolve: () => ({ resolver: () => 6 }),
      deliver: {
        nodeLabel: (label, value) => {
          label.distance = value;
        },
      },
    });
    const misplacedSpec = PlotSchema.parse({
      ...nodeAndPathSpec,
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, channels: { badgeGap: 'a' } },
        },
      ],
    });
    expect(() =>
      lowerPlotWithDataArtifact(
        misplacedSpec,
        { d: [{ x: 1, y: 2, a: 1 }] },
        { layout: { width: 200, height: 100 }, definitions: { channels: [labelOnly] }, textMeasurer: measureLabel },
      ),
    ).toThrow(/must be declared under encodings\.label\.channels/);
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

    const root = lowerPlotWithDataArtifact(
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
    // 未编码的 opacity 上提到 Scope.defaults.style，已编码的 strokeWidth 不上提
    expect(layer.defaults?.style).toEqual({ opacity: { overall: 0.6 } });
    const nodes = collectNodes(layer);
    expect(nodes[0]?.style?.strokeWidth).toBe(5);
    expect(nodes[1]?.style?.strokeWidth).toBe(2.5);
  });

  it('内置保留名保护：自定义通道不得与内置视觉通道、标签通道或位置角色重名', () => {
    for (const reserved of ['opacity', 'placement', 'position', 'font.size', 'x', 'y', 'z', 'label', 'text']) {
      expect(() =>
        resolveChannelRegistry({
          custom: [
            defineChannel<number>({
              channel: reserved,
              resolve: () => undefined,
              deliver: { node: () => {} },
            }),
          ],
        }),
      ).toThrow(/collides with a built-in channel name/);
    }
  });

  it('positionScalePolicies 允许同一自定义数学映射同时驱动 x 和 y 位置角色', () => {
    const customEase = defineScale({
      kind: 'quad-ease',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: context => resolveScale({ kind: 'linear', domain: [0, 10] }, context),
    });

    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'quad-ease', name: 'qx', domainPadding: 0 },
        { type: 'quad-ease', name: 'qy', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'qx', y: 'qy' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });

    const root = lowerPlotWithDataArtifact(
      spec,
      {
        d: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
      },
      {
        layout: { width: 200, height: 100 },
        definitions: {
          scales: [customEase],
          positionScalePolicies: { 'quad-ease': { continuity: 'continuous', allowsBaseline: true } },
        },
        textMeasurer: measureLabel,
      },
    ).child as IRScope;

    const nodes = collectNodes(root.children[0] as IRScope);
    expect(nodes).toHaveLength(2);
  });

  it('内置标签文本与自定义通道名完全隔离，且自定义标签投递支持属性删除同步', () => {
    const collidingCustom = defineChannel<string>({
      channel: 'label.1.text',
      resolve: () => ({ resolver: () => 'hijacked' }),
      deliver: { node: () => {} },
    });
    const stripOpacityLabel = defineChannel<boolean>({
      channel: 'clearOpacity',
      resolve: (_ctx, binding) => {
        const field = channelField(binding);
        return { resolver: row => Boolean(row[field]) };
      },
      deliver: {
        nodeLabel: (label, value) => {
          if (value) delete label.opacity;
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

    const root = lowerPlotWithDataArtifact(
      spec,
      { d: [{ x: 5, y: 5, first: 'A', second: 'B', clear: true }] },
      {
        layout: { width: 200, height: 100 },
        definitions: { channels: [collidingCustom, stripOpacityLabel] },
        textMeasurer: measureLabel,
      },
    ).child as IRScope;

    const labels = collectNodes(root.children[0] as IRScope)[0]?.label as Array<{ text?: string; opacity?: number }>;
    expect(labels).toHaveLength(2);
    expect(labels[0]?.text).toBe('A');
    expect(labels[0]?.opacity).toBeUndefined();
    expect(labels[1]?.text).toBe('B');
  });

  it('位置策略查找仅匹配自有键，且运行时拒绝空的 deliver 对象', () => {
    expect(resolvePositionScalePolicy('constructor')).toBeUndefined();
    expect(
      resolvePositionScalePolicy('constructor', {
        positionScalePolicies: { constructor: { continuity: 'continuous' as const, allowsBaseline: true } },
      }),
    ).toEqual({ continuity: 'continuous', allowsBaseline: true });

    expect(() =>
      resolveChannelRegistry({
        custom: [
          {
            channel: 'emptyDeliver',
            resolve: () => undefined,
            deliver: {} as never,
          },
        ],
      }),
    ).toThrow(/empty deliver object/);
  });
});
