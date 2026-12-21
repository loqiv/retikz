import { resolveBoxSpacing, resolveGraphicOpacity } from '@retikz/core';

import { STANDARD_NAMESPACE } from '../../../_shared';
import { StandardCollectionType } from '../../constants';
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

/** 按单元格自身、角色、集合整体与基础默认值的优先级合并为规范化单元格；嵌套标准集合默认无填充零内边距，设固定宽或高且未指定溢出策略时默认 `'clip'`，字符串内容展开为无框文本节点 */
export const resolveCell = (source: string | CellResolveSource, context: CellResolveContext): CanonicalCell => {
  const { overallStyle, overallLayout, roleStyle, roleLayout, isKey = false } = context;
  const cell = typeof source === 'string' ? { content: source } : source;
  const content = cell.content;
  const nestedCollection =
    content !== undefined &&
    typeof content !== 'string' &&
    'namespace' in content &&
    content.namespace === STANDARD_NAMESPACE &&
    (content.type === StandardCollectionType.Array ||
      content.type === StandardCollectionType.Map ||
      content.type === StandardCollectionType.Matrix ||
      content.type === StandardCollectionType.Chain ||
      content.type === StandardCollectionType.Stack ||
      content.type === StandardCollectionType.Queue ||
      content.type === StandardCollectionType.Tree);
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
