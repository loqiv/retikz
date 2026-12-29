import { expect } from 'vitest';

import { defineBenchmark } from '../../../../../scripts/benchmarks/scenario';
import { evaluateTrack, sampleAnimationTrack } from '../../src/_animation/evaluate';
import { createColorOklchInterpolator, lerpColorOklch } from '../../src/_animation/oklch';
import { makeAnimationTrackWorkloads } from '../_static-workloads';

const tracks = makeAnimationTrackWorkloads();

// 1. 单时刻轨道求值（evaluateTrack）
defineBenchmark(
  {
    id: 'static/animation/evaluate/scalar-linear-2kf',
    dimensions: ['动画轨道求值', '标量 · linear', '2 关键帧'],
  },
  () => ({
    run: () => evaluateTrack(tracks.scalarLinear2, 350),
    verify: result => expect(result?.value).toBeCloseTo(0.35, 10),
  }),
);

defineBenchmark(
  {
    id: 'static/animation/evaluate/scalar-bezier-2kf',
    dimensions: ['动画轨道求值', '标量 · ease-in-out', '2 关键帧'],
  },
  () => ({
    run: () => evaluateTrack(tracks.scalarBezier2, 350),
    verify: result => {
      expect(typeof result?.value).toBe('number');
      expect(result!.value as number).toBeGreaterThan(40);
      expect(result!.value as number).toBeLessThan(120);
    },
  }),
);

defineBenchmark(
  {
    id: 'static/animation/evaluate/scalar-custom-bezier-16kf',
    dimensions: ['动画轨道求值', '标量 · 自定义贝塞尔 + alternate', '16 关键帧'],
  },
  () => ({
    run: () => evaluateTrack(tracks.scalarCustomBezier16, 2450),
    verify: result => {
      expect(typeof result?.value).toBe('number');
      expect(Number.isFinite(result!.value as number)).toBe(true);
    },
  }),
);

defineBenchmark(
  {
    id: 'static/animation/evaluate/viewbox-2kf',
    dimensions: ['动画轨道求值', 'viewBox 四元组 · ease', '2 关键帧'],
  },
  () => ({
    run: () => evaluateTrack(tracks.viewBoxTrack, 500),
    verify: result => {
      const box = result?.value as ReadonlyArray<number>;
      expect(box).toHaveLength(4);
      expect(box[0]).toBeGreaterThan(60);
      expect(box[2]).toBeLessThan(600);
    },
  }),
);

defineBenchmark(
  {
    id: 'static/animation/evaluate/color-hex-2kf',
    dimensions: ['动画轨道求值', '颜色 #hex · OKLCH', '2 关键帧'],
  },
  () => ({
    run: () => evaluateTrack(tracks.colorHexTrack, 500),
    verify: result => expect(result?.value).toMatch(/^#[0-9a-f]{6}$/),
  }),
);

defineBenchmark(
  {
    id: 'static/animation/evaluate/color-oklch-2kf',
    dimensions: ['动画轨道求值', '颜色 oklch() · 含透明度', '2 关键帧'],
  },
  () => ({
    run: () => evaluateTrack(tracks.colorOklchTrack, 500),
    verify: result => expect(result?.value).toMatch(/^#[0-9a-f]{8}$/),
  }),
);

// 2. OKLCH 颜色插值（冷解析 vs 预解析复用插值器）
defineBenchmark(
  {
    id: 'static/animation/oklch/lerp-hex',
    dimensions: ['OKLCH 颜色插值', '单次冷解析（#hex）', '单次'],
  },
  () => ({
    run: () => lerpColorOklch('#2563eb', '#ef4444', 0.42),
    verify: color => expect(color).toMatch(/^#[0-9a-f]{6}$/),
  }),
);

defineBenchmark(
  {
    id: 'static/animation/oklch/interpolator-hex',
    dimensions: ['OKLCH 颜色插值', '预解析插值器复用（#hex）', '单次'],
  },
  () => {
    const lerp = createColorOklchInterpolator('#2563eb', '#ef4444');
    return {
      run: () => lerp(0.42),
      verify: color => expect(color).toMatch(/^#[0-9a-f]{6}$/),
    };
  },
);

// 3. 离线轨道分段采样（sampleAnimationTrack，每段 32 步）
defineBenchmark(
  {
    id: 'static/animation/sample/scalar-2kf',
    dimensions: ['动画轨道离线采样', '标量 · ease-in-out', '2 关键帧（33 样本）'],
  },
  () => ({
    run: () => sampleAnimationTrack(tracks.scalarBezier2),
    verify: samples => {
      expect(samples).toHaveLength(33);
      expect(samples[0]).toEqual({ offset: 0, value: 0 });
      expect(samples.at(-1)).toEqual({ offset: 1, value: 240 });
    },
  }),
);

defineBenchmark(
  {
    id: 'static/animation/sample/color-oklch-2kf',
    dimensions: ['动画轨道离线采样', '颜色 · OKLCH 预解析', '2 关键帧（33 样本）'],
  },
  () => ({
    run: () => sampleAnimationTrack(tracks.colorHexTrack),
    verify: samples => {
      expect(samples).toHaveLength(33);
      expect(samples[16].value).toMatch(/^#[0-9a-f]{6}$/);
    },
  }),
);

defineBenchmark(
  {
    id: 'static/animation/sample/scalar-16kf',
    dimensions: ['动画轨道离线采样', '标量 · 自定义贝塞尔', '16 关键帧（481 样本）'],
  },
  () => ({
    run: () => sampleAnimationTrack(tracks.scalarCustomBezier16),
    verify: samples => {
      expect(samples).toHaveLength(481);
      expect(samples[0].offset).toBe(0);
      expect(samples.at(-1)?.offset).toBe(1);
    },
  }),
);
