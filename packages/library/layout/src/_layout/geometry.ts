import { Anchor, CenterAnchor } from '@retikz/core';
import type { LayoutAlignmentGuideDimension, LayoutAxisProposal } from '@retikz/core';
import type { BoundsInsets, BoundsRect } from '@retikz/math';

import { RetikzLayoutError, RetikzLayoutErrorCode } from '../errors';
import { LayoutAlignment, LayoutAlignmentWithBaseline, LayoutAxisSizeKind, LayoutSelfPointKind } from './constants';
import type { IRLayoutAxisSize, IRLayoutSelfPoint } from './schema';

/** 9 宫格命名锚点在子项槽位水平与垂直轴上的归一化比例查表 */
const NAMED_SELF_ANCHOR_FRACTIONS: Readonly<Record<CenterAnchor | Anchor, readonly [number, number]>> = {
  [CenterAnchor.Center]: [0.5, 0.5],
  [Anchor.Top]: [0.5, 0],
  [Anchor.Bottom]: [0.5, 1],
  [Anchor.Left]: [0, 0.5],
  [Anchor.Right]: [1, 0.5],
  [Anchor.TopLeft]: [0, 0],
  [Anchor.TopRight]: [1, 0],
  [Anchor.BottomLeft]: [0, 1],
  [Anchor.BottomRight]: [1, 1],
};

/** 单条物理轴上的区间起点与长度 */
export type LayoutAxisSpan = {
  /** 区间在物理轴上的起点坐标 */
  start: number;
  /** 区间沿物理轴的长度 */
  size: number;
};

/** 根据容器内容区域、目标点、自身参考支点与偏移量计算定位槽位所需的输入参数 */
export type InputPositionedLayoutSlot = Readonly<{
  /** 提供局部原点的容器内容矩形 */
  content: BoundsRect;
  /** 相对内容矩形原点的目标位置 */
  at: Readonly<{
    /** 目标相对内容原点的水平坐标 */
    x: number;
    /** 目标相对内容原点的垂直坐标 */
    y: number;
  }>;
  /** 槽位自身的参考支点，支持 9 宫格命名锚点、归一化比例或局部绝对坐标 */
  self: IRLayoutSelfPoint;
  /** 定位后额外应用的物理偏移 */
  offset: Readonly<{
    /** 额外水平偏移量 */
    x: number;
    /** 额外垂直偏移量 */
    y: number;
  }>;
  /** 被定位槽位的固定宽高 */
  size: Readonly<{
    /** 槽位宽度 */
    width: number;
    /** 槽位高度 */
    height: number;
  }>;
}>;

/** 求解容器在单条物理轴上最终分配尺寸所需的输入参数 */
export type InputLayoutAxisSizeResolution = Readonly<{
  /** 当前求解的水平或垂直轴 */
  axis: 'x' | 'y';
  /** 作者声明的当前轴尺寸策略 */
  policy: IRLayoutAxisSize;
  /** 父布局传入的尺寸提案 */
  proposal: LayoutAxisProposal;
  /** 子内容对当前轴的最小尺寸贡献 */
  minimumContribution: number;
  /** 子内容对当前轴的自然尺寸贡献 */
  naturalContribution: number;
}>;

/** 容器在单条物理轴上的最终分配尺寸与父级提供的有限可用空间 */
export type LayoutAxisSizeResolution = Readonly<{
  /** 当前轴最终确定的容器分配尺寸 */
  allocationSize: number;
  /** 父布局提案提供的有限尺寸或尺寸上限；当父提案为固有尺寸模式时省略 */
  finiteAvailable?: number;
}>;

/** 断言数值为有限非负数，否则抛出几何无效错误 */
export const assertFiniteNonNegative = (value: number, label: string, prefix = ''): void => {
  if (!Number.isFinite(value) || value < 0) {
    throw new RetikzLayoutError({
      code: RetikzLayoutErrorCode.GeometryInvalid,
      message: `${prefix}${label} must be finite and non-negative`,
      details: { label, value },
    });
  }
};

/** 断言矩形坐标有限且宽高为有限非负数，否则抛出几何无效错误 */
const assertFiniteLayoutRect = (rect: BoundsRect, label: string): void => {
  if (!Number.isFinite(rect.x) || !Number.isFinite(rect.y)) {
    throw new RetikzLayoutError({
      code: RetikzLayoutErrorCode.GeometryInvalid,
      message: `${label} origin must be finite`,
      details: { label, x: rect.x, y: rect.y },
    });
  }

  assertFiniteNonNegative(rect.width, `${label} width`);
  assertFiniteNonNegative(rect.height, `${label} height`);
};

/**
 * 计算定位槽位自身参考支点在指定物理轴上相对槽位起点的偏移量
 * @description 命名锚点按 9 宫格比例乘以槽位尺寸，比例模式按 `[0, 1]` 分量乘以槽位尺寸，局部坐标模式直接返回坐标分量
 * @param self 槽位自身参考支点（命名锚点、比例或局部坐标）
 * @param axis 目标物理轴（`'x'` 或 `'y'`）
 * @param slotSize 当前物理轴上的槽位长度
 * @returns 支点相对槽位起点的物理偏移量
 * @throws {RetikzLayoutError} 当传入未识别的锚点名或支点对象模式时抛出 `RetikzLayoutErrorCode.GeometryInvalid`
 */
export const calculateLayoutSelfAxisOffset = (self: IRLayoutSelfPoint, axis: 'x' | 'y', slotSize: number): number => {
  if (typeof self === 'string') {
    if (!Object.hasOwn(NAMED_SELF_ANCHOR_FRACTIONS, self)) {
      throw new RetikzLayoutError({
        code: RetikzLayoutErrorCode.GeometryInvalid,
        message: `Unknown layout self anchor '${self}'`,
        details: { self },
      });
    }
    const fractions = NAMED_SELF_ANCHOR_FRACTIONS[self];
    return (axis === 'x' ? fractions[0] : fractions[1]) * slotSize;
  }
  const candidate: unknown = self;
  if (typeof candidate === 'object' && candidate !== null && 'kind' in candidate) {
    if (candidate.kind === LayoutSelfPointKind.Fraction) return (axis === 'x' ? self.x : self.y) * slotSize;
    if (candidate.kind === LayoutSelfPointKind.Position) return axis === 'x' ? self.x : self.y;
  }

  throw new RetikzLayoutError({
    code: RetikzLayoutErrorCode.GeometryInvalid,
    message: 'Invalid layout self point',
    details: { self },
  });
};

/**
 * 根据容器内容区域、目标点、自身参考支点与额外偏移计算定位槽位矩形
 * @description 将槽位自身的参考支点（命名锚点、归一化比例或局部坐标）对齐到内容区内的目标坐标并叠加物理偏移量，输出容器局部坐标系下的槽位边界
 * @param input 容器内容区域、目标点、自身参考支点、偏移量与槽位尺寸
 * @returns 容器局部坐标系下的定位槽位矩形
 * @throws {RetikzLayoutError} 当计算得到的原点坐标非有限或槽位宽高非有限非负时抛出 `RetikzLayoutErrorCode.GeometryInvalid`
 */
export const positionedLayoutSlotOf = (input: InputPositionedLayoutSlot): BoundsRect => {
  const selfOffsetX = calculateLayoutSelfAxisOffset(input.self, 'x', input.size.width);
  const selfOffsetY = calculateLayoutSelfAxisOffset(input.self, 'y', input.size.height);
  const rect: BoundsRect = {
    x: input.content.x + input.at.x + input.offset.x - selfOffsetX,
    y: input.content.y + input.at.y + input.offset.y - selfOffsetY,
    width: input.size.width,
    height: input.size.height,
  };
  assertFiniteLayoutRect(rect, 'Positioned layout slot');
  return rect;
};

/** 按作者声明的策略边界限制候选尺寸；固定尺寸策略直接返回固定值 */
const clampAuthoredSize = (value: number, policy: IRLayoutAxisSize): number => {
  if (policy.kind === LayoutAxisSizeKind.Fixed) return policy.value;
  const atLeastMinimum = Math.max(value, policy.min ?? 0);
  return policy.max === undefined ? atLeastMinimum : Math.min(atLeastMinimum, policy.max);
};

/** 从父级单轴提案中提取有限可用空间，固有尺寸提案返回 `undefined` */
const finiteAvailableOf = (proposal: LayoutAxisProposal): number | undefined => {
  switch (proposal.kind) {
    case 'exact':
      return proposal.value;
    case 'range':
      return proposal.max;
    default:
      return undefined;
  }
};

/**
 * 结合容器尺寸策略、子内容尺寸贡献与父布局提案求解容器在单条轴上的分配尺寸
 * @description 固定策略直接采用作者指定值；填充策略要求父提案提供有限可用空间并按作者上下限钳制；内容策略则依据父提案类型选取最小贡献、自然贡献或精确值，在应用作者上下限后与父级范围约束取交集钳制
 * @param input 轴方向、作者尺寸策略、父布局提案以及子内容的最小与自然尺寸贡献
 * @returns 容器在当前轴的最终分配尺寸，以及父提案提供的有限可用空间（若存在）
 * @throws {RetikzLayoutError} 当尺寸贡献非有限非负，或填充策略缺少有限父级空间时抛出 `RetikzLayoutErrorCode.GeometryInvalid`
 */
export const calculateLayoutAxisSize = (input: InputLayoutAxisSizeResolution): LayoutAxisSizeResolution => {
  assertFiniteNonNegative(input.minimumContribution, 'minimumContribution');
  assertFiniteNonNegative(input.naturalContribution, 'naturalContribution');
  const minimum = input.minimumContribution;
  const natural = input.naturalContribution;
  const finiteAvailable = finiteAvailableOf(input.proposal);

  if (input.policy.kind === LayoutAxisSizeKind.Fixed) {
    return {
      allocationSize: input.policy.value,
      ...(finiteAvailable === undefined ? {} : { finiteAvailable }),
    };
  }

  if (input.policy.kind === LayoutAxisSizeKind.Fill) {
    if (finiteAvailable === undefined) {
      throw new RetikzLayoutError({
        code: RetikzLayoutErrorCode.GeometryInvalid,
        message: `Layout fill requires a finite parent allocation on ${input.axis}`,
        details: { axis: input.axis, policy: input.policy.kind },
      });
    }

    return { allocationSize: clampAuthoredSize(finiteAvailable, input.policy), finiteAvailable };
  }

  let candidate = natural;
  if (input.proposal.kind === 'intrinsic') {
    candidate = input.proposal.mode === 'minimum' ? minimum : natural;
  } else if (input.proposal.kind === 'exact') {
    candidate = input.proposal.value;
  }

  let allocationSize = clampAuthoredSize(candidate, input.policy);
  if (input.proposal.kind === 'range') {
    const intersectionMin = Math.max(input.policy.min ?? 0, input.proposal.min);
    const intersectionMax = Math.min(input.policy.max ?? Number.MAX_VALUE, input.proposal.max ?? Number.MAX_VALUE);
    if (intersectionMin <= intersectionMax) {
      allocationSize = Math.min(Math.max(allocationSize, intersectionMin), intersectionMax);
    }
  }

  return {
    allocationSize,
    ...(finiteAvailable === undefined ? {} : { finiteAvailable }),
  };
};

/**
 * 从容器分配矩形中扣除四边内边距，得到内部内容区域矩形
 * @description 当内边距之和大于分配尺寸时，对应方向的宽高会被钳制为 `0`
 * @param allocation 容器的外部分配矩形
 * @param padding 容器的四边内边距
 * @returns 扣除内边距后的容器内容矩形
 * @throws {RetikzLayoutError} 当输入产生非有限坐标或无效尺寸时抛出 `RetikzLayoutErrorCode.GeometryInvalid`
 */
export const contentRectOf = (allocation: BoundsRect, padding: BoundsInsets): BoundsRect => {
  const rect: BoundsRect = {
    x: allocation.x + padding.left,
    y: allocation.y + padding.top,
    width: Math.max(0, allocation.width - padding.left - padding.right),
    height: Math.max(0, allocation.height - padding.top - padding.bottom),
  };
  assertFiniteLayoutRect(rect, 'Content rect');
  return rect;
};

/**
 * 按四边外边距向外扩展矩形，得到包含外边距的完整占用区域
 * @param rect 原始槽位矩形
 * @param margin 应用于四边的外边距
 * @returns 向外扩展后的矩形
 * @throws {RetikzLayoutError} 当输入产生非有限坐标或无效尺寸时抛出 `RetikzLayoutErrorCode.GeometryInvalid`
 */
export const outsetLayoutRect = (rect: BoundsRect, margin: BoundsInsets): BoundsRect => {
  const outset: BoundsRect = {
    x: rect.x - margin.left,
    y: rect.y - margin.top,
    width: rect.width + margin.left + margin.right,
    height: rect.height + margin.top + margin.bottom,
  };
  assertFiniteLayoutRect(outset, 'Outset rect');
  return outset;
};

/**
 * 在给定轴区间内按对齐方式计算子槽位的起始坐标
 * @description `LayoutAlignment.End` 与 `LayoutAlignmentWithBaseline.LastBaseline` 靠结束边对齐，`LayoutAlignment.Center` 居中对齐，其余对齐方式均从 `start` 开始放置
 * @param start 可用区间的起始坐标
 * @param availableSize 可用区间的总长度
 * @param slotSize 子槽位自身的长度
 * @param alignment 沿该轴采用的对齐方式
 * @returns 对齐后的子槽位起始坐标
 */
export const alignedSlotStart = (
  start: number,
  availableSize: number,
  slotSize: number,
  alignment: LayoutAlignmentWithBaseline,
): number =>
  alignment === LayoutAlignment.End || alignment === LayoutAlignmentWithBaseline.LastBaseline
    ? start + availableSize - slotSize
    : alignment === LayoutAlignment.Center
      ? start + (availableSize - slotSize) / 2
      : start;

/**
 * 提取矩形在指定物理轴上的起点坐标与长度
 * @param rect 目标矩形
 * @param axis 要读取的水平或垂直轴
 * @returns 该轴上的起点坐标与尺寸
 */
export const rectAxis = (rect: BoundsRect, axis: LayoutAlignmentGuideDimension): LayoutAxisSpan =>
  axis === 'x' ? { start: rect.x, size: rect.width } : { start: rect.y, size: rect.height };

/**
 * 计算将子项实际分配边界按指定对齐方式放入父槽位所需的单轴平移量
 * @param slot 父布局分配的目标槽位矩形
 * @param allocation 子项自身的局部分配边界
 * @param axis 要对齐的物理轴
 * @param alignment 沿该轴采用的对齐方式
 * @returns 需要施加在子项上的单轴平移偏移量
 */
export const alignAllocationInSlot = (
  slot: BoundsRect,
  allocation: BoundsRect,
  axis: LayoutAlignmentGuideDimension,
  alignment: LayoutAlignmentWithBaseline,
): number => {
  const slotAxis = rectAxis(slot, axis);
  const allocationAxis = rectAxis(allocation, axis);

  return alignedSlotStart(slotAxis.start, slotAxis.size, allocationAxis.size, alignment) - allocationAxis.start;
};
