import type { Position } from '@retikz/math';
import { strictObject } from 'zod';

import type { ArrowDefinition, MarkEmitContext, ScenePrimitive } from '../contract';
import { defineArrow } from '../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../error';
import { BuiltinArrowShape } from '../schemas';
import { buildProviderRegistry } from './registry';

const EMPTY_ARROW_PARAMS_SCHEMA = strictObject({}).describe('Built-in arrow accepts no parameters.');

/** 构造箭头共享的图元样式字段（空心路径可传入缺省 `lineJoin`） */
const buildArrowStyle = (context: MarkEmitContext, defaultLineJoin?: MarkEmitContext['lineJoin']) => ({
  fill: context.fill,
  stroke: context.stroke,
  strokeWidth: context.strokeWidth,
  fillOpacity: context.fillOpacity,
  strokeOpacity: context.strokeOpacity,
  blendMode: context.blendMode,
  shadow: context.shadow,
  dashPattern: context.dashPattern,
  dashOffset: context.dashOffset,
  lineCap: context.lineCap,
  lineJoin: context.lineJoin ?? defaultLineJoin,
});

/** 构造闭合箭头路径图元；空心轮廓可通过 `defaultLineJoin` 补齐默认拐角连接 */
const buildArrowPath = (
  context: MarkEmitContext,
  points: ReadonlyArray<Position>,
  defaultLineJoin?: MarkEmitContext['lineJoin'],
): ScenePrimitive => ({
  type: 'path',
  commands: [
    { kind: 'move', to: points[0] },
    ...points.slice(1).map((p): { kind: 'line'; to: Position } => ({ kind: 'line', to: p })),
    { kind: 'close' },
  ],
  ...buildArrowStyle(context, defaultLineJoin),
  fillRule: context.fillRule,
});

/** 构造圆点箭头图元 */
const buildArrowEllipse = (context: MarkEmitContext, radius: number): ScenePrimitive => ({
  type: 'ellipse',
  cx: 5,
  cy: 5,
  rx: radius,
  ry: radius,
  ...buildArrowStyle(context),
});

/** 实心三角箭头：基础线接触点在 marker 左边界 */
const normalArrow = defineArrow({
  name: BuiltinArrowShape.Normal,
  backX: 0,
  lineContactX: 0,
  paramsSchema: EMPTY_ARROW_PARAMS_SCHEMA,
  emit: context => [
    buildArrowPath(context, [
      [0, 0],
      [10, 5],
      [0, 10],
    ]),
  ],
});

/** Core 内置空心三角箭头，描边继承当前路径的颜色与宽度 */
const openArrow = defineArrow({
  name: BuiltinArrowShape.Open,
  isHollow: true,
  backX: 1,
  lineContactX: 1,
  tipX: 9,
  paramsSchema: EMPTY_ARROW_PARAMS_SCHEMA,
  emit: context => [
    buildArrowPath(
      context,
      [
        [1, 1],
        [9, 5],
        [1, 9],
      ],
      'miter',
    ),
  ],
});

/** 实心燕尾（stealth）箭头，线接触点设在倒钩内凹处 */
const stealthArrow = defineArrow({
  name: BuiltinArrowShape.Stealth,
  backX: 0,
  lineContactX: 3,
  paramsSchema: EMPTY_ARROW_PARAMS_SCHEMA,
  emit: context => [
    buildArrowPath(context, [
      [0, 0],
      [10, 5],
      [0, 10],
      [3, 5],
    ]),
  ],
});

/** Core 内置空心 stealth 箭头，保留实心 stealth 的倒钩轮廓 */
const openStealthArrow = defineArrow({
  name: BuiltinArrowShape.OpenStealth,
  isHollow: true,
  backX: 1,
  lineContactX: 3,
  tipX: 9,
  paramsSchema: EMPTY_ARROW_PARAMS_SCHEMA,
  emit: context => [
    buildArrowPath(
      context,
      [
        [1, 1],
        [9, 5],
        [1, 9],
        [3, 5],
      ],
      'miter',
    ),
  ],
});

/** Core 内置实心圆点箭头 */
const circleArrow = defineArrow({
  name: BuiltinArrowShape.Circle,
  backX: 0,
  lineContactX: 0,
  paramsSchema: EMPTY_ARROW_PARAMS_SCHEMA,
  emit: context => [buildArrowEllipse(context, 5)],
});

/** Core 内置空心圆点箭头，描边继承当前路径颜色与宽度 */
const openCircleArrow = defineArrow({
  name: BuiltinArrowShape.OpenCircle,
  isHollow: true,
  backX: 0.75,
  lineContactX: 0.75,
  paramsSchema: EMPTY_ARROW_PARAMS_SCHEMA,
  emit: context => [buildArrowEllipse(context, 4.25)],
});

/** 内置基础箭头注册项；与 `CompileOptions.arrows` 合并时复用统一注册和重复键诊断 */
export const BUILTIN_ARROWS: ReadonlyMap<string, ArrowDefinition> = new Map([
  [normalArrow.name, normalArrow],
  [openArrow.name, openArrow],
  [stealthArrow.name, stealthArrow],
  [openStealthArrow.name, openStealthArrow],
  [circleArrow.name, circleArrow],
  [openCircleArrow.name, openCircleArrow],
]);

const ARROW_GEOMETRY_BASE_SIZE = 10;

/** 检查箭头定义的几何数值，以及后缘、接触点、尖端的先后关系 */
const assertFiniteArrowGeometry = (shape: string, definition: ArrowDefinition): void => {
  if (!Number.isFinite(definition.backX)) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.ContractViolation,
      `Arrow '${shape}' has a non-finite backX (${String(definition.backX)}); it must be a finite number.`,
    );
  }

  if (!Number.isFinite(definition.lineContactX)) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.ContractViolation,
      `Arrow '${shape}' has a non-finite lineContactX (${String(definition.lineContactX)}); it must be a finite number.`,
    );
  }

  if (definition.baseSize !== undefined && (!Number.isFinite(definition.baseSize) || definition.baseSize <= 0)) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.ContractViolation,
      `Arrow '${shape}' has an invalid baseSize (${String(definition.baseSize)}); it must be a finite number greater than 0.`,
    );
  }

  if (definition.tipX !== undefined && !Number.isFinite(definition.tipX)) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.ContractViolation,
      `Arrow '${shape}' has a non-finite tipX (${String(definition.tipX)}); it must be a finite number.`,
    );
  }

  if (definition.outerInset !== undefined && !Number.isFinite(definition.outerInset)) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.ContractViolation,
      `Arrow '${shape}' has a non-finite outerInset (${String(definition.outerInset)}); it must be a finite number.`,
    );
  }

  const tipX = definition.tipX ?? definition.baseSize ?? ARROW_GEOMETRY_BASE_SIZE;
  if (definition.backX > definition.lineContactX || definition.lineContactX > tipX) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.ContractViolation,
      `Arrow '${shape}' geometry must satisfy backX <= lineContactX <= tipX; received ${String(definition.backX)} <= ${String(definition.lineContactX)} <= ${String(tipX)}.`,
    );
  }
};

/**
 * 构建箭头定义注册表（内置箭头先注册，自定义箭头后注册）
 * @param arrows 可选的自定义箭头定义列表
 * @returns 按名称索引的只读箭头注册表
 * @throws 自定义箭头几何参数无效、与内置箭头重名或彼此重名时抛出 `RetikzCoreError`
 */
export const resolveArrowRegistry = (arrows?: ReadonlyArray<ArrowDefinition>): ReadonlyMap<string, ArrowDefinition> =>
  buildProviderRegistry({
    capability: 'arrow',
    builtins: BUILTIN_ARROWS,
    custom: arrows,
    keyOf: definition => {
      assertFiniteArrowGeometry(definition.name, definition);
      return definition.name;
    },
  });
