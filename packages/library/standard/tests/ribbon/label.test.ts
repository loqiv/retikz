import { calculateSceneTextBounds, transformsToMatrix } from '@retikz/core';
import type { CompositeLayoutContext, IRTextBlock, ScenePrimitive, Transform } from '@retikz/core';
import { applyAffine, RAD_TO_DEG } from '@retikz/math';
import { describe, expect, it } from 'vitest';

import { RetikzStandardError } from '../../src';
import { createRibbon, ribbonDefinition } from '../../src/ribbon';
import type { InputRibbonConfig, IRRibbonCap } from '../../src/ribbon';
import { compileTestResult } from '../helpers/compilation';

const base = {
  start: [0, 0],
  end: [200, 0],
  width: 20,
  curve: 'line',
} satisfies InputRibbonConfig;

// 文本由纯文本 Core Node 下沉，Node 组内 rect 帧记录精确布局盒，text 记录 alphabetic 基线
const labelBoxes = (primitives: ReadonlyArray<ScenePrimitive>) => {
  const boxes: Array<{ text: string; x: number; y: number; width: number; height: number; angle: number }> = [];
  const visit = (children: ReadonlyArray<ScenePrimitive>, transforms: Array<Transform>) => {
    const frame = children.find(child => child.type === 'rect');
    for (const child of children) {
      if (child.type === 'group') visit(child.children, [...transforms, ...(child.transforms ?? [])]);
      if (child.type !== 'text') continue;
      const bounds = frame ?? calculateSceneTextBounds(child);
      const matrix = transformsToMatrix(transforms);
      const [x, y] = applyAffine(matrix, [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2]);
      boxes.push({
        text: child.lines.map(line => line.text).join('\n'),
        x,
        y,
        width: bounds.width,
        height: bounds.height,
        angle: Math.atan2(matrix[1], matrix[0]) * RAD_TO_DEG,
      });
    }
  };
  visit(primitives, []);
  return boxes;
};

const compile = (input: InputRibbonConfig, textWidth = 30) => {
  const measured: Array<IRTextBlock> = [];
  // 保留真实测量及作用域继承（含类私有字段访问器如 #theme），只记录 Ribbon 在布局阶段发起的查询
  const observe = (context: CompositeLayoutContext<never>): CompositeLayoutContext<never> =>
    new Proxy(context, {
      get(target, prop) {
        if (prop === 'withScope')
          return (scope: Parameters<typeof target.withScope>[0]) => observe(target.withScope(scope));
        if (prop === 'measureTextBlock') {
          return (request: Parameters<typeof target.measureTextBlock>[0]) => {
            measured.push(request.text);
            return target.measureTextBlock(request);
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  const definition: typeof ribbonDefinition = {
    ...ribbonDefinition,
    layout: (structure, request, context) => ribbonDefinition.layout(structure, request, observe(context)),
  };
  const { scene } = compileTestResult(
    { type: 'scene', version: 1, children: [createRibbon(input)] },
    { composites: [definition], padding: 0, precision: 6, measureText: () => ({ width: textWidth, height: 12 }) },
  );
  return { boxes: labelBoxes(scene.primitives), measured };
};

describe('RB-11 标签测量、定位与朝向', () => {
  it('无标签时跳过文本块测量，带内标签由实测文本盒居中', () => {
    expect(compile(base)).toEqual({ boxes: [], measured: [] });
    const { boxes, measured } = compile({ ...base, label: { text: '中心' } }, 48);
    expect(measured).toContain('中心');
    expect(boxes).toMatchObject([{ text: '中心', x: 100, y: 0, width: 48, angle: 0 }]);
  });

  it('图一带外标签起边对齐直出段的 5% 位置，盒底与流向左边缘相距 6', () => {
    const { boxes } = compile({
      start: [290, 140],
      via: [{ position: [420, 140], curve: 'line' }],
      end: { position: [640, 260], curve: 's-curve', direction: 'vertical' },
      width: 24,
      label: {
        text: '流量',
        placement: 'outside',
        position: { segment: 0, offset: 0.05 },
        side: 'left',
        align: 'start',
      },
    });
    expect(boxes).toHaveLength(1);
    const [box] = boxes;
    expect(box.x - box.width / 2).toBeCloseTo(296.5, 4);
    expect(box.y + box.height / 2).toBeCloseTo(122, 4);
  });

  const supports: Array<{ cap: IRRibbonCap; extension: number }> = [
    { cap: 'round', extension: 10 },
    { cap: { kind: 'arc', bulge: 4 }, extension: 4 },
    { cap: { kind: 'arrow', length: 16, tip: 'extend' }, extension: 16 },
    { cap: { kind: 'arrow', length: 16, tip: 'align' }, extension: 0 },
  ];
  it.each(supports)('首尾标签相对 $cap 的外向极值支撑线留出实测间距', ({ cap, extension }) => {
    const { boxes, measured } = compile(
      {
        ...base,
        start: { position: [0, 0], cap },
        end: { position: [200, 0], cap },
        label: [
          { text: '起', position: 'start', distance: 3 },
          { text: '止', position: 'end' },
          { text: '内', position: 'end', placement: 'inside', distance: 2 },
        ],
      },
      36,
    );
    expect(measured).toEqual(expect.arrayContaining(['起', '止', '内']));
    expect(boxes).toHaveLength(3);
    const byText = (text: string) => {
      const box = boxes.find(item => item.text === text);
      if (!box) throw new Error(`缺少标签 ${text}`);
      expect(box.y).toBeCloseTo(0);
      return box;
    };
    const start = byText('起'),
      end = byText('止'),
      inside = byText('内');
    expect(start.x + start.width / 2).toBeCloseTo(-extension - 3);
    expect(end.x - end.width / 2).toBeCloseTo(200 + extension + 6);
    expect(inside.x + inside.width / 2).toBeCloseTo(200 + extension - 2);
  });

  it('端点尾对齐与旋转侧标都按最近角点留出净距', () => {
    const { boxes } = compile(
      {
        ...base,
        label: [
          { text: '尾', position: 'end', align: 'end', distance: 6 },
          { text: '斜', placement: 'outside', align: 'start', rotate: 45, distance: 6 },
        ],
      },
      40,
    );
    const [end, side] = boxes;
    expect(end.x - end.width / 2).toBeCloseTo(206, 5);
    expect(side.y + ((side.width + side.height) * Math.SQRT1_2) / 2).toBeCloseTo(-16, 5);
  });

  it.each([-90, 90])('保持正向时保留 %i 度基线和起边锚点', rotate => {
    const {
      boxes: [box],
    } = compile({ ...base, label: { text: '竖', align: 'start', rotate } }, 40);
    expect(box.angle).toBeCloseTo(rotate);
    expect(box.y).toBeCloseTo(Math.sign(rotate) * 20);
  });

  it('切线朝左时默认翻正，可保留原流向或指定顺时针角度', () => {
    const { boxes } = compile({
      ...base,
      start: [200, 0],
      end: [0, 0],
      label: [
        { text: '正', rotate: 'tangent', position: 0.2 },
        { text: '反', rotate: 'tangent', keepUpright: false },
        { text: '角', rotate: 35, position: 0.8 },
      ],
    });
    expect(boxes).toHaveLength(3);
    expect(boxes.find(box => box.text === '正')?.angle).toBeCloseTo(0);
    const reversed = boxes.find(box => box.text === '反');
    if (!reversed) throw new Error('缺少反向标签');
    expect(Math.abs(reversed.angle)).toBeCloseTo(180);
    expect(boxes.find(box => box.text === '角')?.angle).toBeCloseTo(35);
  });

  it('圆心型断面的径向标签沿端点半径旋转', () => {
    const { boxes } = compile({
      ...base,
      start: [20, 20],
      end: { position: [100, 100], cap: { kind: 'arc', center: [0, 0] } },
      label: { text: '径', position: 'end', rotate: 'radial' },
    });
    expect(boxes[0].angle).toBeCloseTo(45);
  });

  it('段号达到段数时指向标签的局部位置', () => {
    try {
      compile({ ...base, label: { text: '越界', position: { segment: 1, offset: 0 } } });
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzStandardError);
      expect(error).toMatchObject({ details: { path: expect.arrayContaining(['label', 'position', 'segment']) } });
      return;
    }
    expect.fail('标签段号越界应报错');
  });
});
