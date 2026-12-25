import { expandBoundsForShadow } from '@retikz/core';
import type { CanonicalDropShadow } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';
import { boundsToRect, mergeBoundsRects, rectToBounds } from '@retikz/math';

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

/** 按固定字段顺序将 `CanonicalDropShadow` 序列化为稳定的去重 key，与对象属性声明顺序无关 */
const stableShadowKey = (s: CanonicalDropShadow): string => {
  const parts: Array<string> = [];

  for (const field of ['offsetX', 'offsetY', 'blur', 'color', 'opacity'] as const) {
    const value = s[field];
    if (value !== undefined) parts.push(`${field}=${value}`);
  }

  return parts.join('|');
};

/** CanonicalDropShadow → 短 hash（嵌入 SVG filter id 用） */
export const shadowHash = (shadow: CanonicalDropShadow): string => hashKey(stableShadowKey(shadow));

/** SVG feDropShadow 使用 Gaussian stdDeviation，内部保持单点映射便于后续校准 */
const svgShadowStdDeviation = (s: CanonicalDropShadow): number => (s.blur ?? 0) / 2;

/** 局部绘制边界已包含描边和投影，另保留外扩的画布范围以覆盖退化直线等图元。 */
export const buildShadowDefinition = (
  shadow: CanonicalDropShadow,
  id: string,
  region: BoundsRect,
  local: BoundsRect | undefined,
): SvgNode => {
  const viewport = boundsToRect(expandBoundsForShadow(rectToBounds(region), shadow));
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
          'flood-color': shadow.color,
          'flood-opacity': shadow.opacity,
        }),
      },
    ],
  };
};
