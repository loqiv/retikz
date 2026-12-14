import type { InputPathBoundaryLabel } from '@retikz/core';
import { curve, vector2 } from '@retikz/math';

import { RetikzExtensionError, RetikzExtensionErrorCode } from '../../errors';
import type { CanonicalRibbonEndpoint } from '../resolve';
import type { RibbonEndpointGeometry } from './caps';
import { commandsToCurves } from './centerline';

/**
 * 根据端帽在端面外向上的最远突出位置生成端点边界标签的布局请求
 * @description 将端帽所有曲线段及起点投影到端面外向方向，找到最远边界位置作为标签锚点，确保标签紧贴端帽外缘而不会与端帽重叠
 * @param endpoint 当前处理的端点类型（`'start'` 或 `'end'`）
 * @param config 已补全默认值的端点配置
 * @param geometry 该端点已解析的端帽几何信息
 * @returns 边界标签请求数组；端点未配置标签时返回空数组
 * @throws 当无法从端帽几何计算出有限的外向边界投影时抛出 `RetikzExtensionError`
 */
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
