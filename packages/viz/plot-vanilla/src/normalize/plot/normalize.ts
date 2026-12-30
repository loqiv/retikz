import type { IRPlot } from '@retikz/plot';
import { PLOT_NAMESPACE, PlotType } from '@retikz/plot';

import { RetikzPlotVanillaError } from '../../error';
import { normalizePlotBindings } from './bindings';
import { assertChartExtensionCollection, normalizeChartExtension } from './chart-extension';
import type {
  PlotDeclarationNormalizationState,
  PlotAuthoringContext,
  PlotAuthoringBindings,
  PlotDeclarationCollection,
  PlotMemberFragment,
} from './contracts';
import type { InputPlot, InputPlotMark } from './input';
import { recordResolveLabel } from './interval';
import { applyDeclaration } from './member-normalizer';
import { normalizePlotRoot } from './plot-root';

/**
 * 将 Plot 编写输入归一化为规范 `IRPlot`
 * @template TMark 输入中包含的图元类型
 * @param input Plot 编写输入
 * @returns 归一化后的 `IRPlot`
 * @throws {RetikzPlotVanillaError} 绑定简写冲突或未提供任何坐标系/组合布局来源时抛出
 */
export const normalizePlot = <TMark extends InputPlotMark>(input: InputPlot<TMark>): IRPlot => {
  const { marks, guides = [], facets = [], scaffolds = [], coordinate, view, ...base } = input;
  const normalized = normalizePlotBindings({
    marks,
    guides,
    scales: base.scales,
    coordinate,
    view,
    facets,
    scaffolds,
  });

  if (normalized.view !== undefined) {
    return {
      namespace: PLOT_NAMESPACE,
      type: PlotType.Plot,
      ...base,
      scales: normalized.scales,
      view: normalized.view,
      marks: normalized.marks,
      guides: normalized.guides,
    };
  }
  if (normalized.coordinate === undefined) {
    throw new RetikzPlotVanillaError('Plot requires a coordinate, a view, or an authoring shorthand that defines one');
  }
  return {
    namespace: PLOT_NAMESPACE,
    type: PlotType.Plot,
    ...base,
    scales: normalized.scales,
    coordinate: normalized.coordinate,
    marks: normalized.marks,
    guides: normalized.guides,
  };
};

/**
 * 将收集到的 Plot 声明集合归一化为可序列化成员片段与运行时附属对象
 * @param collection 收集器产出的声明与运行时数据源
 * @param context 宿主归一化上下文
 * @returns 包含成员片段与运行时附属对象的结果
 * @throws {RetikzPlotVanillaError} 声明冲突、非法扩展子节点或 `resolveLabel` 缺少图元 ID 时抛出
 */
export const normalizePlotDeclarations = (
  collection: PlotDeclarationCollection,
  context: PlotAuthoringContext,
): { fragment: PlotMemberFragment; runtime: PlotAuthoringBindings } => {
  const collected: PlotDeclarationNormalizationState = {
    marks: [],
    guides: [],
    facets: [],
    scaffolds: [],
    transforms: [],
    shortcutTransforms: [],
    scales: [],
    resolveLabels: {},
    hasBar: false,
    hasRect: false,
    hasHorizontalBar: false,
    hasSector: false,
    hasClosedLine: false,
  };
  if (context.mode === 'chart-extension') assertChartExtensionCollection(collection, context);

  for (const declaration of collection.declarations) {
    if (declaration.kind === 'unsupported') continue;
    applyDeclaration(declaration, collected);
  }

  for (const source of collection.runtimeSources) {
    recordResolveLabel(collected, source.markId, source.resolveLabel);
  }

  const fragment =
    context.mode === 'chart-extension'
      ? normalizeChartExtension(collection, context, collected)
      : normalizePlotRoot(context, collected);
  const runtime = Object.keys(collected.resolveLabels).length === 0 ? {} : { resolveLabel: collected.resolveLabels };
  return { fragment, runtime };
};
