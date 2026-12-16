import {
  CardinalBoundaryParamsSchema,
  CompassBoundaryParamsSchema,
  HorizontalPortsBoundaryParamsSchema,
  VerticalPortsBoundaryParamsSchema,
  CapsuleBoundaryParamsSchema,
  RoundedRectBoundaryParamsSchema,
  SidePortsBoundaryParamsSchema,
  PaddedRectBoundaryParamsSchema,
  CenterBoundaryParamsSchema,
} from '../../../src';
import { subject } from '../../subject';

export const boundarySuites = [
  subject(CardinalBoundaryParamsSchema, [
    { id: 'boundary-Cardinal-1', task: '四个主轴端口统一向外扩 4。', expected: { gap: 4 } },
    { id: 'boundary-Cardinal-2', task: '四向中点各向内缩 2。', expected: { gap: -2 } },
  ]),
  subject(CompassBoundaryParamsSchema, [
    { id: 'boundary-Compass-1', task: '八向端口的留白明确设为零。', expected: { gap: 0 } },
    { id: 'boundary-Compass-2', task: '八向端口外扩 3。', expected: { gap: 3 } },
  ]),
  subject(HorizontalPortsBoundaryParamsSchema, [
    { id: 'boundary-HorizontalPorts-1', task: '左右端口移到最上边并外扩 2。', expected: { gap: 2, bias: -1 } },
    { id: 'boundary-HorizontalPorts-2', task: '左右端口移到最下边并外扩 2。', expected: { gap: 2, bias: 1 } },
  ]),
  subject(VerticalPortsBoundaryParamsSchema, [
    { id: 'boundary-VerticalPorts-1', task: '上下端口偏至最左，边界内缩 1。', expected: { gap: -1, bias: -1 } },
    {
      id: 'boundary-VerticalPorts-2',
      task: '上下端口从中间向右移动半个半宽，边界内缩 1。',
      expected: { gap: -1, bias: 0.5 },
    },
  ]),
  subject(CapsuleBoundaryParamsSchema, [
    { id: 'boundary-Capsule-1', task: '胶囊紧贴实际形状，再向外留 2。', expected: { fit: 'tight', gap: 2 } },
    { id: 'boundary-Capsule-2', task: '胶囊按轴对齐外包框拟合，再向外留 2。', expected: { fit: 'bounds', gap: 2 } },
  ]),
  subject(RoundedRectBoundaryParamsSchema, [
    { id: 'boundary-RoundedRect-1', task: '取消圆角（显式写零），外扩 6。', expected: { radius: 0, gap: 6 } },
    { id: 'boundary-RoundedRect-2', task: '圆角半径 6，外扩量明确为零。', expected: { radius: 6, gap: 0 } },
  ]),
  subject(SidePortsBoundaryParamsSchema, [
    {
      id: 'boundary-SidePorts-1',
      task: '按上、右顺序开放，每边一个端口，内缩 2。',
      expected: { sides: ['top', 'right'], count: 1, gap: -2 },
      counterexample: { expected: { sides: ['right', 'top'], count: 1, gap: -2 }, reason: '端口边顺序颠倒' },
    },
    {
      id: 'boundary-SidePorts-2',
      task: '按下、左顺序开放，每边十六个端口，外扩 2。',
      expected: { sides: ['bottom', 'left'], count: 16, gap: 2 },
    },
  ]),
  subject(PaddedRectBoundaryParamsSchema, [
    {
      id: 'boundary-PaddedRect-1',
      task: '上外扩 2，右内缩 1，下外扩 5，左边显式留零。',
      expected: { top: 2, right: -1, bottom: 5, left: 0 },
    },
    {
      id: 'boundary-PaddedRect-2',
      task: '只在右边外扩 5、下边内缩 1。',
      expected: { right: 5, bottom: -1 },
      mustOmit: ['top', 'left'],
      counterexample: { expected: { right: 5, bottom: 1 }, reason: '底边内缩误写成外扩' },
    },
  ]),
  subject(CenterBoundaryParamsSchema, [
    { id: 'boundary-Center-1', task: '中心横向偏移 +3、纵向偏移 -2。', expected: { offsetX: 3, offsetY: -2 } },
    { id: 'boundary-Center-2', task: '中心横向偏移 -2、纵向偏移 +3。', expected: { offsetX: -2, offsetY: 3 } },
  ]),
];
