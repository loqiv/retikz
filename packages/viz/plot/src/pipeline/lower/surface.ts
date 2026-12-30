import type { CssColorValue, IRChild, IRNode, IRPaintValue, IRPathBase, IRScope } from '@retikz/core';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect } from '@retikz/math';

import type { CoordinateFrame } from '../../contract';
import type { IRPlotAreaDefaults } from '../../schemas';
import type { CompiledFacetHeader } from '../compile';
import { hasPlotArea, plotAreaGeometryOf } from '../compile';
import { PlotLayerZIndex } from '../layer';
import { formatIdentifierSlug } from '../provenance';
import { buildCellGeometryNode } from './mark';

const mergeContextMeta = (meta: JsonObject | undefined, context: JsonObject): JsonObject => ({
  ...(meta ?? {}),
  ...context,
});

const isIRScope = (child: IRChild): child is IRScope => !('namespace' in child) && child.type === 'scope';
const isIRNode = (child: IRChild): child is IRNode => !('namespace' in child) && child.type === 'node';
const isIRPath = (child: IRChild): child is IRPathBase => !('namespace' in child) && child.type === 'path';

/** 按坐标帧的实际绘图区几何生成背景节点 */
export const buildPlotBackgroundNode = (
  plotArea: BoundsRect,
  frame: CoordinateFrame | undefined,
  fill: IRPaintValue | undefined,
  masterColor: CssColorValue,
): IRNode | null => {
  if (!hasPlotArea(frame) || fill === undefined || fill === 'none') return null;

  const base = buildCellGeometryNode(plotAreaGeometryOf(plotArea, frame));
  return {
    ...base,
    zIndex: PlotLayerZIndex.Background,
    style: { strokeWidth: 0, color: masterColor, fill },
    layout: { ...base.layout, padding: 0 },
  };
};

/** 在数据图元之上按实际绘图区几何绘制边框 */
export const buildPlotAreaBorderNode = (
  plotArea: BoundsRect,
  frame: CoordinateFrame | undefined,
  border: IRPlotAreaDefaults['border'],
  masterColor: CssColorValue,
): IRNode | null => {
  if (!hasPlotArea(frame) || border === undefined || border === false) return null;

  const base = buildCellGeometryNode(plotAreaGeometryOf(plotArea, frame));
  return {
    ...base,
    zIndex: PlotLayerZIndex.Axis,
    style: {
      color: masterColor,
      fill: 'none',
      stroke: border.stroke ?? 'currentColor',
      strokeWidth: border.strokeWidth ?? 1,
      opacity: border.opacity ?? 1,
    },
    layout: { ...base.layout, padding: 0 },
  };
};

/** 构造不可见的 `plotArea` 精确边界框定位载体节点 */
export const buildPlotAreaCarrier = (plotId: string, rect: BoundsRect): IRNode => ({
  type: 'node',
  id: `${plotId}.plotArea`,
  position: [rect.x + rect.width / 2, rect.y + rect.height / 2],
  shape: 'rectangle',
  style: { opacity: 0 },
  layout: { minimumSize: { width: rect.width, height: rect.height }, padding: 0 },
});

/** 只把 Plot typography 主色投影到 presentation guide 图层，不污染数据 mark 图层 */
export const withGuideMasterColor = (layer: IRScope, masterColor: CssColorValue): IRScope =>
  layer.defaults?.style?.color === undefined
    ? {
        ...layer,
        defaults: {
          ...layer.defaults,
          style: { ...layer.defaults?.style, color: masterColor },
          node: {
            ...layer.defaults?.node,
            style: {
              ...layer.defaults?.node?.style,
              ...(layer.defaults?.node?.style?.textColor === undefined ? { textColor: masterColor } : {}),
            },
          },
        },
      }
    : layer;

/** 把坐标作用域上下文递归写入下沉产物的元数据，保留输入子图类型 */
export const withScopeContext = <TChild extends IRChild>(child: TChild, context: JsonObject): TChild => {
  if (Object.keys(context).length === 0) return child;
  if (isIRScope(child)) {
    return {
      ...child,
      meta: mergeContextMeta(child.meta, context),
      children: child.children.map(item => withScopeContext(item, context)),
    };
  }

  if (isIRNode(child)) return { ...child, meta: mergeContextMeta(child.meta, context) };
  if (isIRPath(child)) return { ...child, meta: mergeContextMeta(child.meta, context) };

  return child;
};

/** 把复制进 facet panel 的 guide 图层收进 panel-local identity，避免各 panel 复用同一顶层 scope id */
export const withFacetGuideContext = (
  layer: IRScope,
  context: JsonObject,
  plotId: string | undefined,
  panelId: string,
): IRScope => {
  const scoped = withScopeContext(layer, context);
  if (plotId === undefined || scoped.id === undefined) return scoped;

  const plotPrefix = `${plotId}.`;
  const localId = scoped.id.startsWith(plotPrefix) ? scoped.id.slice(plotPrefix.length) : scoped.id;

  return { ...scoped, id: `${plotId}.view.${formatIdentifierSlug(panelId)}.${localId}` };
};

/** 将编译后的单条分面标题带描述发射为 Core `IRScope` */
export const buildFacetHeaderScope = (header: CompiledFacetHeader): IRScope => {
  const {
    textAlign,
    lineHeight,
    textWrap,
    textOverflow,
    maxTextWidth: _authoredMaxTextWidth,
    ...nodeStyle
  } = header.style;
  void _authoredMaxTextWidth;

  return {
    type: 'scope',
    zIndex: PlotLayerZIndex.FacetLabel,
    meta: {
      source: 'plot',
      layer: 'facetLabel',
      facet: header.facetId,
      dimension: header.dimension,
      level: header.level,
      value: header.value,
      startIndex: header.startIndex,
      span: header.span,
    },
    children: [
      {
        type: 'node',
        position: [header.position[0], header.position[1]],
        text: header.text,
        style: nodeStyle,
        ...(header.rotate !== undefined ? { rotate: header.rotate } : {}),
        layout: {
          ...(textAlign === undefined ? {} : { textAlign }),
          ...(textWrap === undefined ? {} : { textWrap }),
          ...(textOverflow === undefined ? {} : { textOverflow }),
          ...(lineHeight === undefined ? {} : { lineHeight }),
          maxTextWidth: header.maxTextWidth,
        },
      },
    ],
    defaults: {
      style: { color: header.masterColor },
      node: {
        style: { fill: 'none', stroke: 'none', textColor: header.masterColor },
        layout: { padding: 0 },
      },
    },
  };
};
