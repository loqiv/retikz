import type { CompiledArrowEnd, PathCommand, PathPrimitive, ScenePrimitive } from '../../../../contract';
import type { StrokePrimitiveAppearance } from '../types';
import type { StrokeCommandFragment } from './interruption';

/** 路径含多子路径且存在端点箭头时按子路径拆分为多个 `PathPrimitive`，仅首尾挂箭头；单子路径或无箭头直接输出单个图元 */
export const splitSubPathsForEndpointArrows = (
  commands: Array<PathCommand>,
  appearance: StrokePrimitiveAppearance,
  endpointArrows: { arrowStart?: CompiledArrowEnd; arrowEnd?: CompiledArrowEnd },
): ScenePrimitive => {
  const hasArrows = !!endpointArrows.arrowStart || !!endpointArrows.arrowEnd;

  if (!hasArrows) return { type: 'path', commands, ...appearance, ...endpointArrows };

  // 记录每个子路径的起始命令索引（每个 move 开启新子路径）
  const subPathStarts: Array<number> = [];
  commands.forEach((command, index) => {
    if (command.kind === 'move') subPathStarts.push(index);
  });

  // 仅包含单个子路径时直接输出单个 PathPrimitive
  if (subPathStarts.length <= 1) {
    const primitive: PathPrimitive = {
      type: 'path',
      commands,
      ...appearance,
      ...endpointArrows,
    };
    return primitive;
  }

  // 多子路径且含端点箭头：仅首段挂起点箭头、末段挂终点箭头，中间段不挂箭头
  const subPathSlices: Array<Array<PathCommand>> = [];

  for (let s = 0; s < subPathStarts.length; s++) {
    const start = subPathStarts[s];
    const end = s + 1 < subPathStarts.length ? subPathStarts[s + 1] : commands.length;
    subPathSlices.push(commands.slice(start, end));
  }

  const hasFill = appearance.fill !== undefined && appearance.fill !== 'none';
  if (hasFill) {
    // 保留一次整体复合填充以维持 evenodd/nonzero 孔洞语义，拆分后的子路径仅承担描边与端点箭头；
    // GroupPrimitive 在 Scene 契约中不含 opacity 字段，因此整体 opacity 保留在各自图元上
    const {
      stroke: _stroke,
      strokeWidth: _strokeWidth,
      dashPattern: _dashPattern,
      dashOffset: _dashOffset,
      lineCap: _lineCap,
      lineJoin: _lineJoin,
      strokeOpacity: _strokeOpacity,
      ...fillAppearance
    } = appearance;
    const { fill: _fill, fillRule: _fillRule, fillOpacity: _fillOpacity, ...strokeAppearance } = appearance;
    const fillPrimitive: PathPrimitive = {
      type: 'path',
      commands,
      ...fillAppearance,
      stroke: 'none',
    };
    const strokePrimitives: Array<PathPrimitive> = subPathSlices.map((sub, i) => {
      const isFirst = i === 0;
      const isLast = i === subPathSlices.length - 1;

      return {
        type: 'path',
        commands: sub,
        ...strokeAppearance,
        fill: 'none',
        ...(isFirst && endpointArrows.arrowStart ? { arrowStart: endpointArrows.arrowStart } : {}),
        ...(isLast && endpointArrows.arrowEnd ? { arrowEnd: endpointArrows.arrowEnd } : {}),
      };
    });

    return {
      type: 'group',
      children: [fillPrimitive, ...strokePrimitives],
    };
  }

  const subPathPrimitives: Array<PathPrimitive> = subPathSlices.map((sub, i) => {
    const isFirst = i === 0;
    const isLast = i === subPathSlices.length - 1;

    return {
      type: 'path',
      commands: sub,
      ...appearance,
      ...(isFirst && endpointArrows.arrowStart ? { arrowStart: endpointArrows.arrowStart } : {}),
      ...(isLast && endpointArrows.arrowEnd ? { arrowEnd: endpointArrows.arrowEnd } : {}),
    };
  });

  const groupPrimitive: ScenePrimitive = {
    type: 'group',
    children: subPathPrimitives,
  };

  return groupPrimitive;
};

/** 将标签断线切分后的路径片段输出为场景图元，仅首尾片段附加端点箭头并按逻辑起点补偿虚线相位偏移 */
export const emitInterruptedPathFragments = (
  fragments: ReadonlyArray<StrokeCommandFragment>,
  appearance: StrokePrimitiveAppearance,
  endpointArrows: { arrowStart?: CompiledArrowEnd; arrowEnd?: CompiledArrowEnd },
): ScenePrimitive => {
  const pathPrimitives: Array<PathPrimitive> = fragments.map(fragment => {
    const dashOffset =
      appearance.dashPattern === undefined
        ? appearance.dashOffset
        : (appearance.dashOffset ?? 0) - fragment.logicalStart;
    return {
      type: 'path',
      commands: fragment.commands,
      ...appearance,
      ...(appearance.dashPattern !== undefined ? { dashOffset } : {}),
      ...(fragment.hasPathStart && endpointArrows.arrowStart !== undefined
        ? { arrowStart: endpointArrows.arrowStart }
        : {}),
      ...(fragment.hasPathEnd && endpointArrows.arrowEnd !== undefined ? { arrowEnd: endpointArrows.arrowEnd } : {}),
    };
  });
  return pathPrimitives.length === 1 ? pathPrimitives[0] : { type: 'group', children: pathPrimitives };
};
