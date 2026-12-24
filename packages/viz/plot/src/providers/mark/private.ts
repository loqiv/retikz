import type { IRNode, IRNodeDefault, IRPaintValue, IRScope } from '@retikz/core';

import type { ChannelValueResolver } from '../../contract';
import type { IRPlotMark } from '../../schemas';
import { colorGroupedScope, constantNodeStyleOverrides, DEFAULT_FILL } from './_shared';

/** 单元节点默认样式工厂（padding0 + 无描边，纯填充；若全层共享统一字符串形状则提升至 Scope 默认） */
const cellStyleFor = (
  sharedShape: string | undefined,
  mark: IRPlotMark,
): ((fill: IRPaintValue, stroke?: IRPaintValue) => IRNodeDefault) => {
  const constantOverrides = constantNodeStyleOverrides(mark).style;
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

/** 已就位单元节点条目（字符串形状在图层阶段决定提升至 Scope 默认或逐节点写回，避免创建后再 delete） */
export type PlacedCellItem = {
  color: string | undefined;
  node: IRNode;
  deferredStringShape?: string;
};

/** 把一组「已就位 node + 其颜色」收成图层（有 color 分子 Scope、无则单层 nodeDefault；若全层共享统一字符串形状则直接提升至默认） */
export const cellLayer = (
  placed: Array<PlacedCellItem>,
  mark: IRPlotMark,
  {
    sharedShape,
    colorOf,
    defaultFill = DEFAULT_FILL,
    defaultStroke,
  }: {
    sharedShape?: string;
    colorOf: ChannelValueResolver<string> | undefined;
    defaultFill?: IRPaintValue;
    defaultStroke?: IRPaintValue;
  },
): IRScope => {
  if (sharedShape === undefined) {
    for (const item of placed) {
      if (item.deferredStringShape !== undefined && item.node.shape === undefined) {
        item.node.shape = item.deferredStringShape;
      }
    }
  }
  const styleFor = cellStyleFor(sharedShape, mark);
  return colorOf
    ? colorGroupedScope(placed, fill => styleFor(fill, defaultStroke))
    : {
        type: 'scope',
        children: placed.map(p => p.node),
        defaults: { node: styleFor(defaultFill, defaultStroke) },
      };
};
