import type {
  CompositeLayoutRequest,
  CompositeLayoutResult,
  LayoutAxisProposal,
  LayoutIntrinsicMode,
  LayoutProposal,
} from '@retikz/core';
import { BuiltinLayoutAlignmentGuideName, LayoutAlignmentGuideDimension, LayoutAxisProposalKind } from '@retikz/core';
import type { BoundsInsets } from '@retikz/math';

import type { ItemGeometry } from '../_layout/group';
import { RetikzLayoutError, RetikzLayoutErrorCode } from '../errors';
import type { LayoutAlignmentWithBaseline } from './constants';
import { LayoutAxisSizeKind } from './constants';
import { compensatedLayoutSum, layoutEpsilon } from './distribution';
import type { InputLayoutAxisSizeResolution } from './geometry';
import { calculateLayoutAxisSize } from './geometry';
import type { LayoutEvaluationContext, SelectedItem } from './layout-session';
import { selectItem } from './layout-session';
import type { IRLayoutAxisSize } from './schema';

type LayoutContributionResult = Extract<CompositeLayoutResult<never>, { kind: 'contribution' }>;

/** 创建单轴固有尺寸提案 */
export const intrinsicAxisProposal = (mode: LayoutIntrinsicMode): LayoutAxisProposal => ({
  kind: LayoutAxisProposalKind.Intrinsic,
  mode,
});

/** 创建单轴精确尺寸提案 */
export const exactAxisProposal = (value: number): LayoutAxisProposal => ({
  kind: LayoutAxisProposalKind.Exact,
  value,
});

/** 创建下限为 `0`、上限为指定值的单轴范围提案 */
export const boundedAxisProposal = (max: number): LayoutAxisProposal => ({
  kind: LayoutAxisProposalKind.Range,
  min: 0,
  max,
});

/** 对指定来源索引的直接子项执行局部布局并返回几何，失败时提升错误 */
export const requireSourceChildProbe = (
  context: LayoutEvaluationContext,
  sourceIndex: number,
  proposal: LayoutProposal,
): SelectedItem => selectItem(context.context, context.children[sourceIndex], proposal);

/** 计算测量子内容前即可确定的指定轴内容区有限上限（扣除内边距且不小于 `0`），无法提前确定时返回 `undefined` */
export const finiteAxisContentLimitOf = (
  size: { x: IRLayoutAxisSize; y: IRLayoutAxisSize },
  axis: LayoutAlignmentGuideDimension,
  proposal: LayoutAxisProposal,
  padding: BoundsInsets,
): number | undefined => {
  const policy = size[axis];
  let allocation: number | undefined;
  if (policy.kind === LayoutAxisSizeKind.Fixed) {
    allocation = policy.value;
  } else if (policy.kind === LayoutAxisSizeKind.Fill || proposal.kind === LayoutAxisProposalKind.Exact) {
    allocation = calculateLayoutAxisSize({
      axis,
      policy,
      proposal,
      minimumContribution: 0,
      naturalContribution: 0,
    }).allocationSize;
  } else if (proposal.kind === LayoutAxisProposalKind.Range && proposal.max !== undefined) {
    allocation = calculateLayoutAxisSize({
      axis,
      policy,
      proposal: exactAxisProposal(proposal.max),
      minimumContribution: 0,
      naturalContribution: 0,
    }).allocationSize;
  }

  if (allocation === undefined) return undefined;

  const paddingSize =
    axis === 'x'
      ? compensatedLayoutSum([padding.left, padding.right])
      : compensatedLayoutSum([padding.top, padding.bottom]);

  return Math.max(0, allocation - paddingSize);
};

/** 查找子项在指定轴上的对齐参考线局部坐标，缺失时首基线退回分配起点、末基线退回分配终点并标记 `real: false` */
export const findAlignmentGuidePosition = (
  result: ItemGeometry,
  dimension: LayoutAlignmentGuideDimension,
  name: BuiltinLayoutAlignmentGuideName,
): { position: number; real: boolean } => {
  const guide = result.alignmentGuides?.find(value => value.dimension === dimension && value.name === name);
  if (guide !== undefined) return { position: guide.position, real: true };

  const start = dimension === 'x' ? result.allocationBounds.x : result.allocationBounds.y;
  const size = dimension === 'x' ? result.allocationBounds.width : result.allocationBounds.height;

  return {
    position: name === BuiltinLayoutAlignmentGuideName.FirstBaseline ? start : start + size,
    real: false,
  };
};

/** 读取子项对齐参考线相对自身槽位起点的偏移量并钳制在槽位内，缺失时首基线返回 `0`、末基线返回槽位尺寸且 `real: false` */
export const structuralGuideOffsetOf = (
  result: ItemGeometry,
  axis: LayoutAlignmentGuideDimension,
  name: BuiltinLayoutAlignmentGuideName,
): { offset: number; real: boolean } => {
  const guide = result.alignmentGuides?.find(value => value.dimension === axis && value.name === name);
  const slotSize = axis === 'x' ? result.slotSize.width : result.slotSize.height;
  if (guide === undefined) {
    return { offset: name === BuiltinLayoutAlignmentGuideName.FirstBaseline ? 0 : slotSize, real: false };
  }

  const start = axis === 'x' ? result.allocationBounds.x : result.allocationBounds.y;

  return {
    offset: Math.min(Math.max(guide.position - start, 0), slotSize),
    real: true,
  };
};

/** 计算放置后纵轴对齐参考线坐标所需的最小子项信息 */
type PlacedGuideTarget = { result: ItemGeometry; translation: { y: number } };

/** 计算子项应用垂直平移后的纵轴对齐参考线在容器坐标系中的位置与 `real` 标记 */
export const placedGuideCoordinate = (
  placed: PlacedGuideTarget,
  name: BuiltinLayoutAlignmentGuideName,
): { coordinate: number; real: boolean } => {
  const found = findAlignmentGuidePosition(placed.result, LayoutAlignmentGuideDimension.Y, name);

  return { coordinate: found.position + placed.translation.y, real: found.real };
};

/** 从已定位子项列表中解析容器对外暴露的纵轴基线坐标。显式基线参与项须对齐到容差内，否则抛出 `PipelineInvariant` 错误；无参与项时取首个真实基线或首项边缘 */
export const calculateOutgoingPlacedGuide = (
  traversal: ReadonlyArray<PlacedGuideTarget & { sourceIndex: number; alignment: LayoutAlignmentWithBaseline }>,
  name: BuiltinLayoutAlignmentGuideName,
  layout: 'flex' | 'grid' | 'track',
): number => {
  const participants = traversal
    .filter(placed => placed.alignment === name)
    .sort((first, second) => first.sourceIndex - second.sourceIndex);
  if (participants.length > 0) {
    const candidates = participants.map(placed => ({ placed, ...placedGuideCoordinate(placed, name) }));
    const canonical = candidates.find(candidate => candidate.real) ?? candidates[0];

    for (const candidate of candidates) {
      if (
        Math.abs(candidate.coordinate - canonical.coordinate) >
        layoutEpsilon(candidate.coordinate, canonical.coordinate)
      ) {
        const label = layout === 'flex' ? 'FlexLayout' : layout === 'grid' ? 'GridLayout' : 'TrackLayout';
        throw new RetikzLayoutError({
          code: RetikzLayoutErrorCode.PipelineInvariant,
          message: `${label} ${name} participants did not resolve to one aligned coordinate`,
          details: { layout, name, phase: 'alignment' },
        });
      }
    }

    return canonical.coordinate;
  }

  const real = traversal.map(placed => placedGuideCoordinate(placed, name)).find(candidate => candidate.real);
  return real !== undefined ? real.coordinate : placedGuideCoordinate(traversal[0], name).coordinate;
};

/** 对指定来源索引的子项请求单轴测量，失败时通过上下文提升错误 */
export const requireAxisMeasurement = (
  context: LayoutEvaluationContext,
  index: number,
  proposal: LayoutProposal,
  axis: LayoutAlignmentGuideDimension,
) => {
  const probe = context.context.tryMeasureChild(context.children[index], proposal, axis);
  if (probe.kind === 'failed') return context.context.raise(probe.failure);
  return probe;
};

/** 在不测量子内容的前提下尝试直接求解容器单轴分配尺寸，内容驱动且非精确提案时返回 `undefined` */
export const tryCalculateKnownLayoutAxisSize = (
  input: Omit<InputLayoutAxisSizeResolution, 'minimumContribution' | 'naturalContribution'>,
): number | undefined => {
  if (input.policy.kind === 'content' && input.proposal.kind !== 'exact') return undefined;
  return calculateLayoutAxisSize({ ...input, minimumContribution: 0, naturalContribution: 0 }).allocationSize;
};

/** 根据当前请求的求值轴，将已求得的宽高封装为单轴或双轴尺寸贡献结果 */
export const createLayoutContributionResult = (
  evaluation: CompositeLayoutRequest,
  width: number,
  height: number,
): LayoutContributionResult => ({
  kind: 'contribution',
  contribution:
    evaluation.kind === 'contribution' && evaluation.axis === 'x'
      ? { axis: 'x', width }
      : evaluation.kind === 'contribution' && evaluation.axis === 'y'
        ? { axis: 'y', height }
        : { axis: 'both', width, height },
});

/** 在尺寸贡献求值阶段，若请求轴尺寸可脱离内容直接确定则提前返回贡献结果，否则返回 `undefined` */
export const tryCalculateKnownLayoutContribution = (
  context: Pick<LayoutEvaluationContext, 'evaluation' | 'proposal'>,
  size: { x: IRLayoutAxisSize; y: IRLayoutAxisSize },
): LayoutContributionResult | undefined => {
  if (context.evaluation.kind !== 'contribution') return undefined;
  const axis = context.evaluation.axis;
  const width =
    axis === 'y'
      ? undefined
      : tryCalculateKnownLayoutAxisSize({ axis: 'x', policy: size.x, proposal: context.proposal.x });
  const height =
    axis === 'x'
      ? undefined
      : tryCalculateKnownLayoutAxisSize({ axis: 'y', policy: size.y, proposal: context.proposal.y });
  if (axis === 'x' && width !== undefined) return { kind: 'contribution', contribution: { axis, width } };
  if (axis === 'y' && height !== undefined) return { kind: 'contribution', contribution: { axis, height } };
  if (axis === 'both' && width !== undefined && height !== undefined)
    return { kind: 'contribution', contribution: { axis, width, height } };
  return undefined;
};

/** 读取已验证的单轴尺寸，其他轴不参与当前求解 */
export const measureLayoutAxis = (
  context: LayoutEvaluationContext,
  sourceIndex: number,
  proposal: LayoutProposal,
  axis: LayoutAlignmentGuideDimension,
): number => {
  const { result } = requireAxisMeasurement(context, sourceIndex, proposal, axis);
  return result.axis === 'x' ? result.width : result.height;
};

/** 按本次请求的轴返回对应尺寸 */
export const singleAxisContribution = (
  axis: LayoutAlignmentGuideDimension,
  size: number,
): LayoutContributionResult => ({
  kind: 'contribution',
  contribution: axis === 'x' ? { axis, width: size } : { axis, height: size },
});
