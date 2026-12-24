import type { IRPaintValue, IRNode, IRNodeDefault, IRScope } from '@retikz/core';

import { cellGeometryAnchor } from '../../contract';
import type { CellGeometry, ChannelValueResolver } from '../../contract';
import type { IRPlotMark } from '../../schemas';
import { colorGroupedScope, constantNodeStyleOverrides, DEFAULT_FILL } from './_shared';

/** 柱 node 样式（rectangle + padding0 + 无描边，使 minimumSize 即真实柱尺寸） */
const barStyle = (fill: IRPaintValue, stroke: IRPaintValue | undefined): IRNodeDefault => ({
  shape: 'rectangle',
  style: {
    strokeWidth: stroke === undefined ? 0 : 1,
    ...(typeof fill === 'string' ? { color: fill } : {}),
    fill,
    ...(stroke !== undefined ? { stroke } : {}),
  },
  layout: {
    padding: 0,
  },
});

/** sector / contour node 样式（shape 自带几何，padding0 + 无描边，纯填充） */
const shapeStyle = (fill: IRPaintValue, stroke: IRPaintValue | undefined): IRNodeDefault => ({
  style: {
    strokeWidth: stroke === undefined ? 0 : 1,
    ...(typeof fill === 'string' ? { color: fill } : {}),
    fill,
    ...(stroke !== undefined ? { stroke } : {}),
  },
  layout: {
    padding: 0,
  },
});

/** 某 geometry kind 对应的 node 样式工厂（rect → 矩形 barStyle；sector / contour → shapeStyle） */
const styleForGeometry = (
  kind: CellGeometry['kind'],
  mark: IRPlotMark,
): ((fill: IRPaintValue, stroke?: IRPaintValue) => IRNodeDefault) => {
  const base = kind === 'rect' ? barStyle : shapeStyle;
  return (fill, stroke) => {
    const defaults = base(fill, stroke);
    return { ...defaults, style: { ...defaults.style, ...constantNodeStyleOverrides(mark).style } };
  };
};

/** 把一组「已就位 node + 其颜色」收成图层（有 color 分子 Scope、无则单层 nodeDefault；样式按 geometry kind 选） */
export const cellLayer = (
  placed: Array<{ color: string | undefined; node: IRNode }>,
  kind: CellGeometry['kind'],
  mark: IRPlotMark,
  {
    colorOf,
    defaultFill = DEFAULT_FILL,
    defaultStroke,
  }: { colorOf: ChannelValueResolver<string> | undefined; defaultFill?: IRPaintValue; defaultStroke?: IRPaintValue },
): IRScope => {
  const styleFor = styleForGeometry(kind, mark);
  return colorOf
    ? colorGroupedScope(placed, fill => styleFor(fill, defaultStroke))
    : {
        type: 'scope',
        children: placed.map(p => p.node),
        defaults: { node: styleFor(defaultFill, defaultStroke) },
      };
};

/** 将节点级 `cornerRadius` 下沉到需要参数化圆角的 Core 形状（如 `sector`） */
export const normalizeCellNodeShapeParams = (node: IRNode): void => {
  const cornerRadius = node.cornerRadius;
  const shape = node.shape;
  if (cornerRadius === undefined || typeof shape !== 'object' || shape.type !== 'sector') return;

  node.shape = {
    ...shape,
    params: {
      ...(shape.params ?? {}),
      cornerRadius,
    },
  };
  delete node.cornerRadius;
};

/** 将 CellGeometry 装配为 Core Node（rect、sector 或 contour）；不可锚定的 contour 返回 null */
export const cellGeometryNode = (geometry: CellGeometry): IRNode | null => {
  switch (geometry.kind) {
    case 'rect':
      return {
        type: 'node',
        position: geometry.position,
        layout: { minimumSize: { width: geometry.width, height: geometry.height } },
      };

    case 'sector':
      return {
        type: 'node',
        position: geometry.center,
        shape: {
          type: 'sector',
          params: {
            innerRadius: Math.min(geometry.innerRadius, geometry.outerRadius),
            outerRadius: Math.max(geometry.innerRadius, geometry.outerRadius),
            startAngle: geometry.startAngle,
            endAngle: geometry.endAngle,
          },
        },
      };

    case 'contour': {
      const position = cellGeometryAnchor(geometry);
      if (position === null) return null;

      return {
        type: 'node',
        position,
        shape: { type: 'contour', params: { points: geometry.points } },
      };
    }
  }
};
