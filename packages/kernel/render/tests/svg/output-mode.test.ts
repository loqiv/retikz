import type { CompiledArrowEnd, PathPrimitive, Scene, SceneResources, TextPrimitive } from '@retikz/core';
import { AnimationProperty } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { RenderWarning } from '../../src';
import type { SvgNode } from '../../src/svg';
import { buildSvgDocument, renderToSvgString, SvgOutputMode } from '../../src/svg';
import { buildPathD } from '../../src/svg/emit/primitives';

const sceneOf = (
  primitives: Scene['primitives'],
  overrides: Partial<Pick<Scene, 'resources' | 'animations' | 'layout'>> = {},
): Scene => ({
  animations: overrides.animations ?? [],
  primitives,
  layout: overrides.layout ?? { x: 0, y: 0, width: 100, height: 100 },
  resources: overrides.resources ?? { paints: [], clips: [] },
});

const textOf = (overrides: Partial<TextPrimitive> = {}): TextPrimitive => ({
  type: 'text',
  x: 10,
  y: 20,
  fontSize: 14,
  align: 'start',
  baseline: 'alphabetic',
  lineHeight: 16,
  lines: [{ text: 'Hello' }],
  measuredWidth: 40,
  measuredHeight: 16,
  ...overrides,
});

const longPathCommands = (count = 24): PathPrimitive['commands'] => [
  { kind: 'move', to: [0, 0] },
  ...Array.from({ length: count }, (_, i) => ({ kind: 'line' as const, to: [i + 1, (i % 3) + 1] as [number, number] })),
  { kind: 'close' },
];

const elementChildren = (node: SvgNode): Array<SvgNode> =>
  (node.children ?? []).filter((child): child is SvgNode => typeof child !== 'string');

const collectByTag = (node: SvgNode, tag: SvgNode['tag']): Array<SvgNode> => [
  ...(node.tag === tag ? [node] : []),
  ...elementChildren(node).flatMap(child => collectByTag(child, tag)),
];

describe('SvgOutputMode：模式默认值与 xmlns 归属', () => {
  it('缺省 mode 等价于 Hydratable，保留 data-retikz-id、空 <g> 且不写 xmlns；Static 写入唯一 xmlns', () => {
    const scene = sceneOf([
      {
        type: 'group',
        children: [{ type: 'rect', id: 'card', x: 0, y: 0, width: 20, height: 10, fill: '#fff', stroke: '#000' }],
      },
    ]);

    const defaultDoc = buildSvgDocument(scene, { idPrefix: 'm' });
    const hydratableDoc = buildSvgDocument(scene, { idPrefix: 'm', mode: SvgOutputMode.Hydratable });
    expect(defaultDoc).toEqual(hydratableDoc);
    expect(defaultDoc.attrs.xmlns).toBeUndefined();
    expect(collectByTag(defaultDoc, 'g')).toHaveLength(1);
    expect(collectByTag(defaultDoc, 'rect')[0].attrs['data-retikz-id']).toBe('card');

    const hydratableSvg = renderToSvgString(scene, { idPrefix: 'm' });
    expect(hydratableSvg).not.toContain('xmlns=');

    const staticDoc = buildSvgDocument(scene, { idPrefix: 'm', mode: SvgOutputMode.Static });
    expect(staticDoc.attrs.xmlns).toBeUndefined();
    expect(collectByTag(staticDoc, 'g')).toHaveLength(0);
    expect(collectByTag(staticDoc, 'rect')[0].attrs['data-retikz-id']).toBeUndefined();

    const staticSvg = renderToSvgString(scene, { idPrefix: 'm', mode: SvgOutputMode.Static });
    expect(staticSvg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect((staticSvg.match(/xmlns=/g) ?? []).length).toBe(1);
    expect(staticSvg).not.toContain('data-retikz-id=');
  });
});

describe('全模式共享精简与 hydratable 宿主/命中守恒', () => {
  it('非继承默认值在全模式省略（opacity=1、rx=0、等圆角省略 ry），实时 opacity 动画保留基准', () => {
    const scene = sceneOf([
      { type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#111', opacity: 1, cornerRadius: 0 },
      { type: 'rect', x: 20, y: 0, width: 10, height: 10, fill: '#222', opacity: 0.5, cornerRadius: 6 },
      {
        type: 'rect',
        x: 40,
        y: 0,
        width: 10,
        height: 10,
        fill: '#333',
        opacity: 1,
        animations: [
          {
            property: AnimationProperty.Opacity,
            duration: 200,
            keyframes: [
              { at: 0, value: 0.2 },
              { at: 1, value: 1 },
            ],
          },
        ],
      },
    ]);

    for (const mode of [SvgOutputMode.Hydratable, SvgOutputMode.Static]) {
      const [plain, rounded, animated] = collectByTag(buildSvgDocument(scene, { idPrefix: 'ni', mode }), 'rect');
      expect(plain.attrs.opacity).toBeUndefined();
      expect(plain.attrs.rx).toBeUndefined();
      expect(plain.attrs.ry).toBeUndefined();

      expect(rounded.attrs.opacity).toBe(0.5);
      expect(rounded.attrs.rx).toBe(6);
      expect(rounded.attrs.ry).toBeUndefined();

      expect(animated.attrs.opacity).toBe(1);
    }
  });

  it('无描边裁剪 stroke-*；hydratable 保留显式 stroke="none"、透明描边、继承默认值与有描边动画时的附属属性', () => {
    const scene = sceneOf([
      {
        type: 'rect',
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        fill: '#fff',
        stroke: 'none',
        strokeWidth: 2,
        strokeOpacity: 0.5,
        dashPattern: [4, 2],
        dashOffset: 1,
        lineCap: 'round',
        lineJoin: 'round',
      },
      {
        type: 'path',
        commands: [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [20, 0] },
        ],
        stroke: 'transparent',
        strokeWidth: 20,
        lineCap: 'butt',
      },
      {
        type: 'path',
        commands: [
          { kind: 'move', to: [0, 10] },
          { kind: 'line', to: [20, 10] },
        ],
        stroke: 'none',
        strokeWidth: 3,
        lineCap: 'round',
        animations: [
          {
            property: AnimationProperty.Stroke,
            duration: 100,
            keyframes: [
              { at: 0, value: '#000' },
              { at: 1, value: '#f00' },
            ],
          },
        ],
      },
      {
        type: 'rect',
        x: 0,
        y: 20,
        width: 10,
        height: 10,
        fill: '#000',
        fillOpacity: 1,
        stroke: '#111',
        strokeWidth: 1,
        strokeOpacity: 1,
        lineCap: 'butt',
        lineJoin: 'miter',
      },
      // hydratable 下未设 stroke 时保留全部显式 stroke-*（防止宿主 <svg stroke="red"> 继承时宽度/透明度/虚线失真）
      {
        type: 'rect',
        x: 20,
        y: 20,
        width: 10,
        height: 10,
        fill: '#000',
        strokeWidth: 8,
        strokeOpacity: 0.5,
        dashPattern: [4, 2],
        lineCap: 'round',
      },
    ]);

    const doc = buildSvgDocument(scene, { idPrefix: 'hyd', mode: SvgOutputMode.Hydratable });
    const nodes = elementChildren(doc).filter(node => node.tag !== 'style');
    const [noneRect, hitPath, animPath, defaultRect, unsetStrokeRect] = nodes;

    // 显式 stroke="none" 在 hydratable 保留以隔离宿主描边，但附属 stroke-* 全删
    expect(noneRect.attrs.stroke).toBe('none');
    expect(noneRect.attrs['stroke-width']).toBeUndefined();
    expect(noneRect.attrs['stroke-opacity']).toBeUndefined();
    expect(noneRect.attrs['stroke-dasharray']).toBeUndefined();
    expect(noneRect.attrs['stroke-dashoffset']).toBeUndefined();
    expect(noneRect.attrs['stroke-linecap']).toBeUndefined();
    expect(noneRect.attrs['stroke-linejoin']).toBeUndefined();

    // 透明描边在 hydratable 完整保留以维持 visiblePainted 指针命中
    expect(hitPath.attrs.stroke).toBe('transparent');
    expect(hitPath.attrs['stroke-width']).toBe(20);
    expect(hitPath.attrs['stroke-linecap']).toBe('butt');

    // 有描边类动画时保留 stroke-* 附属属性
    expect(animPath.attrs['stroke-width']).toBe(3);
    expect(animPath.attrs['stroke-linecap']).toBe('round');

    // hydratable 保留继承默认值以隔离宿主 CSS
    expect(defaultRect.attrs['fill-opacity']).toBe(1);
    expect(defaultRect.attrs['stroke-width']).toBe(1);
    expect(defaultRect.attrs['stroke-opacity']).toBe(1);
    expect(defaultRect.attrs['stroke-linecap']).toBe('butt');
    expect(defaultRect.attrs['stroke-linejoin']).toBe('miter');

    // hydratable 下未设 stroke 保留全部显式描边附属属性；static 模式下无外部宿主描边则整组裁剪
    expect(unsetStrokeRect.attrs.stroke).toBeUndefined();
    expect(unsetStrokeRect.attrs['stroke-width']).toBe(8);
    expect(unsetStrokeRect.attrs['stroke-opacity']).toBe(0.5);
    expect(unsetStrokeRect.attrs['stroke-dasharray']).toBe('4 2');
    expect(unsetStrokeRect.attrs['stroke-linecap']).toBe('round');

    const staticDoc = buildSvgDocument(scene, { idPrefix: 'hyd-st', mode: SvgOutputMode.Static });
    const staticUnsetRect = collectByTag(staticDoc, 'rect')[2];
    expect(staticUnsetRect.attrs.stroke).toBeUndefined();
    expect(staticUnsetRect.attrs['stroke-width']).toBeUndefined();
    expect(staticUnsetRect.attrs['stroke-opacity']).toBeUndefined();
    expect(staticUnsetRect.attrs['stroke-dasharray']).toBeUndefined();
    expect(staticUnsetRect.attrs['stroke-linecap']).toBeUndefined();
  });

  it('单行文本安全拍平合并行级样式，但遇块级 fill 动画/截帧、CSS 变量回退冲突、相对字重或 CSS 全局关键字时保留 <tspan>', () => {
    const warnings: Array<RenderWarning> = [];
    const scene = sceneOf([
      // 无块级冲突时，行级 var(--accent) 与样式安全拍平到 <text>
      textOf({
        lines: [
          { text: 'Merged', fill: 'var(--accent)', opacity: 0.6, fontSize: 18, fontWeight: 700, fontStyle: 'italic' },
        ],
      }),
      // 块级显式 fill 与行级 var(--accent) 不同：保留 <tspan> 以守恒变量未定义时的块级颜色回退
      textOf({
        fill: '#111',
        lines: [{ text: 'VarFallback', fill: 'var(--accent)' }],
      }),
      textOf({
        fill: '#111',
        lines: [{ text: 'AnimatedOverride', fill: '#111' }],
        animations: [
          {
            property: AnimationProperty.Fill,
            duration: 200,
            keyframes: [
              { at: 0, value: '#111' },
              { at: 1, value: '#00f' },
            ],
          },
        ],
      }),
      // 父子同为相对字重 bolder 时，行级 bolder 叠算不可省略且不可拍平
      textOf({
        fontWeight: 'bolder',
        lines: [{ text: 'RelativeBolder', fontWeight: 'bolder' }],
      }),
      // 行级 CSS 全局关键字（fontFamily / fill）依赖块级上下文，保留 <tspan>
      textOf({
        fontFamily: 'Inter',
        lines: [{ text: 'InheritFont', fontFamily: 'inherit' }],
      }),
      textOf({
        fill: '#f00',
        lines: [{ text: 'InheritFill', fill: 'inherit' }],
      }),
      textOf({
        fill: '#f00',
        lines: [{ text: 'UnsetFill', fill: 'unset' }],
      }),
      // 行级动态字体 var(--missing) / VAR(--missing) 覆盖显式块级字体时保留 <tspan> 以守恒变量缺失回退
      textOf({
        fontFamily: 'Inter',
        lines: [{ text: 'VarFontFallback', fontFamily: 'var(--missing)' }],
      }),
      textOf({
        fontFamily: 'Inter',
        lines: [{ text: 'UpperVarFontFallback', fontFamily: 'VAR(--missing)' }],
      }),
      // 父子同值动态字重 var(--w, bolder) 可能退化为相对字重叠算，禁止拍平
      textOf({
        fontWeight: 'var(--w, bolder)',
        lines: [{ text: 'VarRelativeWeight', fontWeight: 'var(--w, bolder)' }],
      }),
      textOf({
        fill: '#111',
        lines: [{ text: 'UnsupportedFillOpacity', opacity: 0.5 }],
        animations: [
          {
            property: AnimationProperty.FillOpacity,
            duration: 200,
            keyframes: [
              { at: 0, value: 0.2 },
              { at: 1, value: 1 },
            ],
          },
        ],
      }),
    ]);

    for (const mode of [SvgOutputMode.Hydratable, SvgOutputMode.Static]) {
      const modeWarnings: Array<RenderWarning> = [];
      const liveDoc = buildSvgDocument(scene, {
        idPrefix: `txt-${mode}`,
        mode,
        onWarn: warning => {
          modeWarnings.push(warning);
          warnings.push(warning);
        },
      });
      const texts = collectByTag(liveDoc, 'text');
      expect(texts[0].children).toEqual(['Merged']);
      expect(texts[0].style).toEqual({ fill: 'var(--accent)' });
      expect(texts[0].attrs.fill).toBeUndefined();
      expect(texts[0].attrs['fill-opacity']).toBe(0.6);
      expect(texts[0].attrs['font-size']).toBe(18);
      expect(texts[0].attrs['font-weight']).toBe(700);
      expect(texts[0].attrs['font-style']).toBe('italic');

      // var(--accent) + 显式块级 #111 必须保留 <tspan>
      expect(texts[1].attrs.fill).toBe('#111');
      expect(elementChildren(texts[1])[0]?.tag).toBe('tspan');
      expect(elementChildren(texts[1])[0]?.style).toEqual({ fill: 'var(--accent)' });

      // 块级 fill 动画 + 显式 line.fill 必须保留 <tspan>
      expect(elementChildren(texts[2])[0]?.tag).toBe('tspan');
      expect(elementChildren(texts[2])[0]?.attrs.fill).toBe('#111');

      // 父子同为 bolder 必须保留 <tspan font-weight="bolder">
      expect(texts[3].attrs['font-weight']).toBe('bolder');
      expect(elementChildren(texts[3])[0]?.tag).toBe('tspan');
      expect(elementChildren(texts[3])[0]?.attrs['font-weight']).toBe('bolder');

      // 行级 inherit 字体、inherit/unset 填充、var/VAR 字体回退冲突与同值动态字重均须保留 <tspan>
      expect(texts[4].attrs['font-family']).toBe('Inter');
      expect(elementChildren(texts[4])[0]?.tag).toBe('tspan');
      expect(elementChildren(texts[4])[0]?.attrs['font-family']).toBe('inherit');

      expect(texts[5].attrs.fill).toBe('#f00');
      expect(elementChildren(texts[5])[0]?.tag).toBe('tspan');
      expect(elementChildren(texts[5])[0]?.attrs.fill).toBe('inherit');

      expect(texts[6].attrs.fill).toBe('#f00');
      expect(elementChildren(texts[6])[0]?.tag).toBe('tspan');
      expect(elementChildren(texts[6])[0]?.attrs.fill).toBe('unset');

      expect(texts[7].attrs['font-family']).toBe('Inter');
      expect(elementChildren(texts[7])[0]?.tag).toBe('tspan');
      expect(elementChildren(texts[7])[0]?.attrs['font-family']).toBe('var(--missing)');

      expect(texts[8].attrs['font-family']).toBe('Inter');
      expect(elementChildren(texts[8])[0]?.tag).toBe('tspan');
      expect(elementChildren(texts[8])[0]?.attrs['font-family']).toBe('VAR(--missing)');

      expect(texts[9].attrs['font-weight']).toBe('var(--w, bolder)');
      expect(elementChildren(texts[9])[0]?.tag).toBe('tspan');
      expect(elementChildren(texts[9])[0]?.attrs['font-weight']).toBe('var(--w, bolder)');

      // 文本 fillOpacity 轨道仍按原降级告警跳过，单行本身无有效动态冲突仍可安全拍平
      expect(modeWarnings.some(w => w.feature === 'animation' && w.message.includes('fillOpacity'))).toBe(true);
      expect(texts[10].children).toEqual(['UnsupportedFillOpacity']);
    }

    // 静态截帧下块级 fill 轨道与行级显式 fill 同样保留 <tspan>
    const snapDoc = buildSvgDocument(scene, { idPrefix: 'txt-snap', snapshotAt: 100 });
    const snapTexts = collectByTag(snapDoc, 'text');
    expect(elementChildren(snapTexts[2])[0]?.tag).toBe('tspan');
    expect(elementChildren(snapTexts[2])[0]?.attrs.fill).toBe('#111');
  });

  it('多行 <tspan> 严格按父级有效继承值省略，保护父级非默认下显式恢复 400/normal、相对字重叠算与块级 fill 动画', () => {
    const scene = sceneOf([
      textOf({
        fill: '#222',
        fontFamily: 'Inter',
        fontSize: 14,
        fontWeight: 700,
        fontStyle: 'italic',
        baseline: 'middle',
        lines: [
          { text: 'Same', fill: '#222', fontFamily: 'Inter', fontSize: 14, fontWeight: 700, fontStyle: 'italic' },
          { text: 'Reset', fill: '#222', fontWeight: 400, fontStyle: 'normal' },
        ],
      }),
      textOf({
        fontWeight: 'lighter',
        lines: [
          { text: 'Lighter1', fontWeight: 'lighter' },
          { text: 'Lighter2', fontWeight: 'bolder' },
        ],
      }),
      textOf({
        fontWeight: 'var(--w, bolder)',
        lines: [
          { text: 'DynW1', fontWeight: 'var(--w, bolder)' },
          { text: 'DynW2', fontWeight: 'VAR(--w, lighter)' },
        ],
      }),
      textOf({
        fill: '#222',
        baseline: 'top',
        lines: [
          { text: 'L1', fill: '#222' },
          { text: 'L2', fill: '#222' },
        ],
        animations: [
          {
            property: AnimationProperty.Fill,
            duration: 100,
            keyframes: [
              { at: 0, value: '#222' },
              { at: 1, value: '#f00' },
            ],
          },
        ],
      }),
    ]);

    for (const mode of [SvgOutputMode.Hydratable, SvgOutputMode.Static]) {
      const [styledText, relativeText, dynWeightText, animatedText] = collectByTag(
        buildSvgDocument(scene, { idPrefix: 'ml', mode }),
        'text',
      );
      const [sameSpan, resetSpan] = elementChildren(styledText);

      // 与父级同值的属性省略；多行 baseline='middle' 保留非零首行 dy
      expect(sameSpan.attrs.dy).toBe(-8);
      expect(sameSpan.attrs.fill).toBeUndefined();
      expect(sameSpan.attrs['font-family']).toBeUndefined();
      expect(sameSpan.attrs['font-size']).toBeUndefined();
      expect(sameSpan.attrs['font-weight']).toBeUndefined();
      expect(sameSpan.attrs['font-style']).toBeUndefined();

      // 父级 700/italic 下子行显式恢复 400/normal 在两种模式下都必须保留
      expect(resetSpan.attrs['font-weight']).toBe(400);
      expect(resetSpan.attrs['font-style']).toBe('normal');

      // 父子同为 lighter/bolder 或同值动态 var(...) 字重时均必须保留
      const [relSpan0, relSpan1] = elementChildren(relativeText);
      expect(relSpan0.attrs['font-weight']).toBe('lighter');
      expect(relSpan1.attrs['font-weight']).toBe('bolder');

      const [dynSpan0, dynSpan1] = elementChildren(dynWeightText);
      expect(dynSpan0.attrs['font-weight']).toBe('var(--w, bolder)');
      expect(dynSpan1.attrs['font-weight']).toBe('VAR(--w, lighter)');

      // 块级 fill 动画（含静态截帧）时即使同值也必须保留显式 line.fill；首行 dy=0 省略
      const [animSpan0, animSpan1] = elementChildren(animatedText);
      expect(animSpan0.attrs.dy).toBeUndefined();
      expect(animSpan0.attrs.fill).toBe('#222');
      expect(animSpan1.attrs.fill).toBe('#222');

      const snapMultiDoc = buildSvgDocument(scene, { idPrefix: `ml-snap-${mode}`, mode, snapshotAt: 100 });
      const snapAnimText = collectByTag(snapMultiDoc, 'text')[3];
      expect(snapAnimText.attrs.fill).toBe('#f00');
      expect(elementChildren(snapAnimText)[0].attrs.fill).toBe('#222');
      expect(elementChildren(snapAnimText)[1].attrs.fill).toBe('#222');
    }
  });
});

describe('Static 模式独占优化', () => {
  it('继承默认值在有效继承值不变时省略（含 clip-rule="nonzero"），实时动画目标基准与 evenodd 保留', () => {
    const resources: SceneResources = {
      paints: [],
      clips: [
        {
          kind: 'clip',
          id: 'c-nonzero',
          path: {
            fillRule: 'nonzero',
            commands: [
              { kind: 'move', to: [0, 0] },
              { kind: 'line', to: [10, 0] },
              { kind: 'line', to: [10, 10] },
              { kind: 'close' },
            ],
          },
        },
        {
          kind: 'clip',
          id: 'c-evenodd',
          path: {
            fillRule: 'evenodd',
            commands: [
              { kind: 'move', to: [0, 0] },
              { kind: 'line', to: [10, 0] },
              { kind: 'line', to: [10, 10] },
              { kind: 'close' },
            ],
          },
        },
      ],
    };
    const scene = sceneOf(
      [
        {
          type: 'group',
          clipRef: 'c-nonzero',
          children: [
            {
              type: 'path',
              commands: [
                { kind: 'move', to: [0, 0] },
                { kind: 'line', to: [10, 0] },
              ],
              fill: '#111',
              fillOpacity: 1,
              fillRule: 'nonzero',
              stroke: '#222',
              strokeWidth: 1,
              strokeOpacity: 1,
              lineCap: 'butt',
              lineJoin: 'miter',
            },
          ],
        },
        {
          type: 'group',
          clipRef: 'c-evenodd',
          children: [
            {
              type: 'rect',
              x: 0,
              y: 0,
              width: 10,
              height: 10,
              fill: '#111',
              fillOpacity: 1,
              stroke: '#222',
              strokeWidth: 1,
              strokeOpacity: 1,
              animations: [
                {
                  property: AnimationProperty.StrokeWidth,
                  duration: 100,
                  keyframes: [
                    { at: 0, value: 1 },
                    { at: 1, value: 4 },
                  ],
                },
                {
                  property: AnimationProperty.FillOpacity,
                  duration: 100,
                  keyframes: [
                    { at: 0, value: 1 },
                    { at: 1, value: 0.2 },
                  ],
                },
              ],
            },
          ],
        },
        textOf({ fontWeight: 400, fontStyle: 'normal', align: 'start', baseline: 'alphabetic' }),
      ],
      { resources },
    );

    const doc = buildSvgDocument(scene, { idPrefix: 'sd', mode: SvgOutputMode.Static });
    const clipPaths = collectByTag(doc, 'clipPath');
    expect(elementChildren(clipPaths[0])[0].attrs['clip-rule']).toBeUndefined();
    expect(elementChildren(clipPaths[1])[0].attrs['clip-rule']).toBe('evenodd');

    const path = elementChildren(collectByTag(doc, 'g')[0])[0];
    expect(path.attrs['fill-opacity']).toBeUndefined();
    expect(path.attrs['fill-rule']).toBeUndefined();
    expect(path.attrs['stroke-width']).toBeUndefined();
    expect(path.attrs['stroke-opacity']).toBeUndefined();
    expect(path.attrs['stroke-linecap']).toBeUndefined();
    expect(path.attrs['stroke-linejoin']).toBeUndefined();

    const animatedRect = collectByTag(doc, 'rect')[0];
    expect(animatedRect.attrs['stroke-width']).toBe(1);
    expect(animatedRect.attrs['fill-opacity']).toBe(1);
    expect(animatedRect.attrs['stroke-opacity']).toBeUndefined();

    const text = collectByTag(doc, 'text')[0];
    expect(text.attrs['font-weight']).toBeUndefined();
    expect(text.attrs['font-style']).toBeUndefined();
    expect(text.attrs['text-anchor']).toBeUndefined();
    expect(text.attrs['dominant-baseline']).toBeUndefined();
  });

  it('无视觉描边按优先级裁剪并跳过无用描边资源登记，保留可见 url/var 与动态描边', () => {
    const resources: SceneResources = {
      paints: [
        {
          kind: 'paint',
          id: 'dead-grad',
          spec: {
            kind: 'linearGradient',
            stops: [
              { offset: 0, color: '#000' },
              { offset: 1, color: '#fff' },
            ],
          },
        },
        {
          kind: 'paint',
          id: 'live-grad',
          spec: {
            kind: 'linearGradient',
            stops: [
              { offset: 0, color: '#f00' },
              { offset: 1, color: '#00f' },
            ],
          },
        },
      ],
      clips: [],
    };
    const scene = sceneOf(
      [
        // 显式 stroke="none" 与透明字面量色（8 位十六进制与零 alpha 函数色）-> 整组裁剪
        { type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#fff', stroke: 'none', strokeWidth: 2 },
        { type: 'rect', x: 5, y: 0, width: 10, height: 10, fill: '#fff', stroke: '#00000000', strokeWidth: 2 },
        { type: 'rect', x: 10, y: 0, width: 10, height: 10, fill: '#fff', stroke: 'rgba(0, 0, 0, 0)', strokeWidth: 2 },
        // strokeWidth <= 0 优先于 resourceRef -> 整组裁剪且不登记 dead-grad
        {
          type: 'rect',
          x: 20,
          y: 0,
          width: 10,
          height: 10,
          fill: '#fff',
          stroke: { kind: 'resourceRef', id: 'dead-grad' },
          strokeWidth: 0,
        },
        // strokeOpacity === 0 优先于 var() -> 整组裁剪
        {
          type: 'rect',
          x: 40,
          y: 0,
          width: 10,
          height: 10,
          fill: '#fff',
          stroke: 'var(--line)',
          strokeOpacity: 0,
          strokeWidth: 2,
        },
        // 可见 resourceRef 保留并登记
        {
          type: 'rect',
          x: 60,
          y: 0,
          width: 10,
          height: 10,
          fill: '#fff',
          stroke: { kind: 'resourceRef', id: 'live-grad' },
          strokeWidth: 2,
        },
        // 可见 var() 保留
        { type: 'rect', x: 80, y: 0, width: 10, height: 10, fill: '#fff', stroke: 'var(--line)', strokeWidth: 2 },
        // 可见未解析 contextStroke 保留
        {
          type: 'rect',
          x: 90,
          y: 0,
          width: 10,
          height: 10,
          fill: '#fff',
          stroke: { kind: 'contextStroke' },
          strokeWidth: 2,
        },
        // 透明描边但带 stroke 动画/截帧 -> 保留
        {
          type: 'rect',
          x: 0,
          y: 20,
          width: 10,
          height: 10,
          fill: '#fff',
          stroke: 'transparent',
          strokeWidth: 2,
          animations: [
            {
              property: AnimationProperty.Stroke,
              duration: 100,
              keyframes: [
                { at: 0, value: 'transparent' },
                { at: 1, value: '#000' },
              ],
            },
          ],
        },
      ],
      { resources },
    );

    const doc = buildSvgDocument(scene, { idPrefix: 'ns', mode: SvgOutputMode.Static });
    const rects = collectByTag(doc, 'rect');
    for (const stripped of [rects[0], rects[1], rects[2], rects[3], rects[4]]) {
      expect(stripped.attrs.stroke).toBeUndefined();
      expect(stripped.attrs['stroke-width']).toBeUndefined();
      expect(stripped.attrs['stroke-opacity']).toBeUndefined();
      expect(stripped.style?.stroke).toBeUndefined();
    }
    expect(rects[5].attrs.stroke).toBe('url(#retikz-paint-ns-live-grad)');
    expect(rects[6].style?.stroke).toBe('var(--line)');
    expect(rects[7].attrs.stroke).toBe('context-stroke');
    expect(rects[7].attrs['stroke-width']).toBe(2);
    expect(rects[8].attrs.stroke).toBe('transparent');
    expect(rects[8].attrs['stroke-width']).toBe(2);

    // 描边截帧同样保留 stroke-width 并烘焙颜色
    const snapDoc = buildSvgDocument(scene, { idPrefix: 'ns-snap', mode: SvgOutputMode.Static, snapshotAt: 100 });
    const snapAnimated = collectByTag(snapDoc, 'rect')[8];
    expect(snapAnimated.attrs.stroke).toBe('#000');
    expect(snapAnimated.attrs['stroke-width']).toBe(2);

    const gradients = collectByTag(doc, 'linearGradient');
    expect(gradients.map(g => g.attrs.id)).toEqual(['retikz-paint-ns-live-grad']);
  });

  it('4 种动画/截帧组合与仅图案内部自动播放动画规则顺序闭合', () => {
    const interactiveScene = sceneOf(
      [
        {
          type: 'path',
          id: 'p1',
          commands: [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [50, 0] },
          ],
          stroke: '#000',
          animations: [
            {
              property: AnimationProperty.PathDraw,
              duration: 300,
              trigger: { onEvent: 'click' },
              keyframes: [
                { at: 0, value: 0 },
                { at: 1, value: 1 },
              ],
            },
            {
              property: AnimationProperty.TranslateX,
              duration: 300,
              trigger: 'manual',
              keyframes: [
                { at: 0, value: 0 },
                { at: 1, value: 20 },
              ],
            },
            {
              property: AnimationProperty.Opacity,
              duration: 300,
              keyframes: [
                { at: 0, value: 0.2 },
                { at: 1, value: 1 },
              ],
            },
          ],
        },
      ],
      {
        animations: [
          {
            property: AnimationProperty.ViewBox,
            duration: 300,
            trigger: 'visible',
            keyframes: [
              { at: 0, value: [0, 0, 100, 100] },
              { at: 1, value: [0, 0, 50, 50] },
            ],
          },
        ],
      },
    );

    // 1. 实时 static：自动播放保留，交互/手动（含 pathDraw/transform/viewBox）先于 setupAttrs 跳过并发结构化 onWarn
    const liveWarnings: Array<RenderWarning> = [];
    const liveSvg = renderToSvgString(interactiveScene, {
      idPrefix: 'st-live',
      mode: SvgOutputMode.Static,
      onWarn: w => liveWarnings.push(w),
    });
    expect(liveSvg).toContain('@keyframes');
    expect(liveSvg).not.toContain('data-retikz-id');
    expect(liveSvg).not.toContain('data-retikz-anim');
    expect(liveSvg).not.toContain('data-retikz-animation-owner');
    expect(liveSvg).not.toContain('pathLength=');
    expect(liveSvg).not.toContain('stroke-dasharray=');
    expect(liveWarnings).toHaveLength(3);
    expect(liveWarnings.every(w => w.backend === 'svg' && w.feature === 'animation')).toBe(true);

    // 2. animate: false：静态原貌，无 <style>，无交互告警
    const disabledWarnings: Array<RenderWarning> = [];
    const disabledSvg = renderToSvgString(interactiveScene, {
      idPrefix: 'st-off',
      mode: SvgOutputMode.Static,
      animate: false,
      onWarn: w => disabledWarnings.push(w),
    });
    expect(disabledSvg).not.toContain('<style');
    expect(disabledWarnings).toHaveLength(0);

    // 3 & 4. snapshotAt（无论 animate 真假）：烘焙自动播放，跳过交互且不产生 <style> 与交互告警
    for (const animate of [true, false]) {
      const snapWarnings: Array<RenderWarning> = [];
      const snapSvg = renderToSvgString(interactiveScene, {
        idPrefix: 'st-snap',
        mode: SvgOutputMode.Static,
        animate,
        snapshotAt: 0,
        onWarn: w => snapWarnings.push(w),
      });
      expect(snapSvg).not.toContain('<style');
      expect(snapSvg).not.toContain('data-retikz-anim');
      expect(snapSvg).toContain('opacity="0.2"');
      expect(snapWarnings).toHaveLength(0);
    }

    // 仅图案内部存在自动播放动画：先展开 defs 再读 styleNode，确保 CSS 规则闭合输出
    const patternOnlyAnimScene = sceneOf(
      [{ type: 'rect', x: 0, y: 0, width: 20, height: 20, fill: { kind: 'resourceRef', id: 'anim-pat' } }],
      {
        resources: {
          paints: [
            {
              kind: 'paint',
              id: 'anim-pat',
              spec: { kind: 'pattern', shape: 'dots' },
              tile: {
                size: 10,
                motif: [
                  {
                    type: 'rect',
                    x: 0,
                    y: 0,
                    width: 4,
                    height: 4,
                    fill: '#f00',
                    animations: [
                      {
                        property: AnimationProperty.Opacity,
                        duration: 500,
                        keyframes: [
                          { at: 0, value: 0 },
                          { at: 1, value: 1 },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          ],
          clips: [],
        },
      },
    );
    const patDoc = buildSvgDocument(patternOnlyAnimScene, { idPrefix: 'pat-anim', mode: SvgOutputMode.Static });
    const styleNode = elementChildren(patDoc)[0];
    const defsNode = elementChildren(patDoc)[1];
    expect(styleNode.tag).toBe('style');
    expect(defsNode.tag).toBe('defs');
    const patRect = collectByTag(defsNode, 'rect')[0];
    expect(patRect.attrs.class).toBeDefined();
    expect(styleNode.children?.join('')).toContain(`.${patRect.attrs.class}{`);

    // 5. 被跳过的手动 pathDraw 不得误阻断同路径上的自动播放 dashOffset（实时与截帧均生效）
    const mixedDashScene = sceneOf([
      {
        type: 'path',
        commands: [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [60, 0] },
        ],
        stroke: '#000',
        dashPattern: [6, 3],
        animations: [
          {
            property: AnimationProperty.PathDraw,
            trigger: 'manual',
            duration: 1000,
            keyframes: [
              { at: 0, value: 0 },
              { at: 1, value: 1 },
            ],
          },
          {
            property: AnimationProperty.DashOffset,
            duration: 1000,
            keyframes: [
              { at: 0, value: 0 },
              { at: 1, value: 12 },
            ],
          },
        ],
      },
    ]);
    const mixedDashWarnings: Array<RenderWarning> = [];
    const mixedLiveSvg = renderToSvgString(mixedDashScene, {
      idPrefix: 'md-live',
      mode: SvgOutputMode.Static,
      onWarn: w => mixedDashWarnings.push(w),
    });
    expect(mixedLiveSvg).toContain('stroke-dashoffset:12');
    expect(mixedDashWarnings).toHaveLength(1);
    expect(mixedDashWarnings[0].message).toContain('"pathDraw"');

    const mixedSnapWarnings: Array<RenderWarning> = [];
    const mixedSnapDoc = buildSvgDocument(mixedDashScene, {
      idPrefix: 'md-snap',
      mode: SvgOutputMode.Static,
      snapshotAt: 500,
      onWarn: w => mixedSnapWarnings.push(w),
    });
    expect(collectByTag(mixedSnapDoc, 'path')[0].attrs['stroke-dashoffset']).toBe(6);
    expect(mixedSnapWarnings).toHaveLength(0);

    // 6. 带箭头的手动 stroke 轨道在 static 下仅对原始路径告警一次，不向箭头派生重复 fill 告警
    const manualArrowScene = sceneOf([
      {
        type: 'path',
        commands: [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [50, 0] },
        ],
        stroke: '#000',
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
                { kind: 'line', to: [0, 6] },
                { kind: 'close' },
              ],
              fill: { kind: 'contextStroke' },
            },
          ],
        },
        animations: [
          {
            property: AnimationProperty.Stroke,
            trigger: 'manual',
            duration: 200,
            keyframes: [
              { at: 0, value: '#000' },
              { at: 1, value: '#f00' },
            ],
          },
        ],
      },
    ]);
    const arrowWarnings: Array<RenderWarning> = [];
    renderToSvgString(manualArrowScene, {
      idPrefix: 'arr-warn',
      mode: SvgOutputMode.Static,
      onWarn: w => arrowWarnings.push(w),
    });
    expect(arrowWarnings).toHaveLength(1);
    expect(arrowWarnings[0].message).toContain('"stroke"');
  });

  it('分组不动点优化：拍平空 <g>、合并暴露的单子纯变换链（含图案 motif 与角度舍入），保护多子/opacity/pointer-events/clip-path/style <g>', () => {
    const scene = sceneOf(
      [
        // 多层空组 + 暴露后的单子纯变换链 -> 合并为单个 <g transform="translate(10 0) rotate(30)">
        {
          type: 'group',
          children: [
            {
              type: 'group',
              transforms: [{ kind: 'translate', x: 10, y: 0 }],
              children: [
                {
                  type: 'group',
                  children: [
                    {
                      type: 'group',
                      transforms: [{ kind: 'rotate', degrees: 30 }],
                      children: [{ type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: '#000' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
        // 零子空组 -> 直接移除
        { type: 'group', children: [] },
        // 带 clip-path 的变换组 + 内层变换组 -> 不可合并
        {
          type: 'group',
          transforms: [{ kind: 'translate', x: 5, y: 0 }],
          clipRef: 'clip-a',
          children: [
            {
              type: 'group',
              transforms: [{ kind: 'scale', x: 2 }],
              children: [{ type: 'rect', x: 0, y: 0, width: 4, height: 4, fill: '#f00' }],
            },
          ],
        },
        // 多子纯变换组、opacity 组、pointer-events 组 -> 不可与内层变换组合并或拍平
        {
          type: 'group',
          transforms: [{ kind: 'translate', x: 2, y: 0 }],
          children: [
            {
              type: 'group',
              transforms: [{ kind: 'scale', x: 2 }],
              children: [{ type: 'rect', x: 0, y: 0, width: 2, height: 2, fill: '#111' }],
            },
            { type: 'rect', x: 4, y: 0, width: 2, height: 2, fill: '#222' },
          ],
        },
        // 带 pointer-events 与截帧 opacity 的组 -> 不可拍平或合并
        {
          type: 'group',
          pointerEvents: 'none',
          animations: [
            {
              property: AnimationProperty.Opacity,
              duration: 100,
              keyframes: [
                { at: 0, value: 0 },
                { at: 1, value: 1 },
              ],
            },
          ],
          children: [{ type: 'rect', x: 0, y: 0, width: 3, height: 3, fill: '#333' }],
        },
        // 引用图案（测试图案 motif 内分组优化 + patternTransform 旋转角度舍入）
        { type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: { kind: 'resourceRef', id: 'pat-opt' } },
        { type: 'rect', x: 10, y: 0, width: 10, height: 10, fill: { kind: 'resourceRef', id: 'pat-zero-rot' } },
        // snapshotAt 产生空 attrs + 非空 style 的变换组 -> 必须保留
        {
          type: 'rect',
          x: 0,
          y: 0,
          width: 8,
          height: 8,
          fill: '#0f0',
          animations: [
            {
              property: AnimationProperty.TranslateX,
              duration: 100,
              keyframes: [
                { at: 0, value: 0 },
                { at: 1, value: 20 },
              ],
            },
          ],
        },
      ],
      {
        resources: {
          paints: [
            {
              kind: 'paint',
              id: 'pat-opt',
              spec: { kind: 'pattern', shape: 'dots' },
              tile: {
                size: 10,
                rotation: 30.126,
                motif: [
                  {
                    type: 'group',
                    children: [
                      {
                        type: 'group',
                        transforms: [{ kind: 'translate', x: 1, y: 0 }],
                        children: [
                          {
                            type: 'group',
                            transforms: [{ kind: 'rotate', degrees: 45 }],
                            children: [{ type: 'rect', x: 0, y: 0, width: 2, height: 2, fill: '#000' }],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
            {
              kind: 'paint',
              id: 'pat-zero-rot',
              spec: { kind: 'pattern', shape: 'dots' },
              tile: {
                size: 10,
                rotation: 0.001,
                motif: [{ type: 'rect', x: 0, y: 0, width: 2, height: 2, fill: '#000' }],
              },
            },
          ],
          clips: [
            {
              kind: 'clip',
              id: 'clip-a',
              path: {
                fillRule: 'nonzero',
                commands: [
                  { kind: 'move', to: [0, 0] },
                  { kind: 'line', to: [10, 0] },
                  { kind: 'line', to: [10, 10] },
                  { kind: 'close' },
                ],
              },
            },
          ],
        },
      },
    );

    const doc = buildSvgDocument(scene, { idPrefix: 'grp', mode: SvgOutputMode.Static, snapshotAt: 50 });
    const body = elementChildren(doc).filter(n => n.tag !== 'defs');
    expect(body).toHaveLength(7);

    expect(body[0].tag).toBe('g');
    expect(body[0].attrs.transform).toBe('translate(10 0) rotate(30)');
    expect(elementChildren(body[0])).toHaveLength(1);
    expect(elementChildren(body[0])[0].tag).toBe('rect');

    expect(body[1].tag).toBe('g');
    expect(body[1].attrs.transform).toBe('translate(5 0)');
    expect(body[1].attrs['clip-path']).toBe('url(#retikz-clip-grp-clip-a)');
    expect(elementChildren(body[1])[0].tag).toBe('g');
    expect(elementChildren(body[1])[0].attrs.transform).toBe('scale(2)');

    // 多子纯变换组保留两层
    expect(body[2].tag).toBe('g');
    expect(body[2].attrs.transform).toBe('translate(2 0)');
    expect(elementChildren(body[2])).toHaveLength(2);
    expect(elementChildren(body[2])[0].attrs.transform).toBe('scale(2)');

    // opacity + pointer-events 组保留，且实时动画下 class 组也保留
    expect(body[3].tag).toBe('g');
    expect(body[3].attrs.opacity).toBe(0.5);
    expect(body[3].attrs['pointer-events']).toBe('none');
    const liveGroupDoc = buildSvgDocument(scene, { idPrefix: 'grp-live', mode: SvgOutputMode.Static });
    const liveBody = elementChildren(liveGroupDoc).filter(n => n.tag !== 'defs' && n.tag !== 'style');
    expect(liveBody[3].tag).toBe('g');
    expect(liveBody[3].attrs.class).toBeDefined();
    expect(liveBody[3].attrs['pointer-events']).toBe('none');

    // snapshotAt 产生空 attrs + 非空 style 的变换组必须保留
    expect(body[6].tag).toBe('g');
    expect(body[6].style?.transform).toBe('translate(10px, 0)');

    // <pattern> motif 分组优化 + patternTransform 旋转舍入
    const patterns = collectByTag(doc, 'pattern');
    expect(patterns[0].attrs.patternTransform).toBe('rotate(30.13)');
    expect(elementChildren(patterns[0])).toHaveLength(1);
    expect(elementChildren(patterns[0])[0].attrs.transform).toBe('translate(1 0) rotate(45)');
    expect(patterns[1].attrs.patternTransform).toBeUndefined();
  });

  it('安全主字体提升：覆盖平票、显式 defaultFontFamily、根 A/块 B/行 A、动画/截帧后去重、inherit/unset 与资源内文本', () => {
    // 1. 平票按首次出现顺序决胜 + 根 A / 块 B / 行 A 保留 <tspan font-family="A">
    const tieScene = sceneOf([
      textOf({ fontFamily: 'FontA' }),
      textOf({ fontFamily: 'FontB' }),
      textOf({ fontFamily: 'FontA' }),
      textOf({
        fontFamily: 'FontB',
        lines: [
          { text: 'B1', fontFamily: 'FontB' },
          { text: 'A-override', fontFamily: 'FontA' },
        ],
      }),
    ]);
    const tieDoc = buildSvgDocument(tieScene, { idPrefix: 'ft', mode: SvgOutputMode.Static });
    expect(tieDoc.attrs['font-family']).toBe('FontA');
    const tieTexts = collectByTag(tieDoc, 'text');
    expect(tieTexts[0].attrs['font-family']).toBeUndefined();
    expect(tieTexts[1].attrs['font-family']).toBe('FontB');
    expect(tieTexts[2].attrs['font-family']).toBeUndefined();
    expect(tieTexts[3].attrs['font-family']).toBe('FontB');
    expect(elementChildren(tieTexts[3])[0].attrs['font-family']).toBeUndefined();
    expect(elementChildren(tieTexts[3])[1].attrs['font-family']).toBe('FontA');

    // 2. 动画装饰与截帧克隆后的最终 <text> 节点同样成功去重
    const animatedFontScene = sceneOf([
      textOf({
        fontFamily: 'Inter',
        animations: [
          {
            property: AnimationProperty.Opacity,
            duration: 200,
            keyframes: [
              { at: 0, value: 0.2 },
              { at: 1, value: 1 },
            ],
          },
          {
            property: AnimationProperty.TranslateX,
            duration: 200,
            keyframes: [
              { at: 0, value: 0 },
              { at: 1, value: 10 },
            ],
          },
        ],
      }),
      textOf({ fontFamily: 'Inter' }),
    ]);
    for (const opts of [
      { idPrefix: 'ft-anim', mode: SvgOutputMode.Static },
      { idPrefix: 'ft-snap', mode: SvgOutputMode.Static, snapshotAt: 100 },
    ]) {
      const animDoc = buildSvgDocument(animatedFontScene, opts);
      expect(animDoc.attrs['font-family']).toBe('Inter');
      expect(collectByTag(animDoc, 'text').every(t => t.attrs['font-family'] === undefined)).toBe(true);
    }

    // 3. 显式 defaultFontFamily 优先，不被最高频覆盖
    const explicitDoc = buildSvgDocument(tieScene, {
      idPrefix: 'ft-exp',
      mode: SvgOutputMode.Static,
      defaultFontFamily: 'FontB',
    });
    expect(explicitDoc.attrs['font-family']).toBe('FontB');
    const explicitTexts = collectByTag(explicitDoc, 'text');
    expect(explicitTexts[0].attrs['font-family']).toBe('FontA');
    expect(explicitTexts[1].attrs['font-family']).toBeUndefined();

    // 4. 主树存在未指定字体、CSS 全局关键字（inherit / unset）或动态 CSS 变量字体（var / VAR）时放弃自动提升
    for (const blockingFont of [undefined, 'inherit', 'unset', 'var(--missing)', 'VAR(--missing)'] as const) {
      const blocked = sceneOf([
        textOf({ fontFamily: 'FontA' }),
        textOf({ fontFamily: 'FontA' }),
        textOf({ fontFamily: blockingFont }),
      ]);
      const blockedMainDoc = buildSvgDocument(blocked, { idPrefix: 'ft-u1', mode: SvgOutputMode.Static });
      expect(blockedMainDoc.attrs['font-family']).toBeUndefined();
      expect(collectByTag(blockedMainDoc, 'text')[0].attrs['font-family']).toBe('FontA');
    }

    // 5. 资源内文本参与计数（主树 1 + 图案 1 = 2 -> 提升）与阻断提升（主树已满足 2 次 FontA，但图案含未指定/inherit/var/VAR -> 放弃提升）
    const patternFontScene = (patternFont: string | undefined, bodyFontACount: number): Scene =>
      sceneOf(
        [
          ...Array.from({ length: bodyFontACount }, () => textOf({ fontFamily: 'FontA' })),
          { type: 'rect', x: 0, y: 0, width: 20, height: 20, fill: { kind: 'resourceRef', id: 'txt-pat' } },
        ],
        {
          resources: {
            paints: [
              {
                kind: 'paint',
                id: 'txt-pat',
                spec: { kind: 'pattern', shape: 'dots' },
                tile: { size: 10, motif: [textOf({ fontFamily: patternFont })] },
              },
            ],
            clips: [],
          },
        },
      );

    const countedDoc = buildSvgDocument(patternFontScene('FontA', 1), {
      idPrefix: 'ft-p1',
      mode: SvgOutputMode.Static,
    });
    expect(countedDoc.attrs['font-family']).toBe('FontA');
    expect(collectByTag(countedDoc, 'text').every(t => t.attrs['font-family'] === undefined)).toBe(true);

    for (const patBlocking of [undefined, 'inherit', 'var(--missing)', 'VAR(--missing)'] as const) {
      const blockedDoc = buildSvgDocument(patternFontScene(patBlocking, 2), {
        idPrefix: 'ft-p2',
        mode: SvgOutputMode.Static,
      });
      expect(blockedDoc.attrs['font-family']).toBeUndefined();
      expect(
        elementChildren(blockedDoc)
          .filter(n => n.tag === 'text')
          .every(t => t.attrs['font-family'] === 'FontA'),
      ).toBe(true);
    }
  });

  it('描述树层确定性路径复用：含描边/箭头/url/var 均命中且实例属性守恒，排除 pointer-events/截帧 pathLength/mix-blend-mode 与非正净收益', () => {
    const commands = longPathCommands(24);
    const arrow: CompiledArrowEnd = {
      shape: 'stealth',
      baseSize: 10,
      refX: 8,
      markerWidth: 6,
      markerHeight: 6,
      marker: [
        {
          type: 'path',
          commands: longPathCommands(18),
          fill: { kind: 'contextStroke' },
          stroke: { kind: 'contextStroke' },
          strokeWidth: 1,
        },
      ],
    };
    const scene = sceneOf(
      [
        // 同几何不同 fill / stroke / stroke-width / url / var -> 全部复用同一 <defs> path 且各自属性守恒
        { type: 'path', commands, fill: '#111', stroke: '#f00', strokeWidth: 2 },
        { type: 'path', commands, fill: { kind: 'resourceRef', id: 'g1' }, stroke: 'var(--s)', strokeWidth: 3 },
        // 带 pointer-events / mix-blend-mode / filter(shadow) / 未解析 context-stroke / 截帧 pathLength -> 不参与复用
        { type: 'path', commands, fill: '#222', pointerEvents: 'none' },
        { type: 'path', commands, fill: '#333', blendMode: 'multiply' },
        { type: 'path', commands, fill: '#444', shadow: { offsetX: 1, offsetY: 2, blur: 3, color: '#000' } },
        { type: 'path', commands, fill: '#555', stroke: { kind: 'contextStroke' }, strokeWidth: 2 },
        {
          type: 'path',
          commands,
          stroke: '#666',
          animations: [
            {
              property: AnimationProperty.PathDraw,
              duration: 100,
              keyframes: [
                { at: 0, value: 0 },
                { at: 1, value: 1 },
              ],
            },
          ],
        },
        // 引用含相同长路径的图案 -> <defs> 内部路径不参与正文复用
        { type: 'rect', x: 0, y: 0, width: 10, height: 10, fill: { kind: 'resourceRef', id: 'pat-long' } },
        // 两条带相同长轮廓描边箭头的路径 -> 箭头命中复用
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [40, 0] },
          ],
          stroke: '#000',
          arrowEnd: arrow,
        },
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [0, 20] },
            { kind: 'line', to: [40, 20] },
          ],
          stroke: '#00f',
          arrowEnd: arrow,
        },
      ],
      {
        resources: {
          paints: [
            {
              kind: 'paint',
              id: 'g1',
              spec: {
                kind: 'linearGradient',
                stops: [
                  { offset: 0, color: '#000' },
                  { offset: 1, color: '#fff' },
                ],
              },
            },
            {
              kind: 'paint',
              id: 'pat-long',
              spec: { kind: 'pattern', shape: 'dots' },
              tile: { size: 10, motif: [{ type: 'path', commands, fill: '#777' }] },
            },
          ],
          clips: [],
        },
      },
    );

    const doc1 = buildSvgDocument(scene, { idPrefix: 'share', mode: SvgOutputMode.Static, snapshotAt: 50 });
    const doc2 = buildSvgDocument(scene, { idPrefix: 'share', mode: SvgOutputMode.Static, snapshotAt: 50 });
    expect(doc1).toEqual(doc2);

    const defs = elementChildren(doc1).find(n => n.tag === 'defs')!;
    const sharedDefs = elementChildren(defs).filter(n => n.tag === 'path');
    expect(sharedDefs.map(p => p.attrs.id)).toEqual(['retikz-path-share-0', 'retikz-path-share-1']);

    const uses = collectByTag(doc1, 'use');
    expect(uses).toHaveLength(4);
    expect(uses[0].attrs).toMatchObject({
      href: '#retikz-path-share-0',
      fill: '#111',
      stroke: '#f00',
      'stroke-width': 2,
    });
    expect(uses[1].attrs).toMatchObject({
      href: '#retikz-path-share-0',
      fill: 'url(#retikz-paint-share-g1)',
      'stroke-width': 3,
    });
    expect(uses[1].style).toEqual({ stroke: 'var(--s)' });
    expect(uses[2].attrs).toMatchObject({ href: '#retikz-path-share-1', fill: '#000', stroke: '#000' });
    expect(uses[3].attrs).toMatchObject({ href: '#retikz-path-share-1', fill: '#00f', stroke: '#00f' });

    // 被排除的 5 条正文路径与 <pattern> 内路径均保持为 <path>
    const bodyPaths = elementChildren(doc1)
      .filter(n => n.tag !== 'defs')
      .flatMap(n => collectByTag(n, 'path'));
    expect(bodyPaths.some(p => p.attrs['pointer-events'] === 'none')).toBe(true);
    expect(bodyPaths.some(p => p.style?.['mix-blend-mode'] === 'multiply')).toBe(true);
    expect(bodyPaths.some(p => typeof p.attrs.filter === 'string')).toBe(true);
    expect(bodyPaths.some(p => p.attrs.stroke === 'context-stroke')).toBe(true);
    expect(bodyPaths.some(p => p.attrs.pathLength === 1)).toBe(true);
    const patPaths = collectByTag(defs, 'pattern').flatMap(pat => collectByTag(pat, 'path'));
    expect(patPaths).toHaveLength(1);

    // 实时动画 class 路径也不参与复用
    const animatedPathDoc = buildSvgDocument(
      sceneOf([
        {
          type: 'path',
          commands,
          fill: '#111',
          animations: [
            {
              property: AnimationProperty.Opacity,
              duration: 100,
              keyframes: [
                { at: 0, value: 0.2 },
                { at: 1, value: 1 },
              ],
            },
          ],
        },
        { type: 'path', commands, fill: '#222' },
      ]),
      { idPrefix: 'share-anim', mode: SvgOutputMode.Static },
    );
    expect(collectByTag(animatedPathDoc, 'use')).toHaveLength(0);

    // buildSvgDocument 与 renderToSvgString 使用同一资源顺序与 ID
    const svg = renderToSvgString(scene, { idPrefix: 'share', mode: SvgOutputMode.Static, snapshotAt: 50 });
    const firstIdPos = svg.indexOf('id="retikz-path-share-0"');
    const secondIdPos = svg.indexOf('id="retikz-path-share-1"');
    expect(firstIdPos).toBeGreaterThan(-1);
    expect(secondIdPos).toBeGreaterThan(firstIdPos);

    // 净收益恰为 0（有/无已有 <defs>）不提取，+1 字节即提取：
    // id = "retikz-path-z-0" (len=15)：有 <defs> 时 0 边界 d.length=70，无 <defs> 时 d.length=83
    const pathOfLen = (targetLen: number): PathPrimitive => {
      const cmds: PathPrimitive['commands'] = [{ kind: 'move', to: [0, 0] }];
      let d = 'M 0 0';
      while (d.length + 8 <= targetLen - 6) {
        cmds.push({ kind: 'line', to: [10, 20] });
        d += ' L 10 20';
      }
      const rem = targetLen - d.length;
      const num = '1'.repeat(rem - 5);
      cmds.push({ kind: 'line', to: [Number(num), 0] });
      return { type: 'path', fill: '#000', commands: cmds };
    };
    const zeroNoDefs = pathOfLen(83);
    expect(buildPathD(zeroNoDefs.commands)).toHaveLength(83);
    expect(
      collectByTag(
        buildSvgDocument(sceneOf([zeroNoDefs, zeroNoDefs]), { idPrefix: 'z', mode: SvgOutputMode.Static }),
        'use',
      ),
    ).toHaveLength(0);
    const gainNoDefs = pathOfLen(84);
    expect(buildPathD(gainNoDefs.commands)).toHaveLength(84);
    expect(
      collectByTag(
        buildSvgDocument(sceneOf([gainNoDefs, gainNoDefs]), { idPrefix: 'z', mode: SvgOutputMode.Static }),
        'use',
      ),
    ).toHaveLength(2);

    const zeroWithDefs = pathOfLen(70);
    expect(buildPathD(zeroWithDefs.commands)).toHaveLength(70);
    const withDefsDoc = buildSvgDocument(
      sceneOf(
        [
          { type: 'rect', x: 0, y: 0, width: 5, height: 5, fill: { kind: 'resourceRef', id: 'g1' } },
          zeroWithDefs,
          zeroWithDefs,
        ],
        { resources: scene.resources },
      ),
      { idPrefix: 'z', mode: SvgOutputMode.Static },
    );
    expect(collectByTag(withDefsDoc, 'use')).toHaveLength(0);
    const gainWithDefs = pathOfLen(71);
    expect(buildPathD(gainWithDefs.commands)).toHaveLength(71);
    const gainWithDefsDoc = buildSvgDocument(
      sceneOf(
        [
          { type: 'rect', x: 0, y: 0, width: 5, height: 5, fill: { kind: 'resourceRef', id: 'g1' } },
          gainWithDefs,
          gainWithDefs,
        ],
        { resources: scene.resources },
      ),
      { idPrefix: 'z', mode: SvgOutputMode.Static },
    );
    expect(collectByTag(gainWithDefsDoc, 'use')).toHaveLength(2);
  });
});
