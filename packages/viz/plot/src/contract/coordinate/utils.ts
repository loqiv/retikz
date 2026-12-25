import { RetikzPlotError } from '../../error';
import { CoordinateConnection } from '../../schemas';
import { DimensionRole } from '../../shared';
import { buildContourCellGeometry, densifyCellContour } from './cell';
import type { CellGeometry, CoordinateCell, DistinctRolePair } from './cell';
import type { CellProjectionOptions, CoordinateFrame } from './types';

const toDistinctRolePair = (primary: DimensionRole, secondary: DimensionRole): DistinctRolePair | null => {
  if (primary === DimensionRole.X) return secondary === DimensionRole.X ? null : [DimensionRole.X, secondary];
  if (primary === DimensionRole.Y) return secondary === DimensionRole.Y ? null : [DimensionRole.Y, secondary];
  return secondary === DimensionRole.Z ? null : [DimensionRole.Z, secondary];
};

/**
 * 判断坐标帧是否支持正交单元投影
 * @description 坐标帧显式提供 `projectCell` 时返回 `true`；否则在未显式禁用 `supportsCellProjection: false` 且为具备 `projectMappedRoles` 的二维坐标帧时，启用默认多点采样多边形兜底
 * @param frame 待检查的运行时坐标帧
 * @returns 是否可通过 `projectCoordinateCell` 将 `CoordinateCell` 投影为 `CellGeometry`
 */
export const canProjectCell = (frame: CoordinateFrame): boolean =>
  frame.projectCell !== undefined ||
  (frame.supportsCellProjection !== false && frame.roles.length === 2 && frame.projectMappedRoles !== undefined);

/**
 * 将正交单元投影为 Core 节点几何描述
 * @description 优先调用坐标帧自带的闭式或自定义 `projectCell`；未提供时，对满足 `canProjectCell` 的二维坐标帧使用 `densifyCellContour` 按四边采样生成闭合 `contour` 多边形（`connection: 'straight'` 直连四角并透传 `cornerRadius`，`connection: 'coordinate'` 按 `DEFAULT_CURVE_SAMPLES` 沿边采样并在逻辑角点按折线弧长退让生成圆角）
 * @param frame 当前运行时坐标帧
 * @param cell 角色输出空间中的正交单元
 * @param options 可选的连接模式、坐标系投影覆盖与圆角参数
 * @returns 投影后的 Core 节点几何描述；单元退化或不可渲染时返回 `null`
 * @throws {RetikzPlotError} 当坐标帧不支持单元投影、`cell` 缺少所需角色区间，或自定义投影回调抛错时抛出
 */
export const projectCoordinateCell = (
  frame: CoordinateFrame,
  cell: CoordinateCell,
  options?: CellProjectionOptions,
): CellGeometry | null => {
  if (frame.projectCell !== undefined) {
    try {
      return frame.projectCell(cell, options);
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;
      throw new RetikzPlotError(`plot: coordinate "${frame.type}" projectCell failed`, { cause });
    }
  }

  if (!canProjectCell(frame) || frame.projectMappedRoles === undefined) {
    throw new RetikzPlotError(`plot: coordinate "${frame.type}" does not support cell projection`);
  }

  const isStraight = options?.connection === CoordinateConnection.Straight;
  const cornerRadius = options?.cornerRadius;
  const rolePair = toDistinctRolePair(frame.roles[0], frame.roles[1]);
  if (rolePair === null) {
    throw new RetikzPlotError(`plot: coordinate "${frame.type}" cell projection requires two distinct roles`);
  }

  try {
    const points = densifyCellContour(
      cell,
      (primary, secondary) => frame.projectMappedRoles?.([primary, secondary]) ?? null,
      {
        curvedPrimary: !isStraight,
        curvedSecondary: !isStraight,
        roles: rolePair,
        ...(isStraight || cornerRadius === undefined ? {} : { cornerRadius }),
      },
    );
    return buildContourCellGeometry(points, isStraight ? cornerRadius : undefined);
  } catch (cause) {
    if (cause instanceof RetikzPlotError) throw cause;
    throw new RetikzPlotError(`plot: coordinate "${frame.type}" projectMappedRoles failed`, { cause });
  }
};
