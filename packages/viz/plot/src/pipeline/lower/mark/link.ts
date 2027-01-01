import type { IRPaintValue, IRPath } from '@retikz/core';

import { PlotMark } from '../../../schemas';
import { applyBuiltinPathChannels, selectActiveBuiltinPathWriters } from './builtin-channels';
import type { MarkLowerEmittedEntry, ReplaceMarkLowerDefinition } from './contract';
import { defineMarkLower } from './contract';
import {
  buildGeometryMarkLabels,
  DEFAULT_FILL,
  LINE_STROKE_WIDTH,
  pickPathHostProperties,
  pickPathStyleProperties,
} from './shared';

/** 内置连线图元（`'link'`）一等公民下沉定义（消费框架前置解析好的 `IRStep[]`，共用统一结构化输出协议） */
export const linkMarkLowerDefinition: ReplaceMarkLowerDefinition<typeof PlotMark.Link> = defineMarkLower({
  name: PlotMark.Link,
  mode: 'replace',
  mark: PlotMark.Link,
  lower: ctx => {
    const { mark, compiled } = ctx;
    const { items } = compiled;
    if (items.length === 0) return null;

    const host = pickPathHostProperties(mark.properties);
    const style = pickPathStyleProperties(mark.properties);
    const { label, marks, arrow } = mark.properties ?? {};
    const fillDefault = mark.properties?.fill;
    const strokeDefault = mark.properties?.stroke;
    const colorDefault = mark.properties?.color ?? ctx.defaultColor;

    const activePathWriters = selectActiveBuiltinPathWriters(mark);
    const entries: Array<MarkLowerEmittedEntry> = [];

    for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
      const item = items[itemIndex];
      const builtLabels = buildGeometryMarkLabels(label, itemIndex, ctx);
      const fill = (ctx.readItemChannel(itemIndex, 'fill') as IRPaintValue | undefined) ?? fillDefault;
      const stroke =
        (ctx.readItemChannel(itemIndex, 'stroke') as IRPaintValue | undefined) ??
        strokeDefault ??
        (ctx.readItemChannel(itemIndex, 'color') as IRPaintValue | undefined) ??
        colorDefault ??
        DEFAULT_FILL;

      const pathStyle = { strokeWidth: LINE_STROKE_WIDTH, ...style, stroke, ...(fill === undefined ? {} : { fill }) };
      const child: IRPath = {
        type: 'path',
        ...host,
        ...(marks === undefined ? {} : { marks }),
        ...(arrow === undefined ? {} : { arrow }),
        ...(builtLabels === undefined ? {} : { label: builtLabels.value }),
        style: pathStyle,
        children: [...item.steps],
      };

      applyBuiltinPathChannels(child, itemIndex, ctx, activePathWriters);

      entries.push({
        itemIndex,
        children: child,
        ...(builtLabels === undefined ? {} : { labels: builtLabels.labels }),
      });
    }

    return entries;
  },
});
