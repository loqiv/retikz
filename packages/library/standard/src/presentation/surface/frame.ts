import { LayoutAxisProposalKind } from '@retikz/core';
import type { IRClip, IRPath, LayoutAxisProposal, LayoutProposal, CanonicalSpacingScale } from '@retikz/core';
import { LayoutOverflow } from '@retikz/layout';
import type { BoundsInsets, BoundsRect } from '@retikz/math';

import { RetikzStandardError, RetikzStandardErrorCode, roundedRectClip, roundedRectPath } from '../../_shared';
import { resolveSurfaceFrame } from './resolve';
import type { CanonicalSurfaceFrame, InputSurfaceFrame } from './resolve';

/** 承托面板布局计算使用的物理坐标轴 */
type SurfaceAxis = 'x' | 'y';

/** 面板外框定位结果：包含外框占位边界、内容平移以及可选背景、边框与裁剪路径 */
export type SurfaceFrame = Readonly<{
  /** 原点位于左上角的面板外框最终分配边界 */
  allocationBounds: Readonly<BoundsRect>;
  /** 将已选内容原点对齐至内边距内容区所需的二维平移量 */
  translation: Readonly<{ x: number; y: number }>;
  /** 可选的背景圆角矩形路径，仅在配置 `background` 时产出 */
  background?: IRPath;
  /** 可选的边框圆角矩形路径，仅在配置 `border` 时产出 */
  border?: IRPath;
  /** 可选的圆角矩形裁剪区，仅在 `overflow` 为 `'clip'` 时产出 */
  clip?: IRClip;
}>;

/** 计算承托面板在指定坐标轴上的两侧内边距之和 */
export const axisPadding = (padding: BoundsInsets, axis: SurfaceAxis): number =>
  axis === 'x' ? padding.left + padding.right : padding.top + padding.bottom;

/** 从父级单轴布局提案中扣除面板内边距换算为子内容提案；精确提案或范围上限小于内边距时抛出 `PipelineInvariant` 错误 */
const childAxisProposal = (proposal: LayoutAxisProposal, padding: number, axis: SurfaceAxis): LayoutAxisProposal => {
  if (proposal.kind === LayoutAxisProposalKind.Intrinsic) return proposal;

  if (proposal.kind === LayoutAxisProposalKind.Exact) {
    if (proposal.value < padding) {
      throw new RetikzStandardError({
        code: RetikzStandardErrorCode.PipelineInvariant,
        message: `standard.surface ${axis} exact proposal cannot fit Surface padding`,
        details: { axis, padding, proposal: proposal.value },
      });
    }

    return { kind: LayoutAxisProposalKind.Exact, value: proposal.value - padding };
  }

  if (proposal.max !== undefined && proposal.max < padding) {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.PipelineInvariant,
      message: `standard.surface ${axis} range proposal cannot fit Surface padding`,
      details: { axis, padding, proposalMax: proposal.max },
    });
  }

  return {
    kind: LayoutAxisProposalKind.Range,
    min: Math.max(0, proposal.min - padding),
    ...(proposal.max === undefined ? {} : { max: proposal.max - padding }),
  };
};

/** 将面板收到的二维布局提案扣除四边内边距，生成传给唯一子内容的布局提案 */
export const childProposal = (padding: BoundsInsets, proposal: LayoutProposal): LayoutProposal => ({
  x: childAxisProposal(proposal.x, axisPadding(padding, 'x'), 'x'),
  y: childAxisProposal(proposal.y, axisPadding(padding, 'y'), 'y'),
});

/** 根据单轴布局提案与子内容槽位尺寸计算面板最终的外边界尺寸 */
export const surfaceAxisSize = (proposal: LayoutAxisProposal, childSlotSize: number, padding: number): number =>
  proposal.kind === LayoutAxisProposalKind.Exact ? proposal.value : childSlotSize + padding;

/**
 * 从父提案扣除内边距，得到内容提案
 * @param frame 面板盒模型与装饰配置（仅读取内边距参与扣减）
 * @param proposal 外框的双轴约束
 * @returns 扣除内边距后的双轴约束
 * @throws 当精确尺寸或上限不能容纳内边距时抛出面板错误
 */
export const calculateSurfaceContentProposal = (
  frame: InputSurfaceFrame,
  proposal: LayoutProposal,
  spacing?: CanonicalSpacingScale,
): LayoutProposal => childProposal(resolveSurfaceFrame(frame, spacing).padding, proposal);

/** 仅依赖已选内容的原点与槽尺寸，溢出不反向放大外框 */
export const positionSurfaceContent = (
  surface: CanonicalSurfaceFrame & Pick<InputSurfaceFrame, 'background' | 'border'>,
  proposal: LayoutProposal,
  origin: Pick<BoundsRect, 'x' | 'y'>,
  slot: Readonly<{ width: number; height: number }>,
): SurfaceFrame => {
  const width = surfaceAxisSize(proposal.x, slot.width, axisPadding(surface.padding, 'x'));
  const height = surfaceAxisSize(proposal.y, slot.height, axisPadding(surface.padding, 'y'));
  const radius = Math.min(surface.cornerRadius, width / 2, height / 2);
  const { background, border } = surface;
  return {
    allocationBounds: { x: 0, y: 0, width, height },
    translation: { x: surface.padding.left - origin.x, y: surface.padding.top - origin.y },
    ...(background === undefined
      ? {}
      : {
          background: roundedRectPath(width, height, radius, {
            zIndex: -1,
            style: {
              fill: background.fill,
              ...(background.opacity === undefined ? {} : { opacity: background.opacity }),
              stroke: 'none',
            },
          }),
        }),
    ...(border === undefined
      ? {}
      : { border: roundedRectPath(width, height, radius, { zIndex: 1, style: { ...border, fill: 'none' } }) }),
    ...(surface.overflow === LayoutOverflow.Clip ? { clip: roundedRectClip(width, height, radius) } : {}),
  };
};

/**
 * 由内容的局部占位与槽尺寸求外框，不查询子项或生成图元
 * @param frame 面板盒模型与装饰
 * @param proposal 外框提案，不是已扣除内边距的内容提案
 * @param content 已选内容的实际占位及其槽尺寸
 * @returns 原点在左上角的外框、内容平移以及可选装饰声明
 * @throws 当精确提案或范围上限小于面板内边距时抛出 `RetikzStandardError`（错误码 `PipelineInvariant`）
 */
export const layoutSurfaceFrame = (
  frame: InputSurfaceFrame,
  proposal: LayoutProposal,
  content: Readonly<{ allocationBounds: Readonly<BoundsRect>; slotSize: Readonly<{ width: number; height: number }> }>,
  spacing?: CanonicalSpacingScale,
): SurfaceFrame => {
  const resolved = resolveSurfaceFrame(frame, spacing);
  childProposal(resolved.padding, proposal);
  return positionSurfaceContent({ ...frame, ...resolved }, proposal, content.allocationBounds, content.slotSize);
};
