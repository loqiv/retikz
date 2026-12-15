import { resolveBoxSpacing, resolveGraphicOpacity } from '@retikz/core';

import { STANDARD_NAMESPACE, StandardType } from '../../../_shared';
import { mergeCollectionStyle } from '../../style';
import {
  CellDefaultsSchema,
  CellLayoutDefaultsSchema,
  KeyCellDefaultsSchema,
  NestedCollectionCellDefaultsSchema,
  NestedCollectionCellLayoutDefaultsSchema,
} from '../schema';
import type { CanonicalCell, CellResolveContext, CellResolveSource } from './types';

const DEFAULT_STYLE = CellDefaultsSchema.parse({});
const DEFAULT_NESTED_STYLE = NestedCollectionCellDefaultsSchema.parse({});
const DEFAULT_FILL_OPACITY = resolveGraphicOpacity(DEFAULT_STYLE.opacity).fillOpacity!;
const DEFAULT_KEY_FILL_OPACITY = resolveGraphicOpacity(
  KeyCellDefaultsSchema.shape.opacity.parse(undefined),
).fillOpacity!;
const DEFAULT_LAYOUT = CellLayoutDefaultsSchema.parse({});
const DEFAULT_NESTED_LAYOUT = NestedCollectionCellLayoutDefaultsSchema.parse({});

/**
 * 将单个单元格输入与继承上下文及默认规则合并为规范化单元格
 * @description 样式与布局按单元格自身配置、角色配置、集合整体配置、基础默认值的优先级逐层回退。
 * 当单元格内容为嵌套的标准集合组件时，默认填充改为 `'none'`、默认内边距改为 `0`；
 * 当单元格设置了固定数值宽度或高度且未显式指定溢出策略时，默认溢出策略切换为 `'clip'`。
 * 字符串内容会展开为无边框、无填充的文本节点
 * @param source 单元格的纯文本缩写或结构化输入
 * @param context 集合整体配置、角色覆盖配置与源码路径等解析上下文
 * @returns 已补齐默认值、可直接用于测量与排布的规范化单元格
 */
export const resolveCell = (source: string | CellResolveSource, context: CellResolveContext): CanonicalCell => {
  const { overallStyle, overallLayout, roleStyle, roleLayout, isKey = false } = context;
  const cell = typeof source === 'string' ? { content: source } : source;
  const content = cell.content;
  const nestedCollection =
    content !== undefined &&
    typeof content !== 'string' &&
    'namespace' in content &&
    content.namespace === STANDARD_NAMESPACE &&
    (content.type === StandardType.Array ||
      content.type === StandardType.Map ||
      content.type === StandardType.Matrix ||
      content.type === StandardType.Chain ||
      content.type === StandardType.Stack ||
      content.type === StandardType.Queue ||
      content.type === StandardType.Tree);
  const defaultVisual = nestedCollection ? DEFAULT_NESTED_STYLE : DEFAULT_STYLE;
  const layoutDefaults = nestedCollection ? DEFAULT_NESTED_LAYOUT : DEFAULT_LAYOUT;
  const style = mergeCollectionStyle(overallStyle, roleStyle, cell.style);
  const width = cell.layout?.width ?? roleLayout?.width ?? overallLayout?.width;
  const height = cell.layout?.height ?? roleLayout?.height ?? overallLayout?.height;
  const fixed = typeof width === 'number' || typeof height === 'number';

  return {
    ...cell,
    ...(typeof content === 'object' && context.contentPath !== undefined ? { contentPath: context.contentPath } : {}),
    content:
      typeof cell.content === 'string'
        ? {
            type: 'node',
            position: [0, 0],
            text: cell.content,
            style: { fill: 'none', stroke: 'none' },
            layout: { padding: 0, margin: 0 },
          }
        : cell.content,
    style: {
      ...style,
      fill: style.fill ?? defaultVisual.fill,
      stroke: style.stroke ?? defaultVisual.stroke,
      cornerRadius: style.cornerRadius ?? defaultVisual.cornerRadius,
      opacity: {
        ...(typeof style.opacity === 'number' ? { overall: style.opacity } : style.opacity),
        fill:
          resolveGraphicOpacity(style.opacity).fillOpacity ?? (isKey ? DEFAULT_KEY_FILL_OPACITY : DEFAULT_FILL_OPACITY),
      },
    },
    layout: {
      ...(width === undefined ? {} : { width }),
      ...(height === undefined ? {} : { height }),
      padding: resolveBoxSpacing(
        cell.layout?.padding ?? roleLayout?.padding ?? overallLayout?.padding ?? layoutDefaults.padding,
        0,
      ),
      overflow:
        cell.layout?.overflow ??
        roleLayout?.overflow ??
        overallLayout?.overflow ??
        (fixed ? 'clip' : layoutDefaults.overflow),
    },
  };
};
