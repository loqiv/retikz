import { describe, expect, it } from 'vitest';

import type { ScenePrimitive } from '../../../../../core/src/contract';
import { rectangleShape } from '../../../../../core/src/providers/shape';
import type { IRChild, IRScene } from '../../../../../core/src/schemas';
import { NodeSchema, ShapeRefSchema } from '../../../../../core/src/schemas';
import { compileTestResult } from '../../../helpers/compilation';
import { flattenPrims } from '../../../helpers/flatten';

const scene = (children: IRScene['children']): IRScene => ({ version: 1, type: 'scene', children });

const findByType = <T extends ScenePrimitive['type']>(
  prims: Array<ScenePrimitive>,
  type: T,
): Extract<ScenePrimitive, { type: T }> | undefined =>
  flattenPrims(prims).find((p): p is Extract<ScenePrimitive, { type: T }> => p.type === type);

const rectNode = (extra: Record<string, unknown> = {}): IRChild => ({
  type: 'node',
  id: 'r',
  position: [0, 0],
  text: 'A',
  ...extra,
});

// ─────────────────────────── Happy path ───────────────────────────

describe('rectangle — cornerRadius 入 params', () => {
  it('rectangle_rounded_from_params：{type:"rectangle", params:{cornerRadius:6}} → 圆角矩形（cornerRadius=6）', () => {
    const compiled = compileTestResult(
      scene([rectNode({ shape: { type: 'rectangle', params: { cornerRadius: 6 } } })]),
    ).scene;
    const r = findByType(compiled.primitives, 'rect');

    expect(r).toBeDefined();
    expect(r!.cornerRadius).toBe(6);
  });

  it('rectangle_rounded_zero_sharp：params.cornerRadius:0 → 直角（cornerRadius=0）', () => {
    const compiled = compileTestResult(
      scene([rectNode({ shape: { type: 'rectangle', params: { cornerRadius: 0 } } })]),
    ).scene;
    const r = findByType(compiled.primitives, 'rect');

    expect(r).toBeDefined();
    expect(r!.cornerRadius).toBe(0);
  });
});

// ─────────────────────────── 错误路径 ───────────────────────────

describe('rectangle — 错误路径（strictObject）', () => {
  it('rectangle_extra_params_rejected：{type:"rectangle", params:{foo:1}} → strictObject reject（编译期 throw）', () => {
    const ir = scene([rectNode({ shape: { type: 'rectangle', params: { foo: 1 } } })]);

    expect(() => compileTestResult(ir).scene).toThrow();

    // 裸 schema 同样拒
    expect(() => rectangleShape.paramsSchema.parse({ foo: 1 })).toThrow();
  });

  it('拒绝矩形负圆角 cornerRadius:-3', () => {
    expect(() => rectangleShape.paramsSchema.parse({ cornerRadius: -3 })).toThrow();
  });
});

// ─────────────────────────── round-trip + scaleParams ───────────────────────────

describe('矩形 — 往返/scaleParams', () => {
  it('roundtrip_nested_params：含 rectangle {cornerRadius} 的 IR → JSON → parse 等价', () => {
    const node = {
      type: 'node',
      id: 'r',
      position: [0, 0],
      shape: { type: 'rectangle', params: { cornerRadius: 6 } },
    };
    const parsed = NodeSchema.parse(node);
    const roundTripped = NodeSchema.parse(JSON.parse(JSON.stringify(parsed)));

    expect(roundTripped).toEqual(parsed);
    expect(roundTripped.shape).toEqual({ type: 'rectangle', params: { cornerRadius: 6 } });
  });

  it('ShapeRefSchema 解析 rectangle cornerRadius params', () => {
    const ref = { type: 'rectangle', params: { cornerRadius: 4 } };

    expect(ShapeRefSchema.parse(ref)).toEqual(ref);
  });

  it('rectangle_rounded_scaled：node scale=2 → cornerRadius 随长度协同 ×2', () => {
    // cornerRadius 是长度（与半径同性），scaleParams 用 uniform 几何均值因子缩放。
    expect(rectangleShape.scaleParams!({ cornerRadius: 6 }, 2, 2)).toEqual({ cornerRadius: 12 });

    // 无 cornerRadius 时 scaleParams 返回原 params 不变
    expect(rectangleShape.scaleParams!({}, 2, 2)).toEqual({});

    // 端到端：compile scale:2 → emit cornerRadius ×2
    const compiled = compileTestResult(
      scene([rectNode({ shape: { type: 'rectangle', params: { cornerRadius: 6 } }, scale: 2 })]),
    ).scene;
    const r = findByType(compiled.primitives, 'rect');

    expect(r).toBeDefined();
    expect(r!.cornerRadius).toBe(12);
  });
});
