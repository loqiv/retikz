import type { CanonicalAnimationTrack, PathPrimitive, RectPrimitive, Scene, ScenePrimitive } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { RenderWarning } from '../../src';
import { evaluateTrack } from '../../src/_animation';
import { buildSvgDocument, renderToSvgString } from '../../src/svg';
import type { SvgDocumentOptions, SvgNode } from '../../src/svg';

/**
 * SVG 动画播放：load→CSS @keyframes（SSR 零 JS）+ 交互→WAAPI 描述；property→SVG 映射；camera→group transform；
 *   {animate:false} 降级；无描边的 pathDraw 降级 warn；oklch 预采样；确定性
 */
const buildSvgFragment = (s: Scene, options: SvgDocumentOptions): Array<SvgNode> =>
  (buildSvgDocument(s, options).children ?? []).filter((child): child is SvgNode => typeof child !== 'string');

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

const FADE: CanonicalAnimationTrack = {
  property: 'opacity',
  keyframes: [
    { at: 0, value: 0 },
    { at: 1, value: 1 },
  ],
  duration: 400,
  trigger: 'load',
};

const GROW_UP: CanonicalAnimationTrack = {
  property: 'scaleY',
  keyframes: [
    { at: 0, value: 0 },
    { at: 1, value: 1 },
  ],
  duration: 500,
  origin: 'bottom',
  easing: 'ease-out',
};

/** 在 SvgNode 树里深度优先找首个匹配 tag 的节点 */
const findTag = (nodes: Array<SvgNode | string>, tag: string): SvgNode | undefined => {
  for (const n of nodes) {
    if (typeof n === 'string') continue;
    if (n.tag === tag) return n;

    const inner = findTag(n.children ?? [], tag);
    if (inner) return inner;
  }

  return undefined;
};

const collectWarns = () => {
  const warnings: Array<string> = [];
  return { onWarn: (warning: RenderWarning) => warnings.push(warning.message), warnings };
};

describe('Happy：load CSS + 交互 WAAPI + camera', () => {
  it('三项视觉通道同时支持播放与静态截帧', () => {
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
    const input = scene([rect({ stroke: '#000', dashPattern: [4, 2], animations })]);
    const snapshot = findTag(buildSvgFragment(input, { idPrefix: 't', snapshotAt: 200 }), 'rect');
    expect(snapshot?.attrs).toMatchObject({ 'fill-opacity': 0.5, 'stroke-opacity': 0.25, 'stroke-dashoffset': 0 });
    const css = String(findTag(buildSvgFragment(input, { idPrefix: 't' }), 'style')?.children?.[0]);
    expect(css).toContain('50%{fill-opacity:0.5;');
    expect(css).toContain('50%{stroke-opacity:0.25;');
    expect(css).toContain('50%{stroke-dashoffset:0;');
  });

  it('颜色段缓动覆盖轨道缓动，WAAPI 样本与共享求值一致且不重复缓动', () => {
    const color: CanonicalAnimationTrack = {
      property: 'fill',
      trigger: 'manual',
      duration: 400,
      easing: 'ease-out',
      keyframes: [
        { at: 0, value: '#ff0000', easing: 'ease-in' },
        { at: 1, value: '#0000ff' },
      ],
    };
    const node = findTag(buildSvgFragment(scene([rect({ animations: [color] })]), { idPrefix: 't' }), 'rect');
    const descriptors: Array<{
      timing: { easing: string };
      keyframes: Array<{ offset: number; fill: string; easing: string }>;
    }> = JSON.parse(String(node?.attrs['data-retikz-anim']));
    expect(descriptors[0].timing.easing).toBe('linear');
    expect(descriptors[0].keyframes.find(frame => frame.offset === 0.5)).toMatchObject({
      fill: evaluateTrack(color, 200)?.value,
      easing: 'linear',
    });
    const cssColor: CanonicalAnimationTrack = { ...color, trigger: 'load' };
    const css = String(
      findTag(buildSvgFragment(scene([rect({ animations: [cssColor] })]), { idPrefix: 't' }), 'style')?.children?.[0],
    );
    expect(css).toContain(`50%{fill:${String(evaluateTrack(color, 200)?.value)};`);
  });

  it.each([false, true])('SVG 跳过与 pathDraw 冲突的 dashOffset：%s', reverse => {
    const draw: CanonicalAnimationTrack = { ...FADE, property: 'pathDraw' };
    const dash: CanonicalAnimationTrack = {
      property: 'dashOffset',
      keyframes: [
        { at: 0, value: 100 },
        { at: 1, value: 200 },
      ],
      duration: 400,
    };
    const warnings = collectWarns();
    const output = buildSvgFragment(
      scene([rect({ stroke: '#000', animations: reverse ? [dash, draw] : [draw, dash] })]),
      { idPrefix: 't', snapshotAt: 200, ...warnings },
    );
    expect(findTag(output, 'rect')?.attrs['stroke-dashoffset']).toBe(0.5);
    expect(warnings.warnings.some(message => message.includes('dashOffset conflicts with pathDraw'))).toBe(true);
  });
  it('load opacity track → <style> 含 @keyframes，元素挂 class + animation', () => {
    const out = buildSvgFragment(scene([rect({ animations: [FADE] })]), { idPrefix: 't' });
    const style = findTag(out, 'style');

    expect(style).toBeDefined();

    const css = String(style!.children![0]);

    expect(css).toContain('@keyframes');
    expect(css).toContain('opacity:0');
    expect(css).toContain('opacity:1');
    expect(css).toContain('400ms');

    const r = findTag(out, 'rect')!;

    expect(typeof r.attrs.class).toBe('string');
    expect(css).toContain(`.${r.attrs.class}`);
  });

  it('keyframe 级 easing → @keyframes 内逐帧 animation-timing-function（非颜色通道，与 Canvas 一致）', () => {
    const t: CanonicalAnimationTrack = {
      property: 'opacity',
      keyframes: [
        { at: 0, value: 0, easing: 'ease-in' },
        { at: 1, value: 1 },
      ],
      duration: 400,
      trigger: 'load',
    };
    const out = buildSvgFragment(scene([rect({ animations: [t] })]), { idPrefix: 't' });
    const css = String(findTag(out, 'style')!.children![0]);

    const midpoint = Number(/50%\{opacity:([^;]+)/.exec(css)?.[1]);
    expect(midpoint).toBeCloseTo(Number(evaluateTrack(t, 200)?.value));
    expect(midpoint).toBeLessThan(0.5);
  });

  it('变换轨迹（scaleY + 原点底部）→ 包装器 <g> + 变换原点 + @keyframes 比例', () => {
    const out = buildSvgFragment(scene([rect({ animations: [GROW_UP] })]), { idPrefix: 't' });
    const g = findTag(out, 'g')!;

    expect(g).toBeDefined();
    expect(findTag([g], 'rect')).toBeDefined(); // rect 在 g 内

    const css = String(findTag(out, 'style')!.children![0]);

    expect(css).toContain('transform:scale(1, 0)');
    expect(css).toContain('transform:scale(1, 1)');
    expect(css).toContain('transform-origin:5px 10px'); // rect 10×10 的 bottom = (5,10)
    expect(css).toContain('transform-box:view-box');
  });

  it('transform wrapper 带 id 的元素 → wrapper <g> 打 data-retikz-animation-owner（供 context.animation per-id 双查）', () => {
    const out = buildSvgFragment(scene([rect({ id: 'n', animations: [GROW_UP] })]), { idPrefix: 't' });
    const g = findTag(out, 'g')!;

    expect(g.attrs['data-retikz-animation-owner']).toBe('n');
  });

  it('无 id 的元素 transform 动画 → wrapper 不打 owner 属性', () => {
    const out = buildSvgFragment(scene([rect({ animations: [GROW_UP] })]), { idPrefix: 't' });
    const g = findTag(out, 'g')!;

    expect(g.attrs['data-retikz-animation-owner']).toBeUndefined();
  });

  it('strokeWidth + pathDraw 映射：pathLength/dasharray setup + stroke-dashoffset keyframes', () => {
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
      duration: 600,
    };
    const sw: CanonicalAnimationTrack = {
      property: 'strokeWidth',
      keyframes: [
        { at: 0, value: 1 },
        { at: 1, value: 4 },
      ],
      duration: 300,
    };
    const out = buildSvgFragment(scene([{ ...path, animations: [draw, sw] }]), { idPrefix: 't' });
    const p = findTag(out, 'path')!;

    expect(p.attrs.pathLength).toBe(1);
    expect(p.attrs['stroke-dasharray']).toBe(1);

    const css = String(findTag(out, 'style')!.children![0]);

    expect(css).toContain('stroke-dashoffset:1'); // value 0 → offset 1
    expect(css).toContain('stroke-dashoffset:0'); // value 1 → offset 0
    expect(css).toContain('stroke-width:4');
  });

  it('交互 track（visible）→ 元素带 data-retikz-anim 描述，且无 <style>（无 load 规则）', () => {
    const visible: CanonicalAnimationTrack = { ...FADE, trigger: 'visible' };
    const out = buildSvgFragment(scene([rect({ animations: [visible] })]), { idPrefix: 't' });

    expect(findTag(out, 'style')).toBeUndefined();

    const r = findTag(out, 'rect')!;
    const desc = JSON.parse(String(r.attrs['data-retikz-anim']));

    expect(Array.isArray(desc)).toBe(true);
    expect('property' in desc[0]).toBe(false);
    expect(desc[0].keyframes[0]).toHaveProperty('opacity');
    expect(desc[0].trigger).toBe('visible');
    expect(desc[0].timing.duration).toBe(400);
  });

  it('camera（Scene.animations viewBox）→ 包一层 <g> transform 动画', () => {
    const camera: CanonicalAnimationTrack = {
      property: 'viewBox',
      keyframes: [
        { at: 0, value: [0, 0, 100, 100] },
        { at: 1, value: [25, 25, 50, 50] },
      ],
      duration: 800,
    };
    const out = buildSvgFragment(scene([rect()], [camera]), { idPrefix: 't' });
    const g = findTag(out, 'g')!;

    expect(g).toBeDefined();

    const css = String(findTag(out, 'style')!.children![0]);

    expect(css).toContain('translate(');
    expect(css).toContain('scale(2, 2)'); // 100/50 = 2
  });
});

describe('静态截帧 {at:t}（烘焙 evaluateTrack 求值，不 emit 动画）', () => {
  const LINEAR_FADE: CanonicalAnimationTrack = {
    property: 'opacity',
    keyframes: [
      { at: 0, value: 0 },
      { at: 1, value: 1 },
    ],
    duration: 400,
    easing: 'linear',
    trigger: 'load',
  };
  const LINEAR_GROW: CanonicalAnimationTrack = {
    property: 'scaleY',
    keyframes: [
      { at: 0, value: 0 },
      { at: 1, value: 1 },
    ],
    duration: 400,
    easing: 'linear',
    origin: 'bottom',
  };

  it('opacity 线性 at=200/400 → rect.opacity=0.5，且无 <style> / 无 data-retikz-anim', () => {
    const out = buildSvgFragment(scene([rect({ animations: [LINEAR_FADE] })]), { idPrefix: 't', snapshotAt: 200 });
    const r = findTag(out, 'rect')!;

    expect(r.attrs.opacity).toBe(0.5);
    expect(findTag(out, 'style')).toBeUndefined();
    expect(JSON.stringify(out)).not.toContain('data-retikz-anim');
  });

  it('≥持续时间→稳定（不透明度=底数 1）', () => {
    const out = buildSvgFragment(scene([rect({ animations: [LINEAR_FADE] })]), { idPrefix: 't', snapshotAt: 999 });

    expect(findTag(out, 'rect')!.attrs.opacity).toBe(1);
  });

  it('transform 通道（scaleY 线性 + origin bottom）at=200 → wrapper <g> 静态 transform + transform-origin', () => {
    const out = buildSvgFragment(scene([rect({ animations: [LINEAR_GROW] })]), { idPrefix: 't', snapshotAt: 200 });
    const g = findTag(out, 'g')!;

    expect(g.style?.transform).toBe('scale(1, 0.5)');
    expect(g.style?.['transform-origin']).toBe('5px 10px'); // rect 10×10 bottom = (5,10)
    expect(findTag([g], 'rect')).toBeDefined();
  });

  it('pathDraw 线性 at=200 → stroke-dashoffset 静态属性（1−value）+ pathLength', () => {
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
      easing: 'linear',
    };
    const out = buildSvgFragment(scene([{ ...path, animations: [draw] }]), { idPrefix: 't', snapshotAt: 200 });
    const p = findTag(out, 'path')!;

    expect(p.attrs.pathLength).toBe(1);
    expect(p.attrs['stroke-dasharray']).toBe(1);
    expect(p.attrs['stroke-dashoffset']).toBe(0.5);
  });

  it('camera（scene viewBox 线性）at=200 → 外层 <g> 静态 transform 取景', () => {
    const camera: CanonicalAnimationTrack = {
      property: 'viewBox',
      keyframes: [
        { at: 0, value: [0, 0, 100, 100] },
        { at: 1, value: [0, 0, 50, 50] },
      ],
      duration: 400,
      easing: 'linear',
    };
    const out = buildSvgFragment(scene([rect()], [camera]), { idPrefix: 't', snapshotAt: 200 });
    const g = findTag(out, 'g')!;

    expect(typeof g.style?.transform).toBe('string');
    expect(g.style?.transform).toContain('scale(');
  });

  it('非自动播 track（trigger:manual）不参与截帧 → 停 base（settled），不被烘焙', () => {
    const manualFade: CanonicalAnimationTrack = { ...LINEAR_FADE, trigger: 'manual' };
    const out = buildSvgFragment(scene([rect({ animations: [manualFade] })]), { idPrefix: 't', snapshotAt: 200 });
    const r = findTag(out, 'rect')!;

    expect(r.attrs.opacity).toBeUndefined(); // 未烘焙到中间值 0.5，保持 base
  });

  it('混合 load + manual 同元素：仅 load track 被烘焙', () => {
    const manualGrow: CanonicalAnimationTrack = { ...LINEAR_GROW, property: 'scaleX', trigger: 'manual' };
    const out = buildSvgFragment(scene([rect({ animations: [LINEAR_FADE, manualGrow] })]), {
      idPrefix: 't',
      snapshotAt: 200,
    });
    const r = findTag(out, 'rect')!;

    expect(r.attrs.opacity).toBe(0.5); // load fade 被烘焙

    // manual scaleX 不应产生 transform 包裹 <g>
    const g = findTag(out, 'g');

    expect(g === undefined || g.style?.transform === undefined).toBe(true);
  });
});

describe('边界', () => {
  it('{animate:false} → 无 <style>、无 data-retikz-anim，输出 = 静态 base', () => {
    const animated = renderToSvgString(scene([rect({ animations: [FADE, GROW_UP] })]), {
      idPrefix: 't',
      animate: false,
    });
    const plain = renderToSvgString(scene([rect()]), { idPrefix: 't' });

    expect(animated).toBe(plain);
    expect(animated).not.toContain('<style');
    expect(animated).not.toContain('data-retikz-anim');
  });

  it('省略 animations → 与现状等价（无 class / style）', () => {
    const out = buildSvgFragment(scene([rect()]), { idPrefix: 't' });

    expect(findTag(out, 'style')).toBeUndefined();
    expect(findTag(out, 'rect')!.attrs.class).toBeUndefined();
  });

  it('混合 load + 交互 同元素：各走各载体（class + data-retikz-anim）', () => {
    const interactive: CanonicalAnimationTrack = {
      property: 'strokeWidth',
      keyframes: [
        { at: 0, value: 1 },
        { at: 1, value: 3 },
      ],
      duration: 200,
      trigger: 'manual',
    };
    const out = buildSvgFragment(scene([rect({ stroke: '#000', animations: [FADE, interactive] })]), { idPrefix: 't' });
    const r = findTag(out, 'rect')!;

    expect(typeof r.attrs.class).toBe('string');
    expect(typeof r.attrs['data-retikz-anim']).toBe('string');
  });
});

describe('错误 / 降级', () => {
  it('pathDraw 挂无描边元素 → warn + skip（静态）', () => {
    const w = collectWarns();
    const draw: CanonicalAnimationTrack = {
      property: 'pathDraw',
      keyframes: [
        { at: 0, value: 0 },
        { at: 1, value: 1 },
      ],
      duration: 600,
    };
    const out = buildSvgFragment(
      scene([{ type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#f00', animations: [draw] }]),
      { idPrefix: 't', ...w },
    );

    expect(w.warnings.some(m => m.includes('pathDraw'))).toBe(true);
    expect(findTag(out, 'style')).toBeUndefined();
  });
});

describe('交互', () => {
  it('oklch 颜色 track → 预采样多帧（>2 块）+ 端点色正确', () => {
    const color: CanonicalAnimationTrack = {
      property: 'fill',
      keyframes: [
        { at: 0, value: '#ff0000' },
        { at: 1, value: '#0000ff' },
      ],
      duration: 400,
    };
    const css = String(
      findTag(buildSvgFragment(scene([rect({ animations: [color] })]), { idPrefix: 't' }), 'style')!.children![0],
    );
    const blocks = css.match(/%\{/g) ?? [];

    expect(blocks.length).toBeGreaterThan(2); // 预采样 → 多于两端点
    expect(css).toContain('0%{fill:#ff0000'); // 起点原色
    expect(css).toContain('fill:#0000ff'); // 终点（采样末值 = 蓝）
  });

  it('id + animations 共存（data-retikz-id 与 class 不冲突）', () => {
    const out = buildSvgFragment(scene([rect({ id: 'a', animations: [FADE] })]), { idPrefix: 't' });
    const r = findTag(out, 'rect')!;

    expect(r.attrs['data-retikz-id']).toBe('a');
    expect(typeof r.attrs.class).toBe('string');
  });

  it('不安全的 idPrefix 在发出动画类和关键帧名称之前标准化', () => {
    const unsafePrefix = 'bad prefix:foo.bar)';
    const out = buildSvgFragment(scene([rect({ animations: [FADE] })]), { idPrefix: unsafePrefix });
    const css = String(findTag(out, 'style')!.children![0]);
    const r = findTag(out, 'rect')!;
    const className = String(r.attrs.class);
    const keyframeName = css.match(/@keyframes ([^{]+)/)?.[1];

    expect(className).toMatch(/^[A-Za-z_][A-Za-z0-9_-]*$/);
    expect(keyframeName).toMatch(/^[A-Za-z_][A-Za-z0-9_-]*$/);
    expect(css).toContain(`.${className}{`);
    expect(css).not.toContain(unsafePrefix);
  });

  it('确定性：同 scene + idPrefix 两次 renderToSvgString 逐字一致', () => {
    const s = scene(
      [rect({ animations: [FADE, GROW_UP] })],
      [
        {
          property: 'viewBox',
          keyframes: [
            { at: 0, value: [0, 0, 100, 100] },
            { at: 1, value: [10, 10, 50, 50] },
          ],
          duration: 500,
        },
      ],
    );

    expect(renderToSvgString(s, { idPrefix: 't' })).toBe(renderToSvgString(s, { idPrefix: 't' }));
  });
});

describe('SVG 动画回归守卫（L-12 / B-04 / L-13 / L-15 / 退化镜头）', () => {
  it('L-12 / B-04：带箭头路径的 fill / stroke / strokeWidth / dashOffset 动画落到内层 <path> 并保留归属，且与箭头颜色和缩放同步', () => {
    const warnings: Array<string> = [];
    const arrowPath: PathPrimitive = {
      type: 'path',
      id: 'arrow-edge',
      commands: [
        { kind: 'move', to: [0, 0] },
        { kind: 'line', to: [40, 0] },
      ],
      fill: '#111',
      stroke: '#000',
      strokeWidth: 2,
      arrowEnd: {
        shape: 'stealth',
        baseSize: 10,
        refX: 8,
        markerWidth: 6,
        markerHeight: 6,
        marker: [
          {
            type: 'path',
            commands: [
              { kind: 'move', to: [0, 0] },
              { kind: 'line', to: [6, 3] },
            ],
            fill: { kind: 'contextStroke' },
          },
        ],
      },
      animations: [
        {
          property: 'fill',
          duration: 300,
          keyframes: [
            { at: 0, value: '#111111' },
            { at: 1, value: '#00ff00' },
          ],
        },
        {
          property: 'stroke',
          duration: 300,
          keyframes: [
            { at: 0, value: '#000000' },
            { at: 1, value: '#ff0000' },
          ],
        },
        {
          property: 'strokeWidth',
          duration: 300,
          keyframes: [
            { at: 0, value: 2 },
            { at: 1, value: 4 },
          ],
        },
        {
          property: 'pathDraw',
          duration: 300,
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 1 },
          ],
        },
        {
          property: 'dashOffset',
          duration: 300,
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 10 },
          ],
        },
      ],
    };

    const nodes = buildSvgFragment(scene([arrowPath]), {
      idPrefix: 'arrow-anim',
      onWarn: warning => warnings.push(warning.message),
    });
    const styleText = nodes.find(node => node.tag === 'style')?.children?.join('') ?? '';
    const group = nodes.find(node => node.tag === 'g');
    const innerPath = group?.children?.find(
      (child): child is SvgNode => typeof child !== 'string' && child.tag === 'path',
    );
    const arrowGroup = group?.children?.find(
      (child): child is SvgNode => typeof child !== 'string' && child.tag === 'g',
    );
    const arrowShape = arrowGroup?.children?.find(
      (child): child is SvgNode => typeof child !== 'string' && child.tag === 'path',
    );

    expect(group?.attrs['data-retikz-id']).toBe('arrow-edge');
    expect(group?.attrs.class).toBeUndefined();
    expect(innerPath?.attrs['data-retikz-animation-owner']).toBe('arrow-edge');
    expect(innerPath?.attrs.class).toBeDefined();
    expect(innerPath?.attrs.pathLength).toBe(1);
    expect(styleText).toContain('fill:#00ff00');
    expect(styleText).toContain('stroke:#ff0000');
    expect(arrowShape?.attrs['data-retikz-animation-owner']).toBe('arrow-edge');
    expect(arrowShape?.attrs.class).toBeDefined();
    expect(warnings.some(message => message.includes('dashOffset') || message.includes('pathDraw'))).toBe(true);

    // 截帧首帧 vs 末帧：路径和箭头颜色同步，且箭头缩放应跟随 strokeWidth(2 → 4) 成比例放大
    const snappedStart = buildSvgFragment(scene([arrowPath]), { idPrefix: 'arrow-snap', snapshotAt: 0 });
    const snappedStartArrow = snappedStart
      .find(node => node.tag === 'g')
      ?.children?.find((child): child is SvgNode => typeof child !== 'string' && child.tag === 'g');
    const snappedEnd = buildSvgFragment(scene([arrowPath]), { idPrefix: 'arrow-snap', snapshotAt: 300 });
    const snappedGroup = snappedEnd.find(node => node.tag === 'g');
    const snappedPath = snappedGroup?.children?.find(
      (child): child is SvgNode => typeof child !== 'string' && child.tag === 'path',
    );
    const snappedArrowGroup = snappedGroup?.children?.find(
      (child): child is SvgNode => typeof child !== 'string' && child.tag === 'g',
    );
    const snappedArrowShape = snappedArrowGroup?.children?.find(
      (child): child is SvgNode => typeof child !== 'string' && child.tag === 'path',
    );

    expect(snappedPath?.attrs.fill).toBe('#00ff00');
    expect(snappedPath?.attrs.stroke).toBe('#ff0000');
    expect(snappedPath?.attrs['stroke-width']).toBe(4);
    expect(snappedArrowShape?.attrs.fill).toBe('#ff0000');
    const startScale = /scale\(([0-9.]+)(?:\s+([0-9.]+))?\)/.exec(String(snappedStartArrow?.attrs.transform ?? ''));
    const endScale = /scale\(([0-9.]+)(?:\s+([0-9.]+))?\)/.exec(String(snappedArrowGroup?.attrs.transform ?? ''));
    expect(Number(startScale?.[1])).toBeGreaterThan(0);
    expect(Number(endScale?.[1])).toBeCloseTo(Number(startScale?.[1]) * 2, 3);
  });

  it('L-13：snapshotAt 烘焙静态色时清除原有 var() inline style，保留无关 mix-blend-mode', () => {
    const varRect: RectPrimitive = {
      type: 'rect',
      x: 0,
      y: 0,
      width: 20,
      height: 20,
      fill: 'var(--brand)',
      blendMode: 'multiply',
      animations: [
        {
          property: 'fill',
          duration: 200,
          keyframes: [
            { at: 0, value: '#000000' },
            { at: 1, value: '#ff0000' },
          ],
        },
      ],
    };
    const [out] = buildSvgFragment(scene([varRect]), { idPrefix: 'snap-var', snapshotAt: 200 });

    expect(out.attrs.fill).toBe('#ff0000');
    expect(out.style?.fill).toBeUndefined();
    expect(out.style?.['mix-blend-mode']).toBe('multiply');
  });

  it('L-15：非完整 [0.25, 0.75] 区间 transform 轨道在 SVG 展开时自动补齐 0% 与 100% 端点', () => {
    const partialTransform: CanonicalAnimationTrack = {
      property: 'translateX',
      duration: 400,
      keyframes: [
        { at: 0.25, value: 10 },
        { at: 0.75, value: 50 },
      ],
    };
    const nodes = buildSvgFragment(scene([rect({ animations: [partialTransform] })]), { idPrefix: 'partial-tf' });
    const css = String(nodes.find(node => node.tag === 'style')?.children?.[0] ?? '');

    expect(css).toContain('0%{transform:translate(10px, 0)');
    expect(css).toContain('25%{transform:translate(10px, 0)');
    expect(css).toContain('75%{transform:translate(50px, 0)');
    expect(css).toContain('100%{transform:translate(50px, 0)}');
  });

  it('退化零宽高 viewBox 镜头帧被安全跳过，不产生 Infinity transform', () => {
    const badCamera: CanonicalAnimationTrack = {
      property: 'viewBox',
      duration: 200,
      keyframes: [
        { at: 0, value: [0, 0, 0, 100] },
        { at: 1, value: [0, 0, 0, 100] },
      ],
    };
    const live = renderToSvgString(scene([rect()], [badCamera]), { idPrefix: 'bad-cam' });
    const snap = renderToSvgString(scene([rect()], [badCamera]), { idPrefix: 'bad-cam', snapshotAt: 100 });

    expect(live).not.toContain('Infinity');
    expect(snap).not.toContain('Infinity');
  });

  it('相同动画去重：完全一致的 load 轨道复用同一 @keyframes 与 class', () => {
    const out = buildSvgFragment(
      scene([
        rect({ x: 0, animations: [FADE] }),
        rect({ x: 20, animations: [FADE] }),
        rect({ x: 40, animations: [FADE] }),
      ]),
      { idPrefix: 'dedup' },
    );
    const css = String(findTag(out, 'style')?.children?.[0] ?? '');
    const rects = out.filter(node => node.tag === 'rect');

    expect(css.match(/@keyframes /g)).toHaveLength(1);
    expect(css.match(/\.retikz-dedup-c\d+\{/g)).toHaveLength(1);
    expect(rects).toHaveLength(3);
    expect(new Set(rects.map(node => node.attrs.class)).size).toBe(1);
  });

  it('错峰动画去重：同帧体不同 delay 复用同一 @keyframes 并生成各自 class', () => {
    const out = buildSvgFragment(
      scene([
        rect({ x: 0, animations: [{ ...FADE, delay: 0 }] }),
        rect({ x: 20, animations: [{ ...FADE, delay: 200 }] }),
      ]),
      { idPrefix: 'stagger' },
    );
    const css = String(findTag(out, 'style')?.children?.[0] ?? '');
    const rects = out.filter(node => node.tag === 'rect');

    expect(css.match(/@keyframes /g)).toHaveLength(1);
    expect(css.match(/\.retikz-stagger-c\d+\{/g)).toHaveLength(2);
    expect(rects[0].attrs.class).not.toBe(rects[1].attrs.class);
  });

  it('变换动画去重：不同坐标的 transform 复用 @keyframes 且保持各自 transform-origin，同支点时 class 一并复用', () => {
    const out = buildSvgFragment(
      scene([
        rect({ x: 0, y: 0, animations: [GROW_UP] }),
        rect({ x: 30, y: 0, animations: [GROW_UP] }),
        rect({ x: 0, y: 0, animations: [GROW_UP] }),
      ]),
      { idPrefix: 'tf-dedup' },
    );
    const css = String(findTag(out, 'style')?.children?.[0] ?? '');
    const wrappers = out.filter(node => node.tag === 'g');

    expect(css.match(/@keyframes /g)).toHaveLength(1);
    expect(css.match(/\.retikz-tf-dedup-c\d+\{/g)).toHaveLength(2);
    expect(wrappers[0].attrs.class).not.toBe(wrappers[1].attrs.class);
    expect(wrappers[0].attrs.class).toBe(wrappers[2].attrs.class);
  });
});
