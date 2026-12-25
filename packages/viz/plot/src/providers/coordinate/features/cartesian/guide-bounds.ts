import type { IRNode, IRScope, TextBlockMeasurer } from '@retikz/core';
import type { AffineMatrix, AxisAlignedBounds, BoundsInsets, BoundsRect } from '@retikz/math';
import { applyAffine, boundsOf, cornersOfBounds, DEG_TO_RAD, mergeBounds } from '@retikz/math';

import type { CoordinateDefinitionResolveContext } from '../../../../contract';
import { buildNodeTextMeasurement } from '../../../../shared';

/** 将 TextBlock 投影为与 guide 标签布局一致的测量字符串 */
const formatTextBlockMeasureText = (text: IRNode['text']): string => {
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
const measureTextNodeBounds = (
  node: IRNode,
  fallbackFontSize: number,
  measure: TextBlockMeasurer,
): AxisAlignedBounds | undefined => {
  if (node.text === undefined || !Array.isArray(node.position)) return undefined;

  const [x, y] = node.position;
  if (typeof x !== 'number' || typeof y !== 'number') return undefined;

  const measurement = buildNodeTextMeasurement(node, fallbackFontSize);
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

/** 计算最终可见 tick labels 相对 Plot allocation 四边的视觉溢出；未提供标签集合时测量全部轴文本节点 */
export const calculateGuideOverflow = (
  axisLayers: ReadonlyArray<IRScope | null>,
  tickLabelsByGuide: ReadonlyArray<ReadonlySet<string>> | undefined,
  {
    width,
    height,
    fontSize,
    textMeasurer,
  }: Pick<CoordinateDefinitionResolveContext, 'width' | 'height' | 'fontSize' | 'textMeasurer'>,
): BoundsInsets => {
  let bounds: AxisAlignedBounds | undefined;
  axisLayers.forEach((axisLayer, index) => {
    if (axisLayer === null) return;
    const labels = tickLabelsByGuide?.[index];
    for (const node of collectAxisTextNodes(axisLayer)) {
      if (labels === undefined || labels.has(formatTextBlockMeasureText(node.text))) {
        bounds = mergeBounds(bounds, measureTextNodeBounds(node, fontSize, textMeasurer));
      }
    }
  });

  return overflowFromBounds(bounds, width, height);
};

/**
 * 按一维居中内接轴的几何灵敏度，将各溢出文本节点直接换算为四边留白增量
 * @description 非限制边轴心仅随单边留白移动一半（灵敏度 `0.5`）；限制边按节点在 `plotArea` 中的相对位置夹紧到 `[0.5, 1]`
 */
export const calculateCartesian1DAxisReserveDelta = (
  axisLayers: ReadonlyArray<IRScope | null>,
  {
    plotArea,
    isXLimiting,
    isYLimiting,
    width,
    height,
    fontSize,
    textMeasurer,
  }: Pick<CoordinateDefinitionResolveContext, 'width' | 'height' | 'fontSize' | 'textMeasurer'> & {
    plotArea: BoundsRect;
    isXLimiting: boolean;
    isYLimiting: boolean;
  },
): BoundsInsets => {
  const delta: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  const sensitivityOf = (offsetFromOppositeEdge: number, span: number, limiting: boolean): number => {
    if (!limiting || span <= 1e-6) return 0.5;
    return Math.max(0.5, Math.min(1, offsetFromOppositeEdge / span));
  };

  for (const axisLayer of axisLayers) {
    if (axisLayer === null) continue;
    for (const node of collectAxisTextNodes(axisLayer)) {
      const bounds = measureTextNodeBounds(node, fontSize, textMeasurer);
      if (bounds === undefined || !Array.isArray(node.position)) continue;
      const [nodeX, nodeY] = node.position;
      if (typeof nodeX !== 'number' || typeof nodeY !== 'number') continue;

      const topOverflow = -bounds.minY;
      if (topOverflow > 0) {
        const needed = topOverflow / sensitivityOf(plotArea.y + plotArea.height - nodeY, plotArea.height, isYLimiting);
        if (needed > delta.top) delta.top = needed;
      }

      const bottomOverflow = bounds.maxY - height;
      if (bottomOverflow > 0) {
        const needed = bottomOverflow / sensitivityOf(nodeY - plotArea.y, plotArea.height, isYLimiting);
        if (needed > delta.bottom) delta.bottom = needed;
      }

      const leftOverflow = -bounds.minX;
      if (leftOverflow > 0) {
        const needed = leftOverflow / sensitivityOf(plotArea.x + plotArea.width - nodeX, plotArea.width, isXLimiting);
        if (needed > delta.left) delta.left = needed;
      }

      const rightOverflow = bounds.maxX - width;
      if (rightOverflow > 0) {
        const needed = rightOverflow / sensitivityOf(nodeX - plotArea.x, plotArea.width, isXLimiting);
        if (needed > delta.right) delta.right = needed;
      }
    }
  }

  return delta;
};
