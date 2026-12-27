import type { IRNode } from '@retikz/core';
import type { IRFlexLayoutItem, IRFlexLayout } from '@retikz/layout';
import {
  createFlexLayout,
  FlexLayoutDirection,
  FlexLayoutWrap,
  LayoutDistribution,
  LayoutItemKind,
} from '@retikz/layout';
import type { IRPlot } from '@retikz/plot';
import { resolvePlotViewCoordinates } from '@retikz/plot';
import type { IRSurface } from '@retikz/standard/presentation';
import { createSurface } from '@retikz/standard/presentation';

import { ChartPresentationSlot } from '../constants';
import type { IRChartDefaults, IRChartPresentation, IRChartSource } from '../schemas';
import type { ChartPresentationResolution, CanonicalChartLayout } from './types';

const DEFAULT_CARTESIAN_CHART_LAYOUT: CanonicalChartLayout = { width: 800, height: 500 };

const DEFAULT_POLAR_CHART_LAYOUT: CanonicalChartLayout = { width: 400, height: 500 };

type TextSlot = 'title' | 'subtitle' | 'note' | 'source';

/** 按给定坐标系类型补齐 Chart 外部尺寸，同时保留 authored dimension 优先级 */
const resolveLayoutForCoordinateType = (
  authoredLayout: IRChartSource['layout'],
  coordinateType: string | undefined,
): CanonicalChartLayout => {
  const defaults =
    coordinateType === 'polar-1d' || coordinateType === 'polar-2d'
      ? DEFAULT_POLAR_CHART_LAYOUT
      : DEFAULT_CARTESIAN_CHART_LAYOUT;

  return { ...defaults, ...authoredLayout };
};

/** 对已存在的 presentation 区域应用生成 defaults 与显式 Source */
const textNodeOf = (
  region: NonNullable<IRChartPresentation[TextSlot]>,
  regionDefaults: NonNullable<IRChartDefaults['presentation']>[TextSlot],
  id: string | undefined,
): IRNode => ({
  type: 'node',
  ...(id === undefined ? {} : { id }),
  position: [0, 0],
  text: region.text,
  style: {
    fill: 'none',
    stroke: 'none',
    strokeWidth: 0,
    ...(regionDefaults?.style ?? {}),
    ...(region.style ?? {}),
  },
  layout: {
    padding: 0,
    margin: 0,
    ...(regionDefaults?.layout ?? {}),
    ...(region.layout ?? {}),
  },
});

const flexOf = (
  id: string | undefined,
  layoutGap: number | undefined,
  presentation: IRChartPresentation,
  plot: IRPlot,
  defaults: IRChartDefaults,
): Readonly<{ content: IRFlexLayout; slots: ReadonlyArray<'title' | 'subtitle' | 'plot' | 'note' | 'source'> }> => {
  const children: Array<IRFlexLayoutItem> = [];
  const slots: Array<'title' | 'subtitle' | 'plot' | 'note' | 'source'> = [];

  const appendText = (slot: TextSlot): void => {
    const region = presentation[slot];
    if (region === undefined) return;

    slots.push(slot);
    children.push({
      kind: LayoutItemKind.Flex,
      key: `chart.presentation.${slot}`,
      child: textNodeOf(
        region,
        defaults.presentation?.[slot],
        id === undefined ? undefined : `${id}/presentation/${slot}`,
      ),
    });
  };

  appendText('title');
  appendText('subtitle');
  slots.push(ChartPresentationSlot.Plot);
  children.push({ kind: LayoutItemKind.Flex, key: 'chart.plot', child: plot, grow: 1, min: 0 });
  appendText('note');
  appendText('source');

  return {
    content: createFlexLayout({
      direction: FlexLayoutDirection.Column,
      wrap: FlexLayoutWrap.NoWrap,
      gap: { column: 0, row: layoutGap ?? defaults.layout?.gap ?? 0 },
      justifyContent: LayoutDistribution.Start,
      alignContent: LayoutDistribution.Start,
      children,
    }),
    slots,
  };
};

/** 按固定顺序（标题、副标题、绘图区、注释、来源）组装图表展示布局与外层 Surface */
export const resolveChartPresentation = (
  source: IRChartSource,
  plot: IRPlot,
  defaults: IRChartDefaults,
): ChartPresentationResolution => {
  const id = source.id;
  const resolved =
    source.presentation === undefined
      ? { content: plot, slots: [ChartPresentationSlot.Plot] as const }
      : flexOf(id, source.layout?.gap, source.presentation, plot, defaults);
  const surface: IRSurface = createSurface({
    ...(id === undefined ? {} : { id }),
    child: resolved.content,
    padding: source.layout?.padding ?? defaults.layout?.padding,
    background: source.background ?? defaults.background,
  });

  let coordinateType: string | undefined;
  if (plot.coordinate !== undefined) {
    coordinateType = plot.coordinate.type;
  } else {
    const viewRegistry = plot.view;
    coordinateType = resolvePlotViewCoordinates(viewRegistry).find(entry => entry.id === viewRegistry.defaultView)
      ?.coordinate.type;
  }

  return {
    surface,
    layout: resolveLayoutForCoordinateType(source.layout, coordinateType),
    slots: resolved.slots,
  };
};

/** 按给定坐标系类型补齐 Chart 外部尺寸，同时保留 authored dimension 优先级 */
export const resolveChartLayoutForCoordinateType = resolveLayoutForCoordinateType;
