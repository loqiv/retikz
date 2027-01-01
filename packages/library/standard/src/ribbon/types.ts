import type { IRPathStyle } from '@retikz/core';
import type { Position, Vector2 } from '@retikz/math';
import type { output as ZodOutput } from 'zod';

import type { RibbonWidthInterpolation } from './constants';
import type {
  RibbonCapSchema,
  RibbonLabelSchema,
  RibbonSchema,
  RibbonStartSchema,
  RibbonWidthStopSchema,
} from './schema';

export type ParsedRibbon = ZodOutput<typeof RibbonSchema>;

export type RibbonLabel = ZodOutput<typeof RibbonLabelSchema>;

export type RibbonCap = Exclude<ZodOutput<typeof RibbonCapSchema>, string>;

export type EndKey = 'start' | 'end';

type ParsedStartObject = Exclude<ZodOutput<typeof RibbonStartSchema>, Position>;

/** 已展开端面简写的截口约束 */
export type RibbonEnd = {
  direction: ParsedStartObject['direction'];
  cap: RibbonCap;
  shorthand: boolean;
  tuple: boolean;
};

/** 确定入段曲线所需的最小参数 */
export type RibbonConnection =
  | { kind: 'line' | 'arc' }
  | { kind: 'smooth' | 's-curve'; tension: number }
  | { kind: 'chord'; tension: number; tensionSource?: 'global' | 'local'; focus: Position };

/** 已展开坐标及切线简写的骨架关键点 */
export type RibbonKnot = {
  position: Position;
  tangent?: Vector2;
  width?: number;
};

/** 供几何阶段消费的骨架约束 */
export type CanonicalRibbon = Pick<ParsedRibbon, 'align' | 'crossSection' | 'strokeSides' | 'rotate'> & {
  widthStops?: Array<ZodOutput<typeof RibbonWidthStopSchema>>;
  widthInterpolation: RibbonWidthInterpolation;
  style: IRPathStyle & Required<Pick<IRPathStyle, 'fill' | 'stroke'>>;
  scale?: Exclude<ParsedRibbon['scale'], number>;
  points: Array<RibbonKnot>;
  connections: Array<RibbonConnection>;
  start: RibbonEnd;
  end: RibbonEnd;
};
