import { FieldMeasurementType } from '@retikz/data';

import type { PositionScalePolicy } from '../../contract';

/** 内置位置比例尺的几何连续性、基线与刻度消费策略 */
export const POSITION_SCALE_POLICIES: Readonly<Partial<Record<string, PositionScalePolicy>>> = {
  linear: { continuity: 'continuous', allowsBaseline: true },
  log: { continuity: 'continuous', allowsBaseline: false },
  pow: { continuity: 'continuous', allowsBaseline: false },
  sqrt: { continuity: 'continuous', allowsBaseline: false },
  symlog: { continuity: 'continuous', allowsBaseline: false },
  radial: { continuity: 'continuous', allowsBaseline: true, padding: 'radial' },
  time: { continuity: 'continuous', allowsBaseline: true, tickKind: FieldMeasurementType.Temporal },
  band: { continuity: 'discrete', allowsBaseline: true },
  point: { continuity: 'discrete', allowsBaseline: true },
};
