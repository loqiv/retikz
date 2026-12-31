import { describe, expect, it } from 'vitest';

import {
  IntervalBoundEncodingSchema,
  IntervalMarkSchema,
  LinkMarkSchema,
  MarkSchema,
  PathMarkSchema,
  PlotLinkStepSchema,
} from '../../src/schemas';

describe('IntervalMarkSchema 契约', () => {
  it('IntervalBoundEncodingSchema 强校验 from/to 与 group 互斥', () => {
    expect(IntervalBoundEncodingSchema.safeParse({ from: { field: 'lo' }, to: { field: 'hi' } }).success).toBe(true);
    expect(
      IntervalBoundEncodingSchema.safeParse({ from: { fraction: 'start' }, to: { fraction: 'end' } }).success,
    ).toBe(true);
    expect(IntervalBoundEncodingSchema.safeParse({ from: { fraction: 0.25 }, to: { fraction: 0.75 } }).success).toBe(
      true,
    );
    expect(IntervalBoundEncodingSchema.safeParse({ from: { edge: 'start' }, to: { edge: 'end' } }).success).toBe(false);
    expect(IntervalBoundEncodingSchema.safeParse({ group: 'series' }).success).toBe(true);

    for (const bad of [
      {},
      { from: { field: 'lo' } },
      { to: { field: 'hi' } },
      { from: { field: 'lo' }, to: { field: 'hi' }, group: 'series' },
    ]) {
      expect(IntervalBoundEncodingSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('拒绝 position 与 bounds 中的 z 角色', () => {
    expect(
      IntervalMarkSchema.safeParse({
        type: 'interval',
        encodings: { position: { x: { value: 1 }, z: { value: 2 } } },
      }).success,
    ).toBe(false);
    expect(
      IntervalMarkSchema.safeParse({
        type: 'interval',
        encodings: { bounds: { z: { from: { value: 1 }, to: { value: 2 } } } },
      }).success,
    ).toBe(false);
  });
});

describe('PathMarkSchema 契约', () => {
  it('connectNulls 对象补齐默认虚线并拒绝非描边样式字段', () => {
    const mark = { type: 'path', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } };
    const parsed = MarkSchema.parse({ ...mark, properties: { connectNulls: {} } });

    expect(parsed).toMatchObject({ properties: { connectNulls: { dashPattern: [6, 4] } } });
    expect(MarkSchema.safeParse({ ...mark, properties: { connectNulls: { fill: 'red' } } }).success).toBe(false);
    expect(MarkSchema.safeParse({ ...mark, properties: { connectNulls: { strokeOpacity: 0.5 } } }).success).toBe(false);

    // 闭合或有填充路径在 Schema 阶段拒绝对象 connectNulls，fill: 'none' 放行
    expect(
      PathMarkSchema.safeParse({ ...mark, properties: { closed: true, connectNulls: { stroke: '#999' } } }).success,
    ).toBe(false);
    expect(
      PathMarkSchema.safeParse({ ...mark, properties: { fill: '#ff0000', connectNulls: { stroke: '#999' } } }).success,
    ).toBe(false);
    expect(
      PathMarkSchema.safeParse({ ...mark, properties: { fill: 'none', connectNulls: { stroke: '#999' } } }).success,
    ).toBe(true);
  });

  it('encodings.baseline 支持 y/x 单角色位置绑定（field/value/fraction），并拒绝双角色、空对象、旧 closure 与对象 connectNulls', () => {
    const pos = { x: { field: 'month' }, y: { field: 'y1' } };
    for (const baseline of [
      { y: { field: 'y0' } },
      { y: { value: 0 } },
      { y: { fraction: 'start' as const } },
      { x: { field: 'x0' } },
      { x: { value: 0 } },
      { x: { fraction: 0.25 } },
    ]) {
      const valid = {
        type: 'path' as const,
        encodings: { baseline, position: pos },
        properties: {},
      };
      expect(MarkSchema.parse(valid)).toEqual({ ...valid, contributeToDomain: true });
    }

    expect(MarkSchema.safeParse({ type: 'path', encodings: { baseline: {}, position: pos } }).success).toBe(false);
    expect(
      MarkSchema.safeParse({
        type: 'path',
        encodings: { baseline: { x: { value: 0 }, y: { value: 0 } }, position: pos },
      }).success,
    ).toBe(false);
    expect(
      MarkSchema.safeParse({
        type: 'path',
        encodings: { closure: { baseline: 'y0' }, position: pos },
      }).success,
    ).toBe(false);
    expect(
      MarkSchema.safeParse({
        type: 'path',
        encodings: { position: pos },
        properties: { closure: { kind: 'baseline' } },
      }).success,
    ).toBe(false);
    expect(
      PathMarkSchema.safeParse({
        type: 'path',
        encodings: { baseline: { y: { value: 0 } }, position: pos },
        properties: { connectNulls: { stroke: '#999' } },
      }).success,
    ).toBe(false);
    expect(
      PathMarkSchema.safeParse({
        type: 'path',
        encodings: { baseline: { y: { value: 0 } }, position: pos },
        properties: { connectNulls: true },
      }).success,
    ).toBe(true);
  });

  it('拒绝屏幕样条与坐标投影 / projectionOptions 冲突', () => {
    const pos = { x: { field: 'x' }, y: { field: 'y' } };
    for (const curve of ['basis', 'cardinal', 'catmullRom', 'monotoneX', 'monotoneY', 'natural'] as const) {
      expect(
        PathMarkSchema.safeParse({
          type: 'path',
          encodings: { position: pos },
          properties: { curve, projection: 'coordinate' },
        }).success,
      ).toBe(false);
      expect(
        PathMarkSchema.safeParse({
          type: 'path',
          encodings: { position: pos },
          properties: { curve, projectionOptions: { interpolation: 'chord' } },
        }).success,
      ).toBe(false);
      expect(
        PathMarkSchema.safeParse({
          type: 'path',
          encodings: { position: pos },
          properties: { curve, projection: 'screen' },
        }).success,
      ).toBe(true);
    }
    expect(
      PathMarkSchema.safeParse({
        type: 'path',
        encodings: { position: pos },
        properties: { curve: 'linear', projection: 'screen' },
      }).success,
    ).toBe(true);
    expect(
      PathMarkSchema.safeParse({
        type: 'path',
        encodings: { position: pos },
        properties: { curve: 'linear', projection: 'screen', projectionOptions: { interpolation: 'chord' } },
      }).success,
    ).toBe(false);
    expect(
      PathMarkSchema.safeParse({
        type: 'path',
        encodings: { position: pos },
        properties: { curve: 'linear', projection: 'coordinate', projectionOptions: { interpolation: 'chord' } },
      }).success,
    ).toBe(true);
  });
});

describe('LinkMarkSchema 与显式步骤契约', () => {
  const endpointA = { x: { field: 'x1' }, y: { field: 'y1' } };
  const endpointB = { x: { field: 'x2' }, y: { field: 'y2' } };
  const coordinate = { x: { value: 0 }, y: { value: 1 } };
  const reference = { mark: 'nodes', key: { field: 'source' } };
  const dataPosition = { x: { field: 'x' }, y: { field: 'y' } };
  const stepMark = (step: unknown) => ({
    type: 'link',
    encodings: { steps: [{ kind: 'move', to: [0, 0] }, step] },
  });

  it('接受 stroke/ribbon 联合并校验 from/to、steps 与投影属性互斥', () => {
    const strokeLink = {
      type: 'link',
      encodings: { from: endpointA, to: endpointB, strokeWidth: 'w' },
      properties: {
        projection: 'coordinate',
        projectionOptions: { interpolation: 'chord' },
        arrow: { end: { length: 7 } },
      },
    };
    expect(MarkSchema.parse(strokeLink)).toEqual({ ...strokeLink, contributeToDomain: true });

    const ribbonLink = {
      type: 'link',
      encodings: { from: endpointA, to: endpointB, ribbon: { width: 'w', endWidth: 'w2' } },
      properties: { kind: 'ribbon', ribbon: { width: { kind: 'taper', start: 10, end: 6 } } },
    };
    expect(MarkSchema.parse(ribbonLink)).toMatchObject({ ...ribbonLink, contributeToDomain: true });

    for (const invalid of [
      { type: 'link', encodings: { from: endpointA } },
      { type: 'link', encodings: { position: endpointA, from: endpointA, to: endpointB } },
      { type: 'path', encodings: { position: endpointA, from: endpointA, to: endpointB } },
      { type: 'link', encodings: { from: endpointA, to: endpointB, steps: [{ kind: 'move', to: [0, 0] }] } },
      {
        type: 'link',
        encodings: { from: endpointA, to: endpointB },
        properties: { kind: 'ribbon', arrow: { end: { length: 7 } } },
      },
      {
        type: 'link',
        encodings: { from: endpointA, to: endpointB },
        properties: { kind: 'stroke', ribbon: { width: { kind: 'fixed', value: 8 } } },
      },
      {
        type: 'link',
        encodings: { steps: [{ kind: 'move', to: [0, 0] }] },
        properties: { projection: 'screen' },
      },
      {
        type: 'link',
        encodings: { steps: [{ kind: 'move', to: [0, 0] }] },
        properties: { projectionOptions: { interpolation: 'chord' } },
      },
      {
        type: 'link',
        encodings: { from: endpointA, to: endpointB },
        properties: { kind: 'ribbon' },
      },
      {
        type: 'link',
        encodings: { from: endpointA, to: endpointB },
        properties: { kind: 'ribbon', cornerRadius: 3, ribbon: { width: { kind: 'fixed', value: 2 } } },
      },
      {
        type: 'link',
        encodings: { from: endpointA, to: endpointB, ribbon: { width: 'w' } },
        properties: { kind: 'ribbon', ribbon: { width: { kind: 'profile', name: 'bulge' } } },
      },
      {
        type: 'link',
        encodings: { from: endpointA, to: endpointB, ribbon: {} },
        properties: { kind: 'ribbon', ribbon: { width: { kind: 'fixed', value: 4 } } },
      },
      {
        type: 'link',
        encodings: { from: reference, to: coordinate },
        properties: { projection: 'coordinate' },
      },
      {
        type: 'link',
        encodings: { from: coordinate, to: reference },
        properties: { projectionOptions: { interpolation: 'chord' } },
      },
      {
        type: 'link',
        encodings: { from: endpointA, to: endpointB },
        properties: { projection: 'screen', projectionOptions: { interpolation: 'chord' } },
      },
    ]) {
      expect(MarkSchema.safeParse(invalid).success).toBe(false);
    }

    expect(PathMarkSchema.safeParse({ type: 'path', encodings: { from: endpointA } }).success).toBe(false);
    expect(
      PathMarkSchema.safeParse({
        type: 'path',
        properties: { kind: 'ribbon', fill: '#336699' },
        encodings: { position: endpointA, ribbon: { width: 'w' } },
      }).success,
    ).toBe(false);
  });

  it('LinkEndpointSchema 区分坐标与图元引用且 properties 省略与空对象均不物化 projection', () => {
    const omitted = LinkMarkSchema.parse({ type: 'link', encodings: { from: coordinate, to: reference } });
    expect(omitted.properties?.projection).toBeUndefined();

    for (const from of [coordinate, reference]) {
      const parsed = LinkMarkSchema.parse({ type: 'link', encodings: { from, to: reference }, properties: {} });
      expect(parsed.properties?.projection).toBeUndefined();
    }

    expect(PlotLinkStepSchema.parse({ kind: 'move', to: dataPosition }).kind).toBe('move');

    for (const invalidFrom of [
      { ...reference, ...coordinate },
      { mark: 'nodes', key: { field: 'source', value: 'a' } },
      { mark: 'nodes', key: { fraction: 'start' } },
    ]) {
      expect(LinkMarkSchema.safeParse({ type: 'link', encodings: { from: invalidFrom, to: coordinate } }).success).toBe(
        false,
      );
    }
  });

  it('PlotLinkStepSchema 接线数据坐标与图元目标槽位，并拒绝控制点引用与混合目标', () => {
    for (const step of [
      { kind: 'line', to: dataPosition },
      { kind: 'bend', to: { mark: 'nodes', key: { field: 'target' } }, outAngle: 30 },
      { kind: 'cubic', to: dataPosition, control1: [1, 2], control2: dataPosition },
      { kind: 'axis-line', axis: 'horizontal', to: dataPosition },
      { kind: 'smooth', points: [dataPosition, { relative: [10, 20] }] },
    ]) {
      const source = stepMark(step);
      expect(LinkMarkSchema.parse(source).encodings).toEqual(source.encodings);
    }

    for (const invalidStep of [
      { kind: 'curve', to: [1, 2], control: { mark: 'nodes', key: { value: 'a' } } },
      { kind: 'line', to: { relative: [1, 2], ...dataPosition } },
      { kind: 'line', to: { relative: [1, 2], mark: 'nodes', key: { value: 'a' } } },
      { kind: 'axis-line', axis: 'horizontal', to: { id: 'node', ...dataPosition } },
    ]) {
      expect(LinkMarkSchema.safeParse(stepMark(invalidStep)).success).toBe(false);
    }
  });
});

describe('Mark anchorId 互斥契约', () => {
  const basePoint = {
    type: 'point' as const,
    encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
  };

  it('接受互斥的 field、template 与 generator 形式', () => {
    for (const anchorId of [
      { field: 'id' },
      { field: 'id', prefix: 'pt' },
      { template: 'pt.{field:id}' },
      { generator: 'custom' },
      { generator: 'custom', prefix: 'pt' },
    ]) {
      expect(MarkSchema.parse({ ...basePoint, anchorId })).toEqual({
        ...basePoint,
        anchorId,
        contributeToDomain: true,
      });
    }
  });

  it('拒绝空对象及混合互斥字段', () => {
    for (const anchorId of [
      {},
      { prefix: 'pt' },
      { field: 'id', template: 'pt.{field:id}' },
      { template: 'pt.{field:id}', prefix: 'pt' },
      { template: 'pt.{field:id}', generator: 'custom' },
    ]) {
      expect(MarkSchema.safeParse({ ...basePoint, anchorId }).success).toBe(false);
    }
  });
});
