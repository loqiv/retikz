import type { IRPaintValue, IRPath } from '@retikz/core';
import type { IRRibbonWidth } from '@retikz/extension';

import type { IRPlotLinkMark } from '../../../schemas';
import { LinkMarkKind, PlotMark } from '../../../schemas';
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

type SplitLinkInstanceProperties = {
  host: Partial<IRPath>;
  label?: NonNullable<IRPlotLinkMark['properties']>['label'];
  marks?: IRPath['marks'];
  arrow?: IRPath['arrow'];
  style: NonNullable<IRPath['style']>;
};

const splitLinkInstanceProperties = (properties: IRPlotLinkMark['properties']): SplitLinkInstanceProperties => {
  if (properties === undefined) return { host: {}, style: {} };
  const style = pickPathStyleProperties(properties);
  if (properties.kind === LinkMarkKind.Ribbon) {
    return {
      host: pickPathHostProperties(properties, false),
      label: properties.label,
      style,
    };
  }
  return {
    host: pickPathHostProperties(properties, true),
    label: properties.label,
    marks: properties.marks,
    arrow: properties.arrow,
    style,
  };
};

/** 内置连线图元（`'link'`）一等公民下沉定义（消费框架前置解析好的 `IRStep[]`，共用统一结构化输出协议） */
export const linkMarkLowerDefinition: ReplaceMarkLowerDefinition<typeof PlotMark.Link> = defineMarkLower({
  name: PlotMark.Link,
  mode: 'replace',
  mark: PlotMark.Link,
  lower: ctx => {
    const { mark, compiled } = ctx;
    const { items } = compiled;
    if (items.length === 0) return null;

    const { host, label, marks, arrow, style } = splitLinkInstanceProperties(mark.properties);
    const fillDefault = mark.properties?.fill;
    const strokeDefault = mark.properties?.stroke;
    const colorDefault = mark.properties?.color ?? ctx.defaultColor;

    const isRibbon = mark.properties?.kind === LinkMarkKind.Ribbon;
    const activePathWriters = selectActiveBuiltinPathWriters(mark);
    const ribbonOptions = mark.properties?.kind === LinkMarkKind.Ribbon ? mark.properties.ribbon : undefined;
    const ribbonSourceWidth = ribbonOptions?.width;

    const evaluateRibbonWidth = (itemIndex: number): IRRibbonWidth | null => {
      const widthValue = ctx.readItemChannel(itemIndex, 'ribbon.width') as number | undefined;
      const endValue = ctx.readItemChannel(itemIndex, 'ribbon.endWidth') as number | undefined;
      switch (ribbonSourceWidth?.kind) {
        case 'taper':
          return {
            ...ribbonSourceWidth,
            start: widthValue ?? ribbonSourceWidth.start,
            end: endValue ?? ribbonSourceWidth.end,
          };
        case 'profile':
        case 'stops':
          return ribbonSourceWidth;
        default: {
          const start = widthValue ?? ribbonSourceWidth?.value;
          if (start === undefined) return null;
          return endValue === undefined ? { kind: 'fixed', value: start } : { kind: 'taper', start, end: endValue };
        }
      }
    };

    const entries: Array<MarkLowerEmittedEntry> = [];

    for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
      const item = items[itemIndex];
      // Ribbon 无有效宽度时直接跳过，避免对未发射实例求值标签与视觉通道而泄漏诊断或副作用
      const ribbonWidth = isRibbon ? evaluateRibbonWidth(itemIndex) : undefined;
      if (isRibbon && ribbonWidth === null) continue;

      const builtLabels = buildGeometryMarkLabels(label, itemIndex, ctx);
      const fill = (ctx.readItemChannel(itemIndex, 'fill') as IRPaintValue | undefined) ?? fillDefault;
      const stroke =
        (ctx.readItemChannel(itemIndex, 'stroke') as IRPaintValue | undefined) ??
        strokeDefault ??
        (ctx.readItemChannel(itemIndex, 'color') as IRPaintValue | undefined) ??
        colorDefault ??
        DEFAULT_FILL;

      const pathStyle = { strokeWidth: LINE_STROKE_WIDTH, ...style, stroke, ...(fill === undefined ? {} : { fill }) };
      const child: IRPath = isRibbon
        ? {
            type: 'path',
            kind: 'ribbon',
            kindOptions: {
              ...ribbonOptions,
              width: ribbonWidth!,
              ...(builtLabels === undefined ? {} : { label: builtLabels.value }),
            },
            ...host,
            style: pathStyle,
            children: [...item.steps],
          }
        : {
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

    return entries.length === 0 ? null : entries;
  },
});
