import {
  OplusMarkParamsSchema,
  OtimesMarkParamsSchema,
  AsteriskMarkParamsSchema,
  TicksMarkParamsSchema,
  ChevronsMarkParamsSchema,
  HalfCircleMarkParamsSchema,
  BreakMarkParamsSchema,
} from '../../../src';
import { subject } from '../../subject';

export const markSuites = [
  subject(OplusMarkParamsSchema, [
    { id: 'mark-Oplus-1', task: '在交叉线下绘制实心圆底。', expected: { filled: true } },
    { id: 'mark-Oplus-2', task: '显式关闭圆底填充。', expected: { filled: false } },
  ]),
  subject(OtimesMarkParamsSchema, [
    { id: 'mark-Otimes-1', task: '在交叉线下绘制实心圆底。', expected: { filled: true } },
    { id: 'mark-Otimes-2', task: '显式关闭圆底填充。', expected: { filled: false } },
  ]),
  subject(AsteriskMarkParamsSchema, [
    { id: 'mark-Asterisk-1', task: '指定六条辐射线。', expected: { rays: 6 } },
    { id: 'mark-Asterisk-2', task: '画出八条射线。', expected: { rays: 8 } },
  ]),
  subject(TicksMarkParamsSchema, [
    {
      id: 'mark-Ticks-1',
      task: '显式画一条刻线，相对法向倾斜负 60 度。',
      expected: { count: 1, angle: -60 },
      mustOmit: ['spacing'],
      counterexample: { expected: { count: 1, angle: 60 }, reason: '倾角正负颠倒' },
    },
    {
      id: 'mark-Ticks-2',
      task: '两条刻线，沿法向（显式零度），中心间隔 3。',
      expected: { count: 2, angle: 0, spacing: 3 },
    },
    {
      id: 'mark-Ticks-3',
      task: '三条刻线，相对法向倾斜正 60 度，中心间隔 1.5。',
      expected: { count: 3, angle: 60, spacing: 1.5 },
    },
  ]),
  subject(ChevronsMarkParamsSchema, [
    { id: 'mark-Chevrons-1', task: '只画一个折角。', expected: { count: 1 }, mustOmit: ['spacing'] },
    {
      id: 'mark-Chevrons-2',
      task: '显式指定双折角，中心距 4。',
      expected: { count: 2, spacing: 4 },
      counterexample: { expected: { count: 2, spacing: 2 }, reason: '误把总距减半' },
    },
    { id: 'mark-Chevrons-3', task: '三重折角，间隔 2。', expected: { count: 3, spacing: 2 } },
  ]),
  subject(HalfCircleMarkParamsSchema, [
    { id: 'mark-HalfCircle-1', task: '填充上半圆。', expected: { side: 'top' } },
    { id: 'mark-HalfCircle-2', task: '填充下半圆。', expected: { side: 'bottom' } },
    { id: 'mark-HalfCircle-3', task: '填充左半圆。', expected: { side: 'left' } },
    { id: 'mark-HalfCircle-4', task: '填充右半圆。', expected: { side: 'right' } },
  ]),
  subject(BreakMarkParamsSchema, [
    { id: 'mark-Break-1', task: '断口用成对的波浪线，显式给出样式。', expected: { style: 'wave' } },
    { id: 'mark-Break-2', task: '用锯齿状折线表示断口。', expected: { style: 'zigzag' } },
  ]),
];
