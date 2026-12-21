import type { IRNode, IRScope, TextBlockMeasurer } from '@retikz/core';
import type { AffineMatrix, AxisAlignedBounds, BoundsInsets } from '@retikz/math';
import { applyAffine, boundsOf, cornersOfBounds, DEG_TO_RAD, mergeBounds } from '@retikz/math';

import type { CoordinateDefinitionResolveContext, LoweredGuide } from '../../../../contract';
import { nodeTextMeasurementOf } from '../../../../shared';

/** 将 TextBlock 投影为与 guide 标签布局一致的测量字符串 */
const textBlockMeasureText = (text: IRNode['text']): string => {
  if (text === undefined) return '';
  if (typeof text === 'string') return text;

  return text
    .map(line => {
      if (typeof line === 'string') return line;
      if ('text' in line) return line.text;
      return line.segments.map(segment => ('text' in segment ? segment.text : segment.tex)).join('');
    })
    .join('\n');
};

/** 测量已经完成旋转与端点对齐的 guide 文本节点视觉边界 */
const textNodeBoundsOf = (
  node: IRNode,
  fallbackFontSize: number,
  measure: TextBlockMeasurer,
): AxisAlignedBounds | undefined => {
  if (node.text === undefined || !Array.isArray(node.position)) return undefined;

  const [x, y] = node.position;
  if (typeof x !== 'number' || typeof y !== 'number') return undefined;

  const measurement = nodeTextMeasurementOf(node, fallbackFontSize);
  if (measurement === undefined) return undefined;
  const { width, height } = measure(measurement);
  const localMinX = node.layout?.textAlign === 'start' ? 0 : node.layout?.textAlign === 'end' ? -width : -width / 2;
  const localMaxX = node.layout?.textAlign === 'start' ? width : node.layout?.textAlign === 'end' ? 0 : width / 2;
  const localMinY = -height / 2;
  const localMaxY = height / 2;
  const angle = (node.rotate ?? 0) * DEG_TO_RAD;
  if (angle === 0) return { minX: x + localMinX, minY: y + localMinY, maxX: x + localMaxX, maxY: y + localMaxY };

  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const transform: AffineMatrix = [cosine, sine, -sine, cosine, x, y];
  const corners = cornersOfBounds({ minX: localMinX, minY: localMinY, maxX: localMaxX, maxY: localMaxY });
  return boundsOf(corners.map(corner => applyAffine(transform, corner)));
};

/** 收集轴层中的文本节点；mark 与 grid 不参与坐标轴外延测量 */
const collectAxisTextNodes = (scope: IRScope): Array<IRNode> =>
  scope.children.flatMap(child => {
    if ('namespace' in child) return [];
    if (child.type === 'node') return child.text === undefined ? [] : [child];
    if (child.type === 'scope') return collectAxisTextNodes(child);
    return [];
  });

const overflowFromBounds = (bounds: AxisAlignedBounds | undefined, width: number, height: number): BoundsInsets => {
  if (bounds === undefined) return { top: 0, right: 0, bottom: 0, left: 0 };

  return {
    top: Math.max(0, -bounds.minY),
    right: Math.max(0, bounds.maxX - width),
    bottom: Math.max(0, bounds.maxY - height),
    left: Math.max(0, -bounds.minX),
  };
};

/** 计算最终可见 tick labels 相对 Plot allocation 四边的视觉溢出 */
export const guideOverflowOf = (
  guides: ReadonlyArray<LoweredGuide>,
  tickLabelsByGuide: ReadonlyArray<ReadonlySet<string>>,
  {
    width,
    height,
    fontSize,
    textMeasurer,
  }: Pick<CoordinateDefinitionResolveContext, 'width' | 'height' | 'fontSize' | 'textMeasurer'>,
): BoundsInsets => {
  let bounds: AxisAlignedBounds | undefined;
  guides.forEach((guide, index) => {
    if (guide.axisLayer === null) return;
    const labels = tickLabelsByGuide[index];
    for (const node of collectAxisTextNodes(guide.axisLayer)) {
      if (labels.has(textBlockMeasureText(node.text))) {
        bounds = mergeBounds(bounds, textNodeBoundsOf(node, fontSize, textMeasurer));
      }
    }
  });

  return overflowFromBounds(bounds, width, height);
};

/** 计算坐标轴全部文本节点（刻度标签与轴标题）相对 Plot allocation 四边的视觉溢出 */
export const axisTextOverflowOf = (
  guides: ReadonlyArray<LoweredGuide>,
  {
    width,
    height,
    fontSize,
    textMeasurer,
  }: Pick<CoordinateDefinitionResolveContext, 'width' | 'height' | 'fontSize' | 'textMeasurer'>,
): BoundsInsets => {
  let bounds: AxisAlignedBounds | undefined;
  for (const guide of guides) {
    if (guide.axisLayer === null) continue;
    for (const node of collectAxisTextNodes(guide.axisLayer)) {
      bounds = mergeBounds(bounds, textNodeBoundsOf(node, fontSize, textMeasurer));
    }
  }

  return overflowFromBounds(bounds, width, height);
};

/** 合并 composition/decorations 与 guide 反馈的额外留白 */
export const addMarginReserve = (
  base: Partial<BoundsInsets> | undefined,
  extra: Partial<BoundsInsets> | undefined,
): BoundsInsets => ({
  top: (base?.top ?? 0) + (extra?.top ?? 0),
  right: (base?.right ?? 0) + (extra?.right ?? 0),
  bottom: (base?.bottom ?? 0) + (extra?.bottom ?? 0),
  left: (base?.left ?? 0) + (extra?.left ?? 0),
});
