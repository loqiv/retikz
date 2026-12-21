import type { IRNode, IRPath } from '@retikz/core';
import { resolveCoreProviderDependencies } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { axesDefinition, axesProvider, createAxes, lowerAxes } from '../../src/presentation';
import { compileTestResult } from '../helpers/compilation';
import { pathsOf } from '../helpers/scene-primitives';
import { fullScopeProps } from '../helpers/scope-props';

const endpoints = (path: IRPath) => path.children.map(step => ('to' in step ? step.to : undefined));

const lowerAxesChildren = (input: Parameters<typeof lowerAxes>[0]): Array<IRNode | IRPath> =>
  lowerAxes(input).children as Array<IRNode | IRPath>;

const hiddenAxis = { extent: 20, line: false, ticks: false, grid: false, label: false } as const;

describe('Axes 下沉与编译契约', () => {
  it('按稳定顺序下沉不对称范围、独立网格、坐标轴、刻度与静态标签', () => {
    const lowered = lowerAxesChildren(
      createAxes({
        origin: {
          position: [100, 80],
          label: '0',
        },
        x: {
          extent: { negative: 40, positive: 60 },
          grid: { spacing: 20, style: { stroke: '#e2e8f0' } },
          ticks: {
            source: { kind: 'spacing', spacing: 20 },
            endpointGap: 0,
            labels: {
              entries: [
                { value: -20, text: '−1' },
                { value: 40, text: '2' },
              ],
              style: { textColor: '#0f172a' },
            },
          },
        },
        y: {
          extent: { negative: 20, positive: 40 },
          grid: { spacing: 20, style: { stroke: '#e2e8f0' } },
          ticks: {
            source: { kind: 'values', values: [-20, 20, 40] },
            endpointGap: 0,
            labels: { entries: [{ value: 20, text: '1' }] },
          },
          label: { text: 'y', end: 'negative', offset: 10 },
        },
      }),
    );

    expect(lowered).toHaveLength(26);
    expect(lowered.slice(0, 10)).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'path', style: { stroke: '#e2e8f0' } })]),
    );

    const xAxis = lowered[10] as IRPath;
    const yAxis = lowered[11] as IRPath;
    expect(endpoints(xAxis)).toEqual([
      [60, 80],
      [160, 80],
    ]);
    expect(endpoints(yAxis)).toEqual([
      [100, 100],
      [100, 40],
    ]);
    expect(xAxis.arrow).toEqual({ end: {} });
    expect(yAxis.arrow).toEqual({ end: {} });

    const tickPaths = lowered.slice(12, 20) as Array<IRPath>;
    expect(tickPaths.map(path => endpoints(path)[0])).toEqual([
      [60, 77],
      [80, 77],
      [120, 77],
      [140, 77],
      [160, 77],
      [97, 100],
      [97, 60],
      [97, 40],
    ]);

    expect(lowered.slice(20)).toEqual([
      {
        type: 'node',
        position: [80, 87],
        text: '−1',
        zIndex: 1,
        style: { textColor: '#0f172a', strokeWidth: 0 },
        layout: { padding: 0 },
      },
      {
        type: 'node',
        position: [140, 87],
        text: '2',
        zIndex: 1,
        style: { textColor: '#0f172a', strokeWidth: 0 },
        layout: { padding: 0 },
      },
      {
        type: 'node',
        position: [93, 60],
        text: '1',
        zIndex: 1,
        style: { strokeWidth: 0 },
        layout: { padding: 0 },
      },
      {
        type: 'node',
        position: [168, 80],
        text: 'x',
        zIndex: 1,
        style: { strokeWidth: 0 },
        layout: { padding: 0 },
      },
      {
        type: 'node',
        position: [100, 110],
        text: 'y',
        zIndex: 1,
        style: { strokeWidth: 0 },
        layout: { padding: 0 },
      },
      {
        type: 'node',
        position: [90, 90],
        text: '0',
        zIndex: 1,
        style: { strokeWidth: 0 },
        layout: { padding: 0 },
      },
    ] satisfies Array<IRNode>);
  });

  it('在单一根 Scope 上保留完整 Scope 属性，子项不生成公共 id', () => {
    const lowered = lowerAxes(
      createAxes({
        ...fullScopeProps,
        x: { extent: 20, label: false },
        y: { extent: 20, label: false },
      }),
    );

    expect(lowered).toMatchObject({ type: 'scope', ...fullScopeProps });
    expect(lowered.children).toHaveLength(2);
    expect(lowered.children.every(child => child.id === undefined)).toBe(true);
  });

  it('独立配置轴端箭头并合并共享与端点箭头详情', () => {
    const basic = lowerAxesChildren(
      createAxes({
        x: { extent: 20, line: { arrows: 'negative' }, label: false },
        y: { extent: 20, line: { arrows: 'both' }, label: false },
      }),
    ) as Array<IRPath>;
    expect(basic[0]?.arrow).toEqual({ start: {} });
    expect(basic[1]?.arrow).toEqual({ start: {}, end: {} });

    const detailed = lowerAxesChildren(
      createAxes({
        x: {
          extent: 20,
          line: {
            arrows: 'both',
            arrowDetail: {
              shape: 'openStealth',
              scale: 1.5,
              color: '#0f172a',
              start: { width: 8 },
              end: { length: 10, opacity: 0.7 },
            },
          },
          label: false,
        },
        y: hiddenAxis,
      }),
    ) as Array<IRPath>;
    expect(detailed[0]?.arrow).toEqual({
      start: { shape: 'openStealth', scale: 1.5, color: '#0f172a', width: 8 },
      end: { shape: 'openStealth', scale: 1.5, color: '#0f172a', length: 10, opacity: 0.7 },
    });
  });

  it('应用独立的轴局部网格偏移，不移动共享原点或轴范围', () => {
    const lowered = lowerAxesChildren(
      createAxes({
        origin: { position: [100, 80] },
        x: {
          extent: 20,
          line: false,
          grid: { spacing: 10, offset: 5, style: { stroke: '#ef4444' } },
          label: false,
        },
        y: {
          extent: 20,
          line: false,
          grid: { spacing: 10, offset: -5, style: { stroke: '#3b82f6' } },
          label: false,
        },
      }),
    ) as Array<IRPath>;

    expect(lowered.map(path => endpoints(path))).toEqual([
      [
        [85, 60],
        [85, 100],
      ],
      [
        [95, 60],
        [95, 100],
      ],
      [
        [105, 60],
        [105, 100],
      ],
      [
        [115, 60],
        [115, 100],
      ],
      [
        [80, 95],
        [120, 95],
      ],
      [
        [80, 85],
        [120, 85],
      ],
      [
        [80, 75],
        [120, 75],
      ],
      [
        [80, 65],
        [120, 65],
      ],
    ]);
    expect(lowered[0].style?.stroke).toBe('#ef4444');
    expect(lowered[4].style?.stroke).toBe('#3b82f6');
  });

  it('支持单数轴，隐藏基线时仍保留刻度', () => {
    const numberLine = lowerAxesChildren(
      createAxes({
        origin: { position: [50, 40] },
        x: {
          extent: 30,
          line: { arrows: 'both' },
          ticks: { source: { kind: 'spacing', spacing: 10, extent: 'positive' }, endpointGap: 0 },
          label: 't',
        },
        y: hiddenAxis,
      }),
    );
    const hiddenLine = lowerAxesChildren(
      createAxes({
        origin: { position: [50, 40] },
        x: {
          extent: 30,
          line: false,
          ticks: { source: { kind: 'values', values: [-20, 20] } },
          label: false,
        },
        y: hiddenAxis,
      }),
    );

    expect(numberLine.filter(child => child.type === 'path')).toHaveLength(4);
    expect(numberLine.filter(child => child.type === 'node')).toEqual([
      { type: 'node', position: [88, 40], text: 't', style: { strokeWidth: 0 }, layout: { padding: 0 }, zIndex: 1 },
    ]);
    expect(hiddenLine).toHaveLength(2);
    expect((hiddenLine[0] as IRPath).marks).toBeUndefined();
  });

  it('按 side 放置刻度线并保持标签在默认侧', () => {
    const lowered = lowerAxesChildren(
      createAxes({
        origin: { position: [50, 40] },
        x: {
          extent: 20,
          line: false,
          ticks: {
            source: { kind: 'values', values: [10] },
            side: 'positive',
            length: 6,
            labels: { entries: [{ value: 10, text: 'x' }], offset: 4 },
          },
          label: false,
        },
        y: {
          extent: 20,
          line: false,
          ticks: {
            source: { kind: 'values', values: [10] },
            side: 'negative',
            length: 6,
            labels: { entries: [{ value: 10, text: 'y' }], offset: 4 },
          },
          label: false,
        },
      }),
    );

    expect(endpoints(lowered[0] as IRPath)).toEqual([
      [60, 34],
      [60, 40],
    ]);
    expect(endpoints(lowered[1] as IRPath)).toEqual([
      [44, 30],
      [50, 30],
    ]);
    expect(lowered.slice(2)).toEqual([
      {
        type: 'node',
        position: [60, 44],
        text: 'x',
        zIndex: 1,
        style: { strokeWidth: 0 },
        layout: { padding: 0 },
      },
      {
        type: 'node',
        position: [40, 30],
        text: 'y',
        zIndex: 1,
        style: { strokeWidth: 0 },
        layout: { padding: 0 },
      },
    ] satisfies Array<IRNode>);
  });

  it('按 endpointGap 过滤端点附近刻度，零间隙保留端点刻度', () => {
    const filtered = lowerAxesChildren(
      createAxes({
        origin: { position: [30, 30] },
        x: {
          extent: 20,
          line: false,
          ticks: {
            source: { kind: 'values', values: [-20, -14, -13, 13, 14, 20] },
            endpointGap: 6,
          },
          label: false,
        },
        y: {
          extent: 20,
          line: false,
          ticks: { source: { kind: 'spacing', spacing: 10 } },
          label: false,
        },
      }),
    ) as Array<IRPath>;

    expect(filtered.map(path => endpoints(path)[0])).toEqual([
      [16, 27],
      [17, 27],
      [43, 27],
      [44, 27],
      [27, 40],
      [27, 20],
    ]);

    const zeroGap = lowerAxesChildren(
      createAxes({
        origin: { position: [30, 30] },
        x: {
          extent: 20,
          line: false,
          ticks: { source: { kind: 'values', values: [-20, 20] }, endpointGap: 0 },
          label: false,
        },
        y: hiddenAxis,
      }),
    ) as Array<IRPath>;
    expect(zeroGap.map(path => endpoints(path)[0])).toEqual([
      [10, 27],
      [50, 27],
    ]);
  });

  it('原点标签支持字符串简写（默认偏移 10）与对象自定义偏移/样式', () => {
    const shorthand = lowerAxesChildren(
      createAxes({
        origin: { position: [50, 40], label: '0' },
        x: { extent: 20, line: false, label: false },
        y: hiddenAxis,
      }),
    );
    expect(shorthand).toEqual([
      {
        type: 'node',
        position: [40, 50],
        text: '0',
        zIndex: 1,
        style: { strokeWidth: 0 },
        layout: { padding: 0 },
      },
    ] satisfies Array<IRNode>);

    const configured = lowerAxesChildren(
      createAxes({
        origin: { position: [50, 40], label: { text: 'O', offset: 6, style: { textColor: '#475569' } } },
        x: { extent: 20, line: false, label: false },
        y: hiddenAxis,
      }),
    );
    expect(configured).toEqual([
      {
        type: 'node',
        position: [44, 46],
        text: 'O',
        zIndex: 1,
        style: { textColor: '#475569', strokeWidth: 0 },
        layout: { padding: 0 },
      },
    ] satisfies Array<IRNode>);
  });

  it('通过 axesProvider 解析并无警告编译', () => {
    const resolved = resolveCoreProviderDependencies({
      contributions: [{ roots: [axesProvider.key], providers: [axesProvider] }],
    });
    expect(resolved.composites).toEqual([axesDefinition]);

    const warnings: Array<string> = [];
    const scene = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [createAxes({ x: { extent: 20, label: false }, y: { extent: 20, label: false } })],
      },
      { ...resolved, onWarn: warning => warnings.push(warning.code) },
    ).scene;

    expect(warnings).toEqual([]);
    expect(pathsOf(scene.primitives)).toHaveLength(2);
  });
});
