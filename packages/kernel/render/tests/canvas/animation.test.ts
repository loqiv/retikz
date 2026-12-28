import type { CanonicalAnimationTrack, PathPrimitive, RectPrimitive, Scene, ScenePrimitive } from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';

import { drawScene } from '../../src/canvas';
import { drawSceneWithClock } from '../../src/canvas/emit';

/**
 * Canvas 动画播放：drawScene({time}) 逐帧应用 opacity/transform/pathDraw/自定义；无 time = 静态帧；
 *   自定义未注册 / pathDraw 无描边 warn；camera viewBox 叠 ctx 变换
 */
type Call = { name: string; args: Array<unknown>; globalAlpha: number; lineDashOffset: number };

type SpyCtx = CanvasRenderingContext2D & { calls: Array<Call> };

const createCtx = (): SpyCtx => {
  const calls: Array<Call> = [];
  const stack: Array<{ globalAlpha: number }> = [];
  const rec =
    (name: string) =>
    (...args: Array<unknown>) => {
      if (name === 'save') stack.push({ globalAlpha: ctx.globalAlpha });
      if (name === 'restore') {
        const snapshot = stack.pop();
        if (snapshot) ctx.globalAlpha = snapshot.globalAlpha;
      }

      calls.push({ name, args, globalAlpha: ctx.globalAlpha, lineDashOffset: ctx.lineDashOffset });
    };
  const ctx = {
    calls,
    globalAlpha: 1,
    lineWidth: 1,
    lineDashOffset: 0,
    fillStyle: '#000',
    strokeStyle: '#000',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineCap: 'butt',
    lineJoin: 'miter',
  } as unknown as SpyCtx;

  for (const m of [
    'save',
    'restore',
    'beginPath',
    'rect',
    'moveTo',
    'lineTo',
    'quadraticCurveTo',
    'bezierCurveTo',
    'closePath',
    'arc',
    'ellipse',
    'fill',
    'fillRect',
    'stroke',
    'strokeRect',
    'setLineDash',
    'translate',
    'scale',
    'rotate',
    'fillText',
    'clip',
  ]) {
    (ctx as unknown as Record<string, unknown>)[m] = rec(m);
  }

  return ctx;
};

const layout = { x: 0, y: 0, width: 100, height: 100 };

const scene = (primitives: Array<ScenePrimitive>, animations?: Array<CanonicalAnimationTrack>): Scene => ({
  resources: { paints: [], clips: [] },
  primitives,
  layout,
  animations: animations ?? [],
});

const rect = (extra: Partial<RectPrimitive> = {}): RectPrimitive => ({
  type: 'rect',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  fill: '#f00',
  ...extra,
});

const argsOf = (ctx: SpyCtx, name: string): Array<Array<unknown>> =>
  ctx.calls.filter(c => c.name === name).map(c => c.args);

describe('Happy：drawScene({time}) 应用通道', () => {
  it('分别应用填充透明度、描边透明度与虚线偏移', () => {
    const animations: Array<CanonicalAnimationTrack> = [
      {
        property: 'fillOpacity',
        keyframes: [
          { at: 0, value: 0 },
          { at: 1, value: 1 },
        ],
        duration: 400,
      },
      {
        property: 'strokeOpacity',
        keyframes: [
          { at: 0, value: 0 },
          { at: 1, value: 0.5 },
        ],
        duration: 400,
      },
      {
        property: 'dashOffset',
        keyframes: [
          { at: 0, value: -10 },
          { at: 1, value: 10 },
        ],
        duration: 400,
      },
    ];
    const ctx = createCtx();
    drawScene(ctx, scene([rect({ opacity: 0.5, stroke: '#000', dashPattern: [4, 2], animations })]), { time: 200 });
    expect(ctx.calls.find(call => call.name === 'fill' || call.name === 'fillRect')?.globalAlpha).toBeCloseTo(0.25);
    expect(ctx.calls.find(call => call.name === 'stroke' || call.name === 'strokeRect')?.globalAlpha).toBeCloseTo(
      0.125,
    );
    expect(ctx.calls.find(call => call.name === 'stroke' || call.name === 'strokeRect')?.lineDashOffset).toBe(0);
  });

  it.each([false, true])('pathDraw 优先于 dashOffset，与声明顺序无关：%s', reverse => {
    const draw: CanonicalAnimationTrack = {
      property: 'pathDraw',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
      duration: 400,
    };
    const dash: CanonicalAnimationTrack = {
      property: 'dashOffset',
      keyframes: [
        { at: 0, value: 100 },
        { at: 1, value: 200 },
      ],
      duration: 400,
    };
    const ctx = createCtx();
    const warn = vi.fn();
    drawScene(ctx, scene([rect({ stroke: '#000', animations: reverse ? [dash, draw] : [draw, dash] })]), {
      time: 200,
      onWarn: warn,
    });
    expect(ctx.calls.find(call => call.name === 'stroke' || call.name === 'strokeRect')?.lineDashOffset).toBe(20);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('dashOffset conflicts with pathDraw') }),
    );
  });
  it('translateX track 在中点 → ctx.translate(50, 0)', () => {
    const t: CanonicalAnimationTrack = {
      property: 'translateX',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 100 },
      ],
      duration: 400,
    };
    const ctx = createCtx();
    drawScene(ctx, scene([rect({ animations: [t] })]), { time: 200 });

    expect(argsOf(ctx, 'translate')).toContainEqual([50, 0]);
  });

  it('scaleY + origin bottom 在中点 → 绕支点 ctx.scale(1, 0.5)', () => {
    const t: CanonicalAnimationTrack = {
      property: 'scaleY',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
      duration: 400,
      origin: 'bottom',
    };
    const ctx = createCtx();
    drawScene(ctx, scene([rect({ animations: [t] })]), { time: 200 });

    expect(argsOf(ctx, 'scale')).toContainEqual([1, 0.5]);
    expect(argsOf(ctx, 'translate')).toContainEqual([5, 10]); // rect 10×10 bottom 支点
  });

  it('pathDraw（有描边）→ setLineDash([len]) + lineDashOffset 设置', () => {
    const path: PathPrimitive = {
      type: 'path',
      commands: [
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [10, 0] },
      ],
      stroke: '#000',
    };
    const draw: CanonicalAnimationTrack = {
      property: 'pathDraw',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
      duration: 400,
    };
    const ctx = createCtx();
    drawScene(ctx, scene([{ ...path, animations: [draw] }]), { time: 200 });
    const dash = argsOf(ctx, 'setLineDash').find(a => Array.isArray(a[0]) && (a[0] as Array<number>).length === 1);

    expect(dash).toBeDefined();
    expect((dash![0] as Array<number>)[0]).toBeCloseTo(10); // 线长 10
    expect(ctx.lineDashOffset).toBeCloseTo(5); // len*(1-0.5)
  });

  it('pathDraw 中间帧：超整圈弧按规范化扫角绘制并与弧长一致，二次贝塞尔使用曲线弧长而非弦长', () => {
    const draw: CanonicalAnimationTrack = {
      property: 'pathDraw',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
      duration: 400,
    };

    const overArc: PathPrimitive = {
      type: 'path',
      commands: [{ kind: 'arc', center: [0, 0], radius: 10, startAngle: 0, endAngle: 450 }],
      stroke: '#000',
      animations: [draw],
    };
    const arcCtx = createCtx();
    drawScene(arcCtx, scene([overArc]), { time: 200 });

    const arcCall = argsOf(arcCtx, 'arc')[0];
    expect(arcCall[3]).toBeCloseTo(0, 8);
    expect(arcCall[4]).toBeCloseTo(Math.PI / 2, 8);

    const arcDash = argsOf(arcCtx, 'setLineDash').find(
      a => Array.isArray(a[0]) && (a[0] as Array<number>).length === 1,
    );
    const expectedArcLen = 5 * Math.PI;
    expect((arcDash![0] as Array<number>)[0]).toBeCloseTo(expectedArcLen, 6);
    expect(arcCtx.lineDashOffset).toBeCloseTo(expectedArcLen * 0.5, 6);

    const quadPath: PathPrimitive = {
      type: 'path',
      commands: [
        { kind: 'move', to: [0, 0] },
        { kind: 'quad', control: [50, 100], to: [100, 0] },
      ],
      stroke: '#000',
      animations: [draw],
    };
    const quadCtx = createCtx();
    drawScene(quadCtx, scene([quadPath]), { time: 200 });
    const quadDash = argsOf(quadCtx, 'setLineDash').find(
      a => Array.isArray(a[0]) && (a[0] as Array<number>).length === 1,
    );
    const quadLen = (quadDash![0] as Array<number>)[0];
    expect(quadLen).toBeGreaterThan(140);
    expect(quadLen).toBeLessThan(160);
    expect(quadCtx.lineDashOffset).toBeCloseTo(quadLen * 0.5, 6);
  });

  it('pathDraw v=1（settled）→ 不加 [len] dash override（避免曲线弧长低估留永久缺口）', () => {
    const path: PathPrimitive = {
      type: 'path',
      commands: [
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [10, 0] },
      ],
      stroke: '#000',
    };
    const draw: CanonicalAnimationTrack = {
      property: 'pathDraw',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
      duration: 400,
    };
    const ctx = createCtx();
    drawScene(ctx, scene([{ ...path, animations: [draw] }]), { time: 400 }); // 末时刻 v=1
    const dash = argsOf(ctx, 'setLineDash').find(a => Array.isArray(a[0]) && (a[0] as Array<number>).length === 1);

    expect(dash).toBeUndefined();
  });

  it('组不透明轨道包裹 ctx.globalAlpha 中的子绘图', () => {
    const fade: CanonicalAnimationTrack = {
      property: 'opacity',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
      duration: 400,
    };
    const ctx = createCtx();
    drawScene(
      ctx,
      scene([
        {
          type: 'group',
          animations: [fade],
          children: [rect()],
        },
      ]),
      { time: 200 },
    );
    const fillCall = ctx.calls.find(c => c.name === 'fill' || c.name === 'fillRect');

    expect(fillCall?.globalAlpha).toBeCloseTo(0.5);
    expect(ctx.globalAlpha).toBe(1);
  });
});

describe('边界', () => {
  it('无 time → 不应用动画（无 translate 调用，与现状一致）', () => {
    const t: CanonicalAnimationTrack = {
      property: 'translateX',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 100 },
      ],
      duration: 400,
    };
    const ctx = createCtx();
    drawScene(ctx, scene([rect({ animations: [t] })]));

    expect(argsOf(ctx, 'translate')).toHaveLength(0);
  });

  it('fill forwards：time 超时长 → 停末帧（scale 1）', () => {
    const t: CanonicalAnimationTrack = {
      property: 'scaleX',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
      duration: 400,
    };
    const ctx = createCtx();
    drawScene(ctx, scene([rect({ animations: [t] })]), { time: 9999 });

    expect(argsOf(ctx, 'scale')).toContainEqual([1, 1]);
  });
});

describe('trigger 过滤（auto 时钟只施加 load/缺省 track）', () => {
  it('混合 load + manual：load translateX 应用、manual translateY 不应用', () => {
    const load: CanonicalAnimationTrack = {
      property: 'translateX',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 100 },
      ],
      duration: 400,
    };
    const manual: CanonicalAnimationTrack = {
      property: 'translateY',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 100 },
      ],
      duration: 400,
      trigger: 'manual',
    };
    const ctx = createCtx();
    drawScene(ctx, scene([rect({ animations: [load, manual] })]), { time: 200 });

    expect(argsOf(ctx, 'translate')).toContainEqual([50, 0]); // load 生效
    expect(argsOf(ctx, 'translate')).not.toContainEqual([0, 50]); // manual 不自动跑
  });

  it('onEvent / visible track 同样不被 auto 时钟施加', () => {
    const onEvent: CanonicalAnimationTrack = {
      property: 'translateX',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 100 },
      ],
      duration: 400,
      trigger: { onEvent: 'click' },
    };
    const visible: CanonicalAnimationTrack = {
      property: 'translateY',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 100 },
      ],
      duration: 400,
      trigger: 'visible',
    };
    const ctx = createCtx();
    drawScene(ctx, scene([rect({ animations: [onEvent, visible] })]), { time: 200 });

    expect(argsOf(ctx, 'translate')).toHaveLength(0);
  });
});

describe('降级', () => {
  it('pathDraw 挂无描边元素 → warn + skip', () => {
    const warn = vi.fn();
    const draw: CanonicalAnimationTrack = {
      property: 'pathDraw',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
      duration: 400,
    };
    drawScene(createCtx(), scene([rect({ animations: [draw] })]), { time: 200, onWarn: warn });

    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ feature: 'animation' }));
  });

  it('组填充/描边/strokeWidth/pathDraw 轨道警告并跳过不支持的通道', () => {
    const warn = vi.fn();
    const tracks: Array<CanonicalAnimationTrack> = [
      {
        property: 'fill',
        keyframes: [
          { at: 0, value: '#000' },
          { at: 1, value: '#fff' },
        ],
        duration: 400,
      },
      {
        property: 'stroke',
        keyframes: [
          { at: 0, value: '#000' },
          { at: 1, value: '#fff' },
        ],
        duration: 400,
      },
      {
        property: 'strokeWidth',
        keyframes: [
          { at: 0, value: 1 },
          { at: 1, value: 3 },
        ],
        duration: 400,
      },
      {
        property: 'pathDraw',
        keyframes: [
          { at: 0, value: 0 },
          { at: 1, value: 1 },
        ],
        duration: 400,
      },
    ];
    drawScene(createCtx(), scene([{ type: 'group', animations: tracks, children: [rect()] }]), {
      time: 200,
      onWarn: warn,
    });
    const messages = warn.mock.calls.map(call => String(call[0].message));

    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringContaining('group property "fill"'),
        expect.stringContaining('group property "stroke"'),
        expect.stringContaining('group property "strokeWidth"'),
        expect.stringContaining('pathDraw'),
      ]),
    );
  });
});

describe('交互', () => {
  it('camera viewBox → 绘制前叠 ctx.translate + scale', () => {
    const camera: CanonicalAnimationTrack = {
      property: 'viewBox',
      keyframes: [
        { at: 0, value: [0, 0, 100, 100] },
        { at: 1, value: [25, 25, 50, 50] },
      ],
      duration: 400,
    };
    const ctx = createCtx();

    // t=400 末帧取景 [25,25,50,50] → sx=sy=2，translate(-50,-50)
    drawScene(ctx, scene([rect()], [camera]), { time: 400 });

    expect(argsOf(ctx, 'scale')).toContainEqual([2, 2]);
    expect(argsOf(ctx, 'translate')).toContainEqual([-50, -50]);
  });

  it('camera：非自动播（manual）镜头不随共享时钟自动播（与 SVG 一致，按 trigger 过滤）', () => {
    const camera: CanonicalAnimationTrack = {
      property: 'viewBox',
      trigger: 'manual',
      keyframes: [
        { at: 0, value: [0, 0, 100, 100] },
        { at: 1, value: [25, 25, 50, 50] },
      ],
      duration: 400,
    };
    const ctx = createCtx();
    drawScene(ctx, scene([rect()], [camera]), { time: 400 });

    expect(argsOf(ctx, 'scale')).not.toContainEqual([2, 2]); // manual 镜头不自动叠取景
  });

  it('camera：多条自动播 viewBox track 逐层叠加（非只取首个）', () => {
    const camA: CanonicalAnimationTrack = {
      property: 'viewBox',
      keyframes: [
        { at: 0, value: [0, 0, 100, 100] },
        { at: 1, value: [0, 0, 50, 50] },
      ],
      duration: 400,
    };
    const camB: CanonicalAnimationTrack = {
      property: 'viewBox',
      keyframes: [
        { at: 0, value: [0, 0, 100, 100] },
        { at: 1, value: [0, 0, 50, 100] },
      ],
      duration: 400,
    };
    const ctx = createCtx();
    drawScene(ctx, scene([rect()], [camA, camB]), { time: 400 });

    // camA → scale(2,2)；camB → scale(2,1)；两条都被施加（旧实现只取首个）
    expect(argsOf(ctx, 'scale')).toContainEqual([2, 2]);
    expect(argsOf(ctx, 'scale')).toContainEqual([2, 1]);
  });
});

describe('per-id 虚拟时钟（registry + resolvePrimitiveAnimation）', () => {
  it('resolvePrimitiveAnimation skip → 跳过全部 track（渲染 base，无 translate）', () => {
    const t: CanonicalAnimationTrack = {
      property: 'translateX',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 100 },
      ],
      duration: 400,
    };
    const ctx = createCtx();
    drawSceneWithClock(ctx, scene([rect({ id: 'a', animations: [t] })]), {
      time: 200,
      resolvePrimitiveAnimation: () => ({ mode: 'skip' }),
    });

    expect(argsOf(ctx, 'translate')).not.toContainEqual([50, 0]);
  });

  it('manual track：includeNonAutoplay=false 不施加；=true 施加', () => {
    const t: CanonicalAnimationTrack = {
      property: 'translateX',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 100 },
      ],
      duration: 400,
      trigger: 'manual',
    };
    const off = createCtx();
    drawSceneWithClock(off, scene([rect({ id: 'a', animations: [t] })]), {
      time: 200,
      resolvePrimitiveAnimation: () => ({ mode: 'at', time: 200, includeNonAutoplay: false }),
    });

    expect(argsOf(off, 'translate')).not.toContainEqual([50, 0]);

    const on = createCtx();
    drawSceneWithClock(on, scene([rect({ id: 'a', animations: [t] })]), {
      time: 200,
      resolvePrimitiveAnimation: () => ({ mode: 'at', time: 200, includeNonAutoplay: true }),
    });

    expect(argsOf(on, 'translate')).toContainEqual([50, 0]);
  });
});

it('资源动画使用每个宿主而不是本地 id 来解析播放', () => {
  const content: ScenePrimitive = {
    type: 'rect',
    id: 'local',
    x: 0,
    y: 0,
    width: 4,
    height: 4,
    fill: 'red',
    animations: [
      {
        property: 'opacity',
        duration: 100,
        trigger: 'manual',
        keyframes: [
          { at: 0, value: 0 },
          { at: 1, value: 1 },
        ],
      },
    ],
  };
  const spec = { shape: 'test', baseSize: 10, refX: 10, markerWidth: 10, markerHeight: 10, marker: [content] };
  const ctx = createCtx();
  const resolve = vi.fn((id: string | undefined) => ({
    mode: 'at' as const,
    time: id === 'A' ? 25 : 75,
    includeNonAutoplay: true,
  }));
  drawSceneWithClock(
    ctx,
    scene(
      ['A', 'B'].map(id => ({
        type: 'path',
        id,
        stroke: 'black',
        strokeWidth: 1,
        fill: 'none',
        commands: [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [20, 0] },
        ],
        arrowEnd: spec,
      })),
    ),
    { resolvePrimitiveAnimation: resolve },
  );
  expect(resolve.mock.calls.map(call => call[0])).toEqual(['A', 'B']);
  expect(
    ctx.calls.filter(call => call.name === 'fill' || call.name === 'fillRect').map(call => call.globalAlpha),
  ).toEqual([0.25, 0.75]);
});

it('pathDraw 完成态（v >= 1）清空原始 dashPattern，与 SVG 实线完成态对齐', () => {
  const ctx = createCtx();
  const track: CanonicalAnimationTrack = {
    property: 'pathDraw',
    duration: 400,
    keyframes: [
      { at: 0, value: 0 },
      { at: 1, value: 1 },
    ],
  };
  drawScene(
    ctx,
    scene([
      {
        type: 'path',
        stroke: '#111',
        strokeWidth: 2,
        dashPattern: [6, 3],
        dashOffset: 2,
        commands: [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [40, 0] },
        ],
        animations: [track],
      },
    ]),
    { time: 400 },
  );

  expect(argsOf(ctx, 'setLineDash').at(-1)).toEqual([[]]);
  expect(ctx.calls.find(call => call.name === 'stroke')).toBeDefined();
});

it('camera viewBox 通过 resolveCameraTriggerTime 响应 visible 与 onEvent 触发器', () => {
  const camera: CanonicalAnimationTrack = {
    property: 'viewBox',
    trigger: 'visible',
    keyframes: [
      { at: 0, value: [0, 0, 100, 100] },
      { at: 1, value: [25, 25, 50, 50] },
    ],
    duration: 400,
  };
  const idleCtx = createCtx();
  drawSceneWithClock(idleCtx, scene([rect()], [camera]), {
    time: 400,
    resolveCameraTriggerTime: () => undefined,
  });
  expect(argsOf(idleCtx, 'scale')).not.toContainEqual([2, 2]);

  const activeCtx = createCtx();
  drawSceneWithClock(activeCtx, scene([rect()], [camera]), {
    time: 400,
    resolveCameraTriggerTime: key => (key === 'visible' ? 400 : undefined),
  });
  expect(argsOf(activeCtx, 'scale')).toContainEqual([2, 2]);
  expect(argsOf(activeCtx, 'translate')).toContainEqual([-50, -50]);
});
