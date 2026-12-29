import type { IRChild } from '@retikz/core';

import type { CoordinateFrame, MarkChannels } from '../../src/contract';
import { compileMark } from '../../src/pipeline/compile';
import type { CoreMarkLoweringContext } from '../../src/pipeline/lower';
import { lowerCompiledMark } from '../../src/pipeline/lower';
import type { InputMarkInstance } from '../../src/providers';
import type { CoordinateProjectionBinding, MarkPositionResolution } from '../../src/resolve';
import type { IRPlotMark } from '../../src/schemas';

/** 测试专用便捷封装：按真实两段链路先编译图元再下沉为 Core IR */
export const compileAndLowerMark = (
  operation: IRPlotMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels = {},
  context?: CoreMarkLoweringContext & {
    positions?: MarkPositionResolution;
    rowIndexOffset?: number;
    coordinateProjection?: CoordinateProjectionBinding;
  },
): IRChild | null => {
  const compiled = compileMark(operation, instances, frame, channels, {
    markIndex: context?.markIndex ?? 0,
    ...(context?.provenance?.context.plotId === undefined ? {} : { seriesIdPlotId: context.provenance.context.plotId }),
    ...(context?.positions === undefined ? {} : { positions: context.positions }),
    ...(context?.diagnostics === undefined ? {} : { diagnostics: context.diagnostics }),
    ...(context?.rowIndexOffset === undefined ? {} : { rowIndexOffset: context.rowIndexOffset }),
    ...(context?.coordinateProjection === undefined ? {} : { coordinateProjection: context.coordinateProjection }),
  });
  return compiled === null
    ? null
    : lowerCompiledMark(compiled, channels, {
        markIndex: context?.markIndex ?? 0,
        ...context,
        frame: context?.frame ?? frame,
      });
};
