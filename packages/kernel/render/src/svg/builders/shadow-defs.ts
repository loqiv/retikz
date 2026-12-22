import type { IRDropShadow } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';
import { mergeBoundsRects } from '@retikz/math';

import { DEFAULT_SHADOW_COLOR } from '../../_shared';
import type { SvgNode } from '../types';
import { compact } from '../utils';

/** 将 shadow key 编码为稳定的 8 位十六进制 hash */
const hashKey = (key: string): string => {
  let h = 5381;

  for (let i = 0; i < key.length; i++) {
    h = ((h << 5) + h + key.charCodeAt(i)) | 0;
  }

  return (h >>> 0).toString(16).padStart(8, '0');
};

/** 按固定字段顺序将 `IRDropShadow` 序列化为稳定的去重 key，与对象属性声明顺序无关 */
const stableShadowKey = (s: IRDropShadow): string => {
  const parts: Array<string> = [];

  for (const field of ['offsetX', 'offsetY', 'blur', 'color', 'opacity'] as const) {
    const value = s[field];
    if (value !== undefined) parts.push(`${field}=${value}`);
  }

  return parts.join('|');
};

/** IRDropShadow → 短 hash（嵌入 SVG filter id 用） */
export const shadowHash = (shadow: IRDropShadow): string => hashKey(stableShadowKey(shadow));

/** 以 shadow 的位移 + 模糊半径外扩 filter region，避免大档位投影被 viewBox 边缘裁掉 */
const shadowRegion = (s: IRDropShadow, region: BoundsRect): BoundsRect => {
  const dx = s.offsetX ?? 0;
  const dy = s.offsetY ?? 0;
  const blur = s.blur ?? 0;
  const left = blur + Math.max(0, -dx);
  const right = blur + Math.max(0, dx);
  const top = blur + Math.max(0, -dy);
  const bottom = blur + Math.max(0, dy);

  return {
    x: region.x - left,
    y: region.y - top,
    width: region.width + left + right,
    height: region.height + top + bottom,
  };
};

/** SVG feDropShadow 使用 Gaussian stdDeviation，内部保持单点映射便于后续校准 */
const svgShadowStdDeviation = (s: IRDropShadow): number => (s.blur ?? 0) / 2;

/** 局部绘制边界已包含描边和投影，另保留外扩的画布范围以覆盖退化直线等图元。 */
export const buildShadowDefinition = (
  shadow: IRDropShadow,
  id: string,
  region: BoundsRect,
  local: BoundsRect | undefined,
): SvgNode => {
  const viewport = shadowRegion(shadow, region);
  const expanded = mergeBoundsRects(viewport, local) ?? viewport;
  return {
    tag: 'filter',
    attrs: {
      id,
      filterUnits: 'userSpaceOnUse',
      x: expanded.x,
      y: expanded.y,
      width: expanded.width,
      height: expanded.height,
    },
    children: [
      {
        tag: 'feDropShadow',
        attrs: compact({
          dx: shadow.offsetX,
          dy: shadow.offsetY,
          stdDeviation: svgShadowStdDeviation(shadow),
          'flood-color': shadow.color ?? DEFAULT_SHADOW_COLOR,
          'flood-opacity': shadow.opacity,
        }),
      },
    ],
  };
};
