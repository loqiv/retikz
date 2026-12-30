import { expandBoundsForShadow } from '@retikz/core';
import type { CanonicalDropShadow } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';
import { boundsToRect, mergeBoundsRects, rectToBounds } from '@retikz/math';

import { compactSvgAttrs, hasCssVar, withStyle } from '../_shared';
import type { SvgNode } from '../_shared';

/** 将 shadow key 编码为稳定的 8 位十六进制 hash */
const hashKey = (key: string): string => {
  let h = 5381;

  for (let i = 0; i < key.length; i++) {
    h = ((h << 5) + h + key.charCodeAt(i)) | 0;
  }

  return (h >>> 0).toString(16).padStart(8, '0');
};

/** 判断投影配置在 SVG 滤镜中是否可见（排除显式 `'none'` 颜色或零不透明度，避免生成非法 `flood-color="none"`） */
export const hasVisibleShadow = (shadow: CanonicalDropShadow | undefined): shadow is CanonicalDropShadow =>
  shadow !== undefined && shadow.opacity !== 0 && shadow.color.trim().toLowerCase() !== 'none';

/** 精确判断两份阴影配置是否完全一致（用于区分短哈希碰撞） */
export const isShadowEqual = (left: CanonicalDropShadow, right: CanonicalDropShadow): boolean =>
  left.offsetX === right.offsetX &&
  left.offsetY === right.offsetY &&
  left.blur === right.blur &&
  left.color === right.color &&
  left.opacity === right.opacity;

/** 根据阴影配置生成稳定的短哈希，用于拼接去重后的 SVG 滤镜 ID */
export const formatShadowHash = (shadow: CanonicalDropShadow): string =>
  hashKey(JSON.stringify([shadow.offsetX, shadow.offsetY, shadow.blur ?? null, shadow.color, shadow.opacity ?? null]));

/** 构建带指定 ID 的投影 `<filter>` 节点，合并外扩视口与引用图元的局部边界以防阴影被裁切 */
export const buildShadowDefinition = (
  shadow: CanonicalDropShadow,
  id: string,
  region: BoundsRect,
  local: BoundsRect | undefined,
): SvgNode => {
  const viewport = boundsToRect(expandBoundsForShadow(rectToBounds(region), shadow));
  const expanded = mergeBoundsRects(viewport, local) ?? viewport;
  const colorUsesVar = hasCssVar(shadow.color);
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
      withStyle(
        {
          tag: 'feDropShadow',
          attrs: compactSvgAttrs({
            dx: shadow.offsetX,
            dy: shadow.offsetY,
            stdDeviation: (shadow.blur ?? 0) / 2,
            'flood-color': colorUsesVar ? undefined : shadow.color,
            'flood-opacity': shadow.opacity,
          }),
        },
        colorUsesVar ? { 'flood-color': shadow.color } : undefined,
      ),
    ],
  };
};
