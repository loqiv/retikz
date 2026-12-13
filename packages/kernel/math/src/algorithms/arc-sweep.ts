import { alignAngleSweep } from '../primitives';
import type { CurveSegment } from './curve';

/** 采样和弧长积分共用的扫角方向，未指定时按端点顺序确定 */
export const resolveArcSweep = ({
  startAngleDeg,
  endAngleDeg,
  counterClockwise,
}: Extract<CurveSegment, { kind: 'arc' | 'ellipseArc' }>) =>
  alignAngleSweep(startAngleDeg, endAngleDeg, counterClockwise ?? endAngleDeg < startAngleDeg);
