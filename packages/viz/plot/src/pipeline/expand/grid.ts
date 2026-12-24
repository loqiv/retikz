import type { IRScope } from '@retikz/core';

import type { CoordinateFrame, CoordinateGridLoweringContext } from '../../contract';
import { isDimensionRole } from '../../contract';
import { hasCustomExtentAxisTicksForRole } from '../../resolve';

type InputFrameGridLowering = CoordinateGridLoweringContext &
  Readonly<{
    frame: CoordinateFrame;
    hasPlacementOverride?: boolean;
  }>;

/** 在已有坐标帧上直接下沉网格图层，避免重跑完整坐标帧解析；不支持或需回退完整解析时返回 undefined */
export const lowerFrameGridLayers = ({
  frame,
  gridGuides,
  provenance,
  guideRoleRangeOverrides,
  hasPlacementOverride = false,
  marks,
}: InputFrameGridLowering): Array<IRScope> | undefined => {
  if (gridGuides.length === 0) return [];
  if (hasPlacementOverride || frame.lowerGridLayers === undefined) return undefined;
  if (
    gridGuides.some(
      guide => isDimensionRole(guide.dimension) && hasCustomExtentAxisTicksForRole(marks, guide.dimension),
    )
  ) {
    return undefined;
  }

  return frame.lowerGridLayers({
    gridGuides,
    provenance,
    guideRoleRangeOverrides,
    marks,
  });
};
