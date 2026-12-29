import type { CoordinateFrame, MarkChannels } from '../../../contract';
import type { InputMarkInstance } from '../../../providers';
import type { IRPlotMark } from '../../../schemas';
import { PlotMark } from '../../../schemas';
import { compileIntervalMark } from './interval';
import { compileLinkMark } from './link';
import { compilePathMark } from './path';
import { compilePointMark } from './point';
import type { CompiledMark, MarkCompileContext } from './types';

export { compileIntervalMark } from './interval';
export { assertLinkMarkDeclaration, compileLinkMark } from './link';
export { compilePathMark, evaluateMarkPaint } from './path';
export { expandStepVertices2D, pointsToCompiledPathCurve } from './path-curve';
export { compilePointMark } from './point';
export type {
  CommandPathCurve,
  CompiledIntervalItem,
  CompiledIntervalMark,
  CompiledLinkCommandsItem,
  CompiledLinkEndpoint,
  CompiledLinkEndpointsItem,
  CompiledLinkMark,
  CompiledLinkStepsItem,
  CompiledMark,
  CompiledPathAnchorPoint,
  CompiledPathCurve,
  CompiledPathMark,
  CompiledPathSegment,
  CompiledPathSeriesGroup,
  CompiledPointItem,
  CompiledPointMark,
  MarkCompileContext,
  SmoothPathCurve,
} from './types';
export { formatUnsupportedMarkMessage } from './types';

/** 将封闭内置图元操作与数据实例编译为纯领域 `CompiledMark` 产物；无可绘制图元时返回 `null` */
export const compileMark = (
  operation: IRPlotMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels = {},
  context?: MarkCompileContext,
): CompiledMark | null => {
  switch (operation.type) {
    case PlotMark.Point:
      return compilePointMark(operation, instances, frame, context);
    case PlotMark.Path:
      return compilePathMark(operation, instances, frame, channels, context);
    case PlotMark.Interval:
      return compileIntervalMark(operation, instances, frame, channels, context);
    case PlotMark.Link:
      return compileLinkMark(operation, instances, frame, context);
  }
};
