import type { CanonicalAnimationTrack, IRNode, IRPath, IRScene, Scene, ScenePrimitive } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';

import { compileFrame } from './_frames';

/** 100k 档静态 Canvas 画布视口限制（对齐 Vanilla，避免超出浏览器画布最大高度） */
export const LARGE_CANVAS_VIEWPORT = { width: 800, height: 4096 } as const;

/** 浅拷贝 Scene 以绕开 prepareSceneContent 的 WeakMap 缓存，保持冷静态调用语义 */
export const freshScene = (scene: Scene): Scene => ({ ...scene });

/** 编译静态 IR 为只读 Scene（计时外准备） */
export const compileStaticScene = (ir: IRScene): Scene => compileFrame(ir).compilation.result.scene;

/** 同时触发静态 SVG 三项优化（空组拍平、连续纯变换合并、主字体提升、<defs>/<use> 路径共享）的确定性 Scene */
export const makeStaticOptimizeScene = (count: number): Scene => {
  const columns = Math.ceil(Math.sqrt(count));
  const glyphCommands: Extract<ScenePrimitive, { type: 'path' }>['commands'] = [
    { kind: 'move', to: [0, 0] },
    { kind: 'cubic', control1: [4, -10], control2: [12, -10], to: [16, 0] },
    { kind: 'cubic', control1: [20, 10], control2: [28, 10], to: [32, 0] },
    { kind: 'cubic', control1: [28, 12], control2: [20, 14], to: [16, 8] },
    { kind: 'cubic', control1: [12, 14], control2: [4, 12], to: [0, 0] },
    { kind: 'close' },
  ];
  const palette = ['#2563eb', '#0f766e', '#d97706', '#dc2626'];
  const primitives: Array<ScenePrimitive> = [];

  for (let i = 0; i < count; i += 1) {
    const x = 16 + (i % columns) * 44;
    const y = 16 + Math.floor(i / columns) * 32;
    // 外层连续纯 transform 组 + 内层空组 + 可共享路径与显式同字体文本
    primitives.push({
      type: 'group',
      transforms: [{ kind: 'translate', x, y }],
      children: [
        {
          type: 'group',
          transforms: [{ kind: 'scale', x: 1.05, y: 1.05 }],
          children: [
            {
              type: 'group',
              children: [
                {
                  type: 'path',
                  commands: glyphCommands,
                  fill: palette[i % palette.length],
                  stroke: '#1e293b',
                  strokeWidth: 1,
                },
              ],
            },
          ],
        },
      ],
    });
    primitives.push({
      type: 'text',
      x: x + 16,
      y: y + 22,
      lines: [{ text: `T${i}` }],
      fontSize: 9,
      fontFamily: 'Inter, sans-serif',
      align: 'middle',
      baseline: 'alphabetic',
      lineHeight: 11,
      measuredWidth: 16,
      measuredHeight: 11,
      fill: '#0f172a',
    });
  }

  return {
    layout: { x: 0, y: 0, width: columns * 44 + 32, height: Math.ceil(count / columns) * 32 + 32 },
    resources: { paints: [], clips: [] },
    animations: [],
    primitives,
  };
};

/** 含场景根镜头动画与多通道图元动画的静态截帧场景 */
export const makeStaticAnimatedScene = (count: number): Scene => {
  const columns = Math.ceil(Math.sqrt(count));
  const children: IRScene['children'] = Array.from({ length: count }, (_, i): IRNode => ({
    type: 'node',
    id: `anim-${i}`,
    position: [20 + (i % columns) * 28, 20 + Math.floor(i / columns) * 22],
    shape: i % 2 === 0 ? 'rectangle' : 'ellipse',
    layout: { width: 14, minimumSize: 14, padding: 0, margin: 0 },
    style: { fill: '#2563eb', stroke: '#0f172a' },
    animations: [
      {
        property: 'opacity',
        duration: 400,
        easing: 'ease-in-out',
        keyframes: [
          { at: 0, value: 0.2 },
          { at: 1, value: 1 },
        ],
      },
      {
        property: 'translateX',
        duration: 400,
        easing: 'ease',
        keyframes: [
          { at: 0, value: 0 },
          { at: 1, value: 12 },
        ],
      },
      ...(i % 4 === 0
        ? [
            {
              property: 'fill' as const,
              duration: 400,
              keyframes: [
                { at: 0, value: '#2563eb' as const },
                { at: 1, value: '#ef4444' as const },
              ],
            },
          ]
        : []),
    ],
  }));

  const width = columns * 28 + 40;
  const height = Math.ceil(count / columns) * 22 + 40;
  return compileStaticScene({
    type: 'scene',
    version: 1,
    viewBox: { x: 0, y: 0, width, height },
    animations: [
      {
        property: 'viewBox',
        duration: 400,
        easing: 'ease-in-out',
        keyframes: [
          { at: 0, value: [0, 0, width, height] },
          { at: 1, value: [10, 10, width - 20, height - 20] },
        ],
      },
    ],
    children,
  });
};

/** 含嵌套 CSS var(--...) 与 currentColor 的静态主题场景 */
export const makeCssVarScene = (count: number): Scene => {
  const columns = Math.ceil(Math.sqrt(count));
  const children: IRScene['children'] = Array.from({ length: count }, (_, i): IRNode => ({
    type: 'node',
    id: `var-${i}`,
    position: [20 + (i % columns) * 26, 20 + Math.floor(i / columns) * 20],
    shape: 'rectangle',
    layout: { width: 14, minimumSize: 14, padding: 0, margin: 0 },
    style: {
      fill: i % 2 === 0 ? 'var(--surface, #e2e8f0)' : 'var(--accent, var(--fallback-accent, #2563eb))',
      stroke: 'currentColor',
      strokeWidth: 1,
    },
  }));
  return compileStaticScene({ type: 'scene', version: 1, children });
};

/** 供静态几何聚合基准使用的嵌套变换组与混合曲线场景 */
export const makeHydrationGeometryWorkload = (count: number) => {
  const columns = Math.ceil(Math.sqrt(count));
  const targetId = 'target-multi';
  const singleId = 'target-single';
  const groupCount = 10;
  const perGroup = count / groupCount;
  const singlePaths: Array<PropertyPath> = [];
  const multiPaths: Array<PropertyPath> = [];

  const groups: Array<Extract<ScenePrimitive, { type: 'group' }>> = [];
  for (let g = 0; g < groupCount; g += 1) {
    const innerChildren: Array<ScenePrimitive> = [];
    for (let j = 0; j < perGroup; j += 1) {
      const idx = g * perGroup + j;
      const x = (idx % columns) * 20;
      const y = Math.floor(idx / columns) * 16;
      const isSingle = idx === Math.floor(count / 2);
      const isMulti = idx >= count - 8;
      const id = isSingle ? singleId : isMulti ? targetId : `bg-${idx}`;

      const prim: ScenePrimitive =
        idx % 3 === 0
          ? {
              type: 'path',
              id,
              commands: [
                { kind: 'move', to: [x, y] },
                { kind: 'cubic', control1: [x + 4, y - 6], control2: [x + 10, y + 6], to: [x + 14, y] },
                { kind: 'line', to: [x + 14, y + 10] },
              ],
              stroke: '#1e293b',
            }
          : idx % 3 === 1
            ? { type: 'ellipse', id, cx: x + 6, cy: y + 5, rx: 6, ry: 5, fill: '#2563eb' }
            : { type: 'rect', id, x, y, width: 12, height: 10, fill: '#0f766e' };

      innerChildren.push(prim);
      const path: PropertyPath = ['primitives', g, 'children', 0, 'children', j];
      if (isSingle) singlePaths.push(path);
      if (isMulti) multiPaths.push(path);
    }

    groups.push({
      type: 'group',
      transforms: [{ kind: 'translate', x: g * 5, y: g * 3 }],
      children: [
        {
          type: 'group',
          transforms: [{ kind: 'rotate', degrees: 15, cx: 0, cy: 0 }],
          children: innerChildren,
        },
      ],
    });
  }

  const scene: Scene = {
    layout: { x: 0, y: 0, width: columns * 20 + 100, height: Math.ceil(count / columns) * 16 + 100 },
    resources: { paints: [], clips: [] },
    animations: [],
    primitives: groups,
  };

  return { scene, singleId, targetId, singlePaths, multiPaths };
};

/** 供静态动画求值与采样基准使用的确定性轨道集合 */
export const makeAnimationTrackWorkloads = (): Readonly<{
  scalarLinear2: CanonicalAnimationTrack;
  scalarBezier2: CanonicalAnimationTrack;
  scalarCustomBezier16: CanonicalAnimationTrack;
  viewBoxTrack: CanonicalAnimationTrack;
  colorHexTrack: CanonicalAnimationTrack;
  colorOklchTrack: CanonicalAnimationTrack;
}> => {
  const frames16 = Array.from({ length: 16 }, (_, index) => ({
    at: index / 15,
    value: (index % 2 === 0 ? 0 : 100) + index * 2,
  }));

  return {
    scalarLinear2: {
      property: 'opacity',
      duration: 1000,
      easing: 'linear',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
    },
    scalarBezier2: {
      property: 'translateX',
      duration: 1000,
      easing: 'ease-in-out',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 240 },
      ],
    },
    scalarCustomBezier16: {
      property: 'translateX',
      duration: 1500,
      delay: 100,
      iterations: 4,
      direction: 'alternate',
      easing: [0.22, 1, 0.36, 1],
      keyframes: frames16,
    },
    viewBoxTrack: {
      property: 'viewBox',
      duration: 1000,
      easing: 'ease',
      keyframes: [
        { at: 0, value: [0, 0, 800, 400] },
        { at: 1, value: [120, 60, 400, 200] },
      ],
    },
    colorHexTrack: {
      property: 'fill',
      duration: 1000,
      easing: 'ease-in-out',
      keyframes: [
        { at: 0, value: '#2563eb' },
        { at: 1, value: '#ef4444' },
      ],
    },
    colorOklchTrack: {
      property: 'stroke',
      duration: 1000,
      easing: 'ease',
      keyframes: [
        { at: 0, value: 'oklch(0.65 0.18 250 / 0.8)' },
        { at: 1, value: 'oklch(0.72 0.2 30 / 1)' },
      ],
    },
  };
};

/** 创建带明确起止与路径命令计数校验的静态路径场景（备用） */
export const makeStaticPathScene = (count: number): Scene => {
  const columns = Math.ceil(Math.sqrt(count));
  const children: Array<IRPath> = Array.from({ length: count }, (_, i) => {
    const x = 16 + (i % columns) * 28;
    const y = 16 + Math.floor(i / columns) * 20;
    return {
      type: 'path',
      id: `sp-${i}`,
      style: { stroke: '#1e293b', strokeWidth: 1 },
      children: [
        { type: 'step', kind: 'move', to: [x, y] },
        { type: 'step', kind: 'line', to: [x + 14, y + 6] },
      ],
    };
  });
  return compileStaticScene({ type: 'scene', version: 1, children });
};
