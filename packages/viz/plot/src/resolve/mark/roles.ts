import type { DataRecord } from '@retikz/data';
import type { Position } from '@retikz/math';

import type { CoordinateFrame } from '../../contract';
import { coordinateRoleNames } from '../../contract';
import { RetikzPlotError } from '../../error';
import {
  getIntervalExtentBound,
  getPositionForRole,
  mapMarkRoles,
  mapPositionInput,
  readRoleValues,
} from '../../providers';
import type { IRPlotMark } from '../../schemas';
import { PlotMark } from '../../schemas';
import { resolvePathBaseline } from './path';

/** 校验行绑定图元中声明的静态位置常量（`{ value }`）、范围比例（`{ fraction }`）、路径基线及区间固定端点均可映射到有限坐标；静态配置非法时抛出错误 */
export const assertFixedRolesMapped = (mark: IRPlotMark, frame: CoordinateFrame): void => {
  if (mark.type === PlotMark.Path) {
    const baseline = resolvePathBaseline(mark);
    if (baseline !== undefined && !('field' in baseline.binding)) {
      const scale = frame.roles[baseline.role]?.scale;
      if (scale !== undefined && !Number.isFinite(mapPositionInput(baseline.binding, scale, undefined))) {
        throw new RetikzPlotError(
          `Mark "${mark.id ?? mark.type}" fixed baseline role "encodings.baseline.${baseline.role}" cannot be mapped`,
        );
      }
    }
  }

  for (const role of coordinateRoleNames(frame.roles)) {
    const scale = frame.roles[role]?.scale;
    if (scale === undefined) continue;
    const extent = mark.type === PlotMark.Interval ? getIntervalExtentBound(mark, role) : undefined;
    if (extent === undefined) {
      const input = getPositionForRole(mark, role);
      if (input !== undefined && !('field' in input)) {
        const mapped = mapPositionInput(input, scale, undefined);
        if (!Number.isFinite(mapped)) {
          throw new RetikzPlotError(`Mark "${mark.id ?? mark.type}" fixed position role "${role}" cannot be mapped`);
        }
      }
      continue;
    }

    for (const endpoint of ['from', 'to'] as const) {
      const endpointInput = extent[endpoint];
      if ('field' in endpointInput) continue;
      const mapped = mapPositionInput(endpointInput, scale, undefined);
      if (!Number.isFinite(mapped)) {
        throw new RetikzPlotError(
          `Mark "${mark.id ?? mark.type}" fixed interval bound "${role}.${endpoint}" cannot be mapped`,
        );
      }
    }
  }
};

/** 按坐标系位置角色将单行图元位置投影为屏幕锚点坐标；无法投影时返回 `null` */
export const projectRoleAnchor = (
  mark: IRPlotMark,
  row: DataRecord | undefined,
  frame: CoordinateFrame,
): Position | null => {
  const mapped = mapMarkRoles(mark, readRoleValues(mark, row, frame), frame);
  return mapped === null ? null : frame.projectPoint(mapped);
};
