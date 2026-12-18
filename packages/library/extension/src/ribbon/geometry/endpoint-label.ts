import type { InputPathBoundaryLabel } from '@retikz/core';
import { curve, vector2 } from '@retikz/math';

import { RetikzExtensionError, RetikzExtensionErrorCode } from '../../errors';
import type { CanonicalRibbonEndpoint } from '../resolve';
import type { RibbonEndpointGeometry } from './caps';
import { commandsToCurves } from './centerline';

/** 将端帽曲线投影至端面外向以生成紧贴端帽外缘的端点边界标签请求，未配置标签返回空数组。无法求得有限投影时抛出 `GeometryInvalid` 错误 */
export const endpointLabelInput = (
  endpoint: 'start' | 'end',
  config: CanonicalRibbonEndpoint,
  geometry: RibbonEndpointGeometry,
): Array<InputPathBoundaryLabel> => {
  if (config.label === undefined) return [];

  const { center, outward, commands } = geometry;
  // 零宽端帽也可用起点的投影定位标签。
  const first = commands[0];
  let support = first.kind === 'move' ? vector2.dot(first.to, outward) : -Infinity;
  for (const segment of commandsToCurves(commands, `${endpoint}.cap`)) {
    support = Math.max(support, curve.projectedRange(segment, outward).max);
  }
  const h = support - vector2.dot(center, outward);
  if (!Number.isFinite(h))
    throw new RetikzExtensionError({
      code: RetikzExtensionErrorCode.GeometryInvalid,
      message: `Ribbon ${endpoint}.label has no finite cap support.`,
      details: { endpoint, path: `${endpoint}.label` },
    });

  return [
    {
      label: config.label,
      point: [center[0] + h * outward[0], center[1] + h * outward[1]],
      outward,
      sourcePath: ['kindOptions', endpoint, 'label'],
    },
  ];
};
