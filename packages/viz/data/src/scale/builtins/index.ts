import type { ScaleDefinition } from '../contract';
import {
  linearDefinition,
  logDefinition,
  powDefinition,
  radialDefinition,
  sqrtDefinition,
  symlogDefinition,
  timeDefinition,
} from './continuous';
import {
  bandDefinition,
  ordinalDefinition,
  pointDefinition,
  quantileDefinition,
  quantizeDefinition,
  thresholdDefinition,
} from './discrete';
import { divergingDefinition, sequentialDefinition } from './gradient';

/** 所有内置映射与自定义映射进入同一注册路径 */
export const BUILTIN_SCALES: ReadonlyArray<ScaleDefinition> = [
  linearDefinition,
  logDefinition,
  powDefinition,
  sqrtDefinition,
  symlogDefinition,
  radialDefinition,
  timeDefinition,
  ordinalDefinition,
  bandDefinition,
  pointDefinition,
  quantizeDefinition,
  quantileDefinition,
  thresholdDefinition,
  sequentialDefinition,
  divergingDefinition,
];
