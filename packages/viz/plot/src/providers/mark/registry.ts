import { PlotMark } from '../../schemas';
import { intervalMarkDefinition, linkMarkDefinition, pathMarkDefinition, pointMarkDefinition } from './features';
import type { AnyMarkDefinition } from './types';

/** 内置图元 lowering 行为注册表，按图元类型查表分发；Plot mark schema 仍保持静态单一真源 */
export const MARK_REGISTRY: Readonly<Record<PlotMark, AnyMarkDefinition>> = Object.freeze({
  [PlotMark.Point]: pointMarkDefinition,
  [PlotMark.Path]: pathMarkDefinition,
  [PlotMark.Link]: linkMarkDefinition,
  [PlotMark.Interval]: intervalMarkDefinition,
});
