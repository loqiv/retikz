import type { IRChartPresentation, IRChartPresentationRegion } from '@retikz/chart';
import type { IRTextBlock } from '@retikz/core';
import type { OpenString, ValueOf } from '@retikz/foundation';
import type { BuiltinPlotCoordinate, IRPlotCoordinateOperation } from '@retikz/plot';
import type { InputPlotCoordinate } from '@retikz/plot-vanilla';

/** Chart 坐标系的字符串简写或完整 Plot operation 输入 */
export type InputChartCoordinate = InputPlotCoordinate | OpenString<ValueOf<typeof BuiltinPlotCoordinate>>;

/** Chart presentation 的单个正式区域或只含文字的作者简写 */
export type InputChartPresentationRegion = IRTextBlock | IRChartPresentationRegion;

/** Chart presentation 的四个固定槽位 shorthand */
export type InputChartPresentation = Readonly<{
  /** Chart 标题 */
  title?: InputChartPresentationRegion;
  /** Chart 副标题 */
  subtitle?: InputChartPresentationRegion;
  /** Chart 注记 */
  note?: InputChartPresentationRegion;
  /** Chart 数据来源 */
  source?: InputChartPresentationRegion;
}>;

/**
 * 将坐标系名称简写归一化为 Plot 坐标系操作对象；传入对象配置或 `undefined` 时原样返回
 * @param coordinate 坐标系名称字符串或完整坐标系配置对象
 * @returns 归一化后的 Plot 坐标系操作对象或 `undefined`
 */
export const normalizeChartCoordinate = (
  coordinate: InputChartCoordinate | undefined,
): IRPlotCoordinateOperation | undefined => (typeof coordinate === 'string' ? { type: coordinate } : coordinate);

/**
 * 将 Vanilla 展示区域简写（`title`、`subtitle`、`note`、`source`）归一化为正式的 `IRChartPresentation` 对象
 * @param input 展示区域四个固定槽位的文本简写或完整区域配置
 * @returns 至少存在一个槽位时返回 `IRChartPresentation`，全部为空时返回 `undefined`
 */
export const normalizeChartPresentation = (input: InputChartPresentation): IRChartPresentation | undefined => {
  // 将字符串或文本块简写包装为正式展示区域对象
  const presentationRegionOf = (region: InputChartPresentationRegion): IRChartPresentationRegion =>
    typeof region === 'string' || Array.isArray(region) ? { text: region } : region;

  const presentation: IRChartPresentation = {
    ...(input.title === undefined ? {} : { title: presentationRegionOf(input.title) }),
    ...(input.subtitle === undefined ? {} : { subtitle: presentationRegionOf(input.subtitle) }),
    ...(input.note === undefined ? {} : { note: presentationRegionOf(input.note) }),
    ...(input.source === undefined ? {} : { source: presentationRegionOf(input.source) }),
  };
  return Object.keys(presentation).length === 0 ? undefined : presentation;
};
