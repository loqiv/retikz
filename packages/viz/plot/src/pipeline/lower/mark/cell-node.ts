import type { IRNode, IRNodeDefault, IRPaintValue, IRScope } from '@retikz/core';

import type { CellGeometry, ChannelValueEvaluator } from '../../../contract';
import type { IRPlotMark } from '../../../schemas';
import type { RenderedDatumFact } from '../types';
import { buildColorGroupedScope, buildConstantNodeStyleOverrides, DEFAULT_FILL } from './shared';

/** 将纯领域 `CellGeometry` 装配为 Core `IRNode` 几何骨架（克隆 `position` 与 `minimumSize` 副本防止 writer 原地修改污染编译期几何） */
export const buildCellGeometryNode = (
  geometry: CellGeometry,
  options?: Readonly<{ omitStringShape?: boolean }>,
): IRNode => {
  const node: IRNode = {
    type: 'node',
    position: [geometry.position[0], geometry.position[1]],
  };
  if (geometry.shape !== undefined && !(options?.omitStringShape === true && typeof geometry.shape === 'string')) {
    node.shape = geometry.shape;
  }
  if (geometry.minimumSize !== undefined) {
    node.layout = {
      minimumSize: typeof geometry.minimumSize === 'number' ? geometry.minimumSize : { ...geometry.minimumSize },
    };
  }
  if (geometry.cornerRadius !== undefined) {
    node.cornerRadius = geometry.cornerRadius;
  }
  return node;
};

/** 创建单元节点默认样式构造器（padding 0 + 无描边，纯填充；若全层共享统一字符串形状则提升至 Scope 默认） */
const createCellStyleBuilder = (
  sharedShape: string | undefined,
  mark: IRPlotMark,
): ((fill: IRPaintValue, stroke?: IRPaintValue) => IRNodeDefault) => {
  const constantOverrides = buildConstantNodeStyleOverrides(mark).style;
  return (fill, stroke) => ({
    ...(sharedShape !== undefined ? { shape: sharedShape } : {}),
    style: {
      strokeWidth: stroke === undefined ? 0 : 1,
      ...(typeof fill === 'string' ? { color: fill } : {}),
      fill,
      ...(stroke !== undefined ? { stroke } : {}),
      ...constantOverrides,
    },
    layout: {
      padding: 0,
    },
  });
};

/** 已就位单元节点条目（字符串形状在图层阶段决定提升至 Scope 默认或逐节点写回，避免创建后再 delete；可选携带正向定位事实以与最终分组顺序严格一致） */
export type PlacedCellItem = {
  color: string | undefined;
  node: IRNode;
  deferredStringShape?: string;
  datumFact?: RenderedDatumFact;
};

/** 将已就位单元节点列表组装为图层 Scope（按颜色分组或单层默认样式；若全层共享统一字符串形状则提升至默认） */
export const buildCellLayer = (
  placed: Array<PlacedCellItem>,
  mark: IRPlotMark,
  {
    sharedShape,
    colorOf,
    defaultFill = DEFAULT_FILL,
    defaultStroke,
    onEmit,
  }: {
    sharedShape?: string;
    colorOf: ChannelValueEvaluator<string> | undefined;
    defaultFill?: IRPaintValue;
    defaultStroke?: IRPaintValue;
    onEmit?: (item: PlacedCellItem) => void;
  },
): IRScope => {
  if (sharedShape === undefined) {
    for (const item of placed) {
      if (item.deferredStringShape !== undefined && item.node.shape === undefined) {
        item.node.shape = item.deferredStringShape;
      }
    }
  }
  const buildStyle = createCellStyleBuilder(sharedShape, mark);
  if (colorOf) {
    return buildColorGroupedScope(placed, fill => buildStyle(fill, defaultStroke), onEmit);
  }
  const children: Array<IRNode> = [];
  for (const item of placed) {
    onEmit?.(item);
    children.push(item.node);
  }
  return {
    type: 'scope',
    children,
    defaults: { node: buildStyle(defaultFill, defaultStroke) },
  };
};
