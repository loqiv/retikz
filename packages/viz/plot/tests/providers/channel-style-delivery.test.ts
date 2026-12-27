import type { IRNode, IRPath, IRScope } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { defineChannel } from '../../src/contract';
import type { PlotsLoweringOptions } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const opts: PlotsLoweringOptions = { layout: { width: 480, height: 300 } };

const expandOf = (spec: IRPlot, datasets: Record<string, Array<Record<string, unknown>>>): IRScope =>
  lowerPlotCandidate(spec, datasets, { ...opts, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (spec: IRPlot, datasets: Record<string, Array<Record<string, unknown>>>): IRScope =>
  expandOf(spec, datasets).children[0] as IRScope;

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

const collectScopes = (scope: IRScope): Array<IRScope> => {
  const out: Array<IRScope> = [];

  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const node = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (node.type !== 'scope') continue;

      out.push(node as IRScope);
      if (node.children) walk(node.children);
    }
  };

  walk(scope.children);

  return out;
};

describe('通道核心样式与属性投递', () => {
  it('将固定 cornerRadius 独立下发到区间和路径标记，未注册字段编码报错', () => {
    const staticSpec = PlotSchema.parse({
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
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { cornerRadius: 4 },
        },
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { cornerRadius: 4 },
        },
      ],
    });
    const rows = [
      { x: 'a', y: 1, radius: 6 },
      { x: 'b', y: 2, radius: 6 },
    ];
    const output = expandOf(staticSpec, { d: rows });
    expect(
      collectNodes(output).some(
        node =>
          typeof node.shape === 'object' && node.shape.type === 'rectangle' && node.shape.params?.cornerRadius === 4,
      ),
    ).toBe(true);
    expect(collectPaths(output).some(path => path.cornerRadius === 4)).toBe(true);

    const encodedSpec = PlotSchema.parse({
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
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, channels: { cornerRadius: 'radius' } },
        },
      ],
    });
    expect(() => expandOf(encodedSpec, { d: rows })).toThrow(/channel "cornerRadius" is not registered/);
  });

  it('恒定风格通道传递到核心范围，静态 zIndex 落到节点', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { strokeWidth: 2, zIndex: 3, opacity: { overall: 0.7, fill: 0.5, stroke: 0.4 } },
        },
      ],
    });

    const layer = firstLayer(spec, { d: [{ x: 0, y: 0 }] });
    expect(layer).toMatchObject({
      zIndex: 0,
      defaults: { style: { strokeWidth: 2, opacity: { overall: 0.7, fill: 0.5, stroke: 0.4 } } },
    });
    expect(collectNodes(layer)[0]).toMatchObject({ zIndex: 3 });
  });

  it('间隔节点通道传递到核心节点并保留整体静态不透明度上提', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          encodings: {
            strokeWidth: 'weight',
            position: { x: { field: 'cat' }, y: { field: 'value' } },
            opacity: { fill: 'alpha' },
          },
          properties: { opacity: { overall: 0.9 } },
        },
      ],
    });
    const nodes = collectNodes(
      firstLayer(spec, {
        d: [
          { cat: 'A', value: 1, weight: 0, alpha: 0 },
          { cat: 'B', value: 2, weight: 10, alpha: 10 },
        ],
      }),
    );

    expect(nodes[0].style?.strokeWidth).toBeCloseTo(0.5, 6);
    expect(nodes[1].style?.strokeWidth).toBeCloseTo(4, 6);
    expect(typeof nodes[0].style?.opacity === 'object' ? nodes[0].style.opacity.fill : undefined).toBeCloseTo(0.2, 6);
    expect(typeof nodes[1].style?.opacity === 'object' ? nodes[1].style.opacity.fill : undefined).toBeCloseTo(1, 6);
    expect(
      (firstLayer(spec, { d: [{ cat: 'A', value: 1, weight: 0, alpha: 0 }] }).defaults!.node as IRNode).style?.opacity,
    ).toEqual({ overall: 0.9 });
  });

  it('基准标签样式字段传递到核心节点标签', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          encodings: { label: { text: 'label' }, position: { x: { field: 'cat' }, y: { field: 'value' } } },
          properties: {
            label: {
              position: 'top',
              distance: 6,
              textColor: '#334155',
              opacity: 0.75,
              font: { family: 'serif', size: 12, weight: 'bold' },
              rotate: 'tangent',
              keepUpright: true,
              pin: { stroke: '#64748b', strokeWidth: 1.5, dashPattern: [2, 2] },
            },
          },
        },
      ],
    });
    const [node] = collectNodes(firstLayer(spec, { d: [{ cat: 'A', value: 1, label: 'A' }] }));

    expect(node.label).toMatchObject({
      text: 'A',
      position: 'top',
      distance: 6,
      textColor: '#334155',
      opacity: 0.75,
      font: { family: 'serif', size: 12, weight: 'bold' },
      rotate: 'tangent',
      keepUpright: true,
      pin: { stroke: '#64748b', strokeWidth: 1.5, dashPattern: [2, 2] },
    });
  });

  it('点文本颜色通道传递到核心文本节点', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { textColor: 'tone', text: 'label', position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });
    const nodes = collectNodes(
      firstLayer(spec, {
        d: [
          { x: 0, y: 0, label: 'A', tone: '#ef4444' },
          { x: 1, y: 1, label: 'B', tone: '#2563eb' },
        ],
      }),
    );

    expect(nodes.map(node => node.style?.textColor)).toEqual(['#ef4444', '#2563eb']);
  });

  it('节点固定排版、换行溢出策略与外观属性传递到核心节点', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: {
            text: 'label',
            position: { x: { field: 'x' }, y: { field: 'y' } },
          },
          properties: {
            textAlign: 'end',
            lineHeight: 18,
            maxTextWidth: 72,
            textWrap: 'nowrap',
            textOverflow: { mode: 'trim' },
            width: 96,
            fillRule: 'evenodd',
            scale: { default: 1.1, x: 1.2, y: 0.9 },
            minimumSize: { default: 14, width: 16 },
            padding: { x: 3, y: 5 },
            margin: { default: 1, right: 2 },
            shadow: 'md',
            blendMode: 'multiply',
            animations: [
              {
                property: 'opacity',
                duration: 150,
                keyframes: [
                  { at: 0, value: 0 },
                  { at: 1, value: 1 },
                ],
              },
            ],
            paintOnly: true,
            pointerEvents: 'none',
          },
        },
      ],
    });
    const [node] = collectNodes(firstLayer(spec, { d: [{ x: 0, y: 0, label: 'A' }] }));

    expect(node).toMatchObject({
      scale: { default: 1.1, x: 1.2, y: 0.9 },
      animations: [
        {
          property: 'opacity',
          duration: 150,
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 1 },
          ],
        },
      ],
      paintOnly: true,
      pointerEvents: 'none',
      style: { fillRule: 'evenodd', shadow: 'md', blendMode: 'multiply' },
      layout: {
        textAlign: 'end',
        lineHeight: 18,
        maxTextWidth: 72,
        textWrap: 'nowrap',
        textOverflow: { mode: 'trim' },
        width: 96,
        minimumSize: { default: 14, width: 16 },
        padding: { x: 3, y: 5 },
        margin: { default: 1, right: 2 },
      },
    });
  });

  it('节点 json 通道传递到核心节点', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { dashed: 'dashed', position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: {
            dotted: false,
            dashPattern: [6, 2],
            font: { family: 'serif', size: 14, weight: 'bold' },
            boundary: 'shape',
            shape: { type: 'rectangle', params: { cornerRadius: 8 } },
            shadow: { preset: 'sm', offsetX: 2, offsetY: 3 },
          },
        },
      ],
    });
    const [node] = collectNodes(firstLayer(spec, { d: [{ x: 0, y: 0, dashed: true }] }));

    expect(node).toMatchObject({
      boundary: 'shape',
      shape: { type: 'rectangle', params: { cornerRadius: 8 } },
      style: {
        dashed: true,
        dotted: false,
        dashPattern: [6, 2],
        font: { family: 'serif', size: 14, weight: 'bold' },
        shadow: { preset: 'sm', offsetX: 2, offsetY: 3 },
      },
    });
  });

  it('路径标量枚举和 json 通道传递到核心路径', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: {
            zIndex: 7,
            rotate: 15,
            scale: { x: 1.2, y: 0.8 },
            strokeWidth: 2,
            fillRule: 'evenodd',
            dashPattern: [4, 2],
            shadow: { preset: 'md', offsetX: 1, offsetY: 2 },
            blendMode: 'screen',
            opacity: { stroke: 0.45 },
          },
        },
      ],
    });
    const [path] = collectPaths(
      firstLayer(spec, {
        d: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      }),
    );

    expect(path).toMatchObject({
      zIndex: 7,
      rotate: 15,
      scale: { x: 1.2, y: 0.8 },
      style: {
        fillRule: 'evenodd',
        strokeWidth: 2,
        dashPattern: [4, 2],
        shadow: { preset: 'md', offsetX: 1, offsetY: 2 },
        blendMode: 'screen',
        opacity: { stroke: 0.45 },
      },
    });
    expect(path.marks).toBeUndefined();
  });
});

describe('共享图形样式传递', () => {
  it.each(['point', 'path', 'interval'])('为 %s 提供固定描边字段与共享视觉编码', type => {
    const make = (encoded: boolean) =>
      PlotSchema.parse({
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
            type,
            encodings: {
              position: { x: { field: 'x' }, y: { field: 'y' } },
              ...(encoded ? { zIndex: 'z' } : {}),
            },
            properties: {
              dashPattern: [6, 2],
              dashOffset: -2,
              lineCap: 'round',
              lineJoin: 'bevel',
              fill: 0,
              stroke: 0.4,
              opacity: 0.6,
            },
          },
        ],
      });
    for (const encoded of [false, true]) {
      const output = expandOf(make(encoded), {
        d: [
          { x: 0, y: 1, z: 5 },
          { x: 1, y: 2, z: 5 },
        ],
      });
      const elements = type === 'path' ? collectPaths(output) : collectNodes(output);
      expect(elements.length).toBeGreaterThan(0);
      if (encoded) expect(elements[0].zIndex).toBe(5);
      expect(elements[0].style).toMatchObject({
        dashPattern: [6, 2],
        dashOffset: -2,
        lineCap: 'round',
        lineJoin: 'bevel',
      });
      const fixedStyle = { fill: 0, stroke: 0.4, opacity: 0.6 };
      if (type === 'path') expect(elements[0].style).toMatchObject(fixedStyle);
      else
        expect(collectScopes(output)).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              defaults: expect.objectContaining({
                node: expect.objectContaining({ style: expect.objectContaining(fixedStyle) }),
              }),
            }),
          ]),
        );
    }

    if (type === 'path') {
      const builtinUnderChannelsInput = {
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
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, channels: { rotate: 'v' } },
          },
        ],
      } as const;
      expect(PlotSchema.safeParse(builtinUnderChannelsInput).success).toBe(false);
      expect(() =>
        expandOf(builtinUnderChannelsInput as never, {
          d: [
            { x: 0, y: 1, v: 3 },
            { x: 1, y: 2, v: 3 },
          ],
        }),
      ).toThrow(/built-in channel "rotate" must be declared directly on mark\.encodings/);

      const nodeOnlyCustom = defineChannel<number>({
        channel: 'nodeOnlyMetric',
        bind: () => ({ evaluate: () => 1 }),
        deliver: { node: () => undefined },
      });
      const unconsumed = PlotSchema.parse({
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
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, channels: { nodeOnlyMetric: 'v' } },
          },
        ],
      });
      expect(() =>
        lowerPlotCandidate(
          unconsumed,
          {
            d: [
              { x: 0, y: 1, v: 3 },
              { x: 1, y: 2, v: 3 },
            ],
          },
          { ...opts, definitions: { channels: [nodeOnlyCustom] }, textMeasurer: measureLabel },
        ),
      ).toThrow(/mark "path" does not consume channel "nodeOnlyMetric"/);
    }
  });

  it('在对填充因子进行编码时保留标量整体不透明度', () => {
    const spec = PlotSchema.parse({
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
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, opacity: { fill: 'alpha' } },
          properties: { opacity: 0.4, text: 'label', textColor: 0.2 },
        },
      ],
    });
    const output = expandOf(spec, {
      d: [
        { x: 0, y: 0, alpha: 0 },
        { x: 1, y: 1, alpha: 1 },
      ],
    });
    expect(collectNodes(output)[0].style).toMatchObject({ textColor: 0.2, opacity: { fill: 0.2 } });
    expect(collectScopes(output)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          defaults: expect.objectContaining({
            node: expect.objectContaining({ style: expect.objectContaining({ opacity: 0.4 }) }),
          }),
        }),
      ]),
    );
  });

  it('Path 轨迹与实例模式均透传 animations、paintOnly、pointerEvents 与静态 zIndex，不污染 style', () => {
    const animations = [
      {
        property: 'opacity',
        duration: 180,
        keyframes: [
          { at: 0, value: 0 },
          { at: 1, value: 1 },
        ],
      },
    ] as const;
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { animations: [...animations], paintOnly: true, pointerEvents: 'none', zIndex: 4 },
        },
        {
          type: 'link',
          encodings: {
            from: { x: { value: 0 }, y: { value: 0 } },
            to: { x: { value: 1 }, y: { value: 1 } },
          },
          properties: { animations: [...animations], paintOnly: true, pointerEvents: 'none', zIndex: 9 },
        },
      ],
    });
    const output = expandOf(spec, {
      d: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
    });
    const paths = collectPaths(output);
    expect(paths).toHaveLength(2);
    expect(paths[0]).toMatchObject({ animations, paintOnly: true, pointerEvents: 'none', zIndex: 4 });
    expect(paths[1]).toMatchObject({ animations, paintOnly: true, pointerEvents: 'none', zIndex: 9 });
    expect(paths[1].style).not.toHaveProperty('animations');
    expect(paths[1].style).not.toHaveProperty('paintOnly');
    expect(paths[1].style).not.toHaveProperty('pointerEvents');
  });

  it('Ribbon Link 按 Core PathStyleSchema 分桶，仅透传合法样式字段且不泄漏 Plot 专属配置', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'link',
          encodings: {
            from: { x: { value: 0 }, y: { value: 0 } },
            to: { x: { value: 1 }, y: { value: 1 } },
          },
          properties: {
            kind: 'ribbon',
            ribbon: { width: { kind: 'fixed', value: 6 } },
            connection: 'straight',
            fill: '#60a5fa',
            stroke: '#1d4ed8',
            strokeWidth: 2,
            dashPattern: [4, 2],
            dashOffset: 1,
            lineCap: 'round',
            lineJoin: 'bevel',
            opacity: { overall: 0.9, fill: 0.5 },
          },
        },
      ],
    });
    const [path] = collectPaths(expandOf(spec, { d: [{ x: 0, y: 0 }] }));

    expect(path.style).toEqual({
      fill: '#60a5fa',
      stroke: '#1d4ed8',
      strokeWidth: 2,
      dashPattern: [4, 2],
      dashOffset: 1,
      lineCap: 'round',
      lineJoin: 'bevel',
      opacity: { overall: 0.9, fill: 0.5 },
    });
    expect(path.style).not.toHaveProperty('kind');
    expect(path.style).not.toHaveProperty('ribbon');
    expect(path.style).not.toHaveProperty('connection');
  });
});
