import type { IRPlotLinkMark, IRPlotPathMark } from '../../schemas';
import { PlotMark } from '../../schemas';
import { intervalMarkDefinition } from './interval';
import { pointMarkDefinition } from './point';
import type { AnyMarkDefinition, MarkDefinition } from './types';

/** 内置 path mark 纯领域 definition（字段收集归 `resolve/mark`，编译与 Core IR 下沉分别归 `pipeline/compile/mark` 与 `pipeline/lower/mark`） */
export const pathMarkDefinition: MarkDefinition<IRPlotPathMark> = { host: 'path' };

/** 内置 link mark 纯领域 definition（字段收集归 `resolve/mark`，编译与 Core IR 下沉分别归 `pipeline/compile/mark` 与 `pipeline/lower/mark`） */
export const linkMarkDefinition: MarkDefinition<IRPlotLinkMark> = { host: 'path' };

/** 内置图元行为注册表，按图元类型查表分发；Plot mark schema 仍保持静态单一真源 */
export const MARK_REGISTRY: Readonly<Record<PlotMark, AnyMarkDefinition>> = Object.freeze({
  [PlotMark.Point]: pointMarkDefinition,
  [PlotMark.Path]: pathMarkDefinition,
  [PlotMark.Link]: linkMarkDefinition,
  [PlotMark.Interval]: intervalMarkDefinition,
});
