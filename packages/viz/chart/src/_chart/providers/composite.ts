import type {
  CompositeCoreProviderKey,
  CoreDependencyProvider,
  LayoutAxisProposal,
  LayoutProposal,
  LayoutChildHandle,
  CompositeDefinition,
} from '@retikz/core';
import { defineComposite, LayoutAxisProposalKind, LayoutChildProbeKind } from '@retikz/core';
import { flexLayoutProvider } from '@retikz/layout';
import type { PlotsLoweringOptions, PreparedPlotData } from '@retikz/plot';
import { plotProviderKey } from '@retikz/plot';
import { surfaceProvider } from '@retikz/standard/presentation';

import { RetikzChartError, RetikzChartErrorCode } from '../../error';
import { CHART_NAMESPACE } from '../constants';
import type { ChartRecipeDefinition, ChartThemeDefinition } from '../contract';
import { eraseChartRecipeDefinition } from '../contract';
import { resolveChartLayoutForCoordinateType } from '../resolve';
import type { IRChartSource } from '../schemas';
import { contextualizeChartFailure } from './diagnostics';
import { resolveChartProviderRegistry } from './registry';
import { resolveChartFromProvider } from './resolve';
import type { ChartProviderContribution, ChartProviderRegistry, ChartRecipeProviderContribution } from './types';

/**
 * 创建指定 family 对应的 Core composite provider key
 * @param family Chart family 名称
 * @returns 冻结的 Core composite provider key
 */
export const chartProviderKeyOf = (family: string): CompositeCoreProviderKey =>
  Object.freeze({ capability: 'composite', namespace: CHART_NAMESPACE, type: family });

const chartProposalOf = (
  source: IRChartSource,
  layout: Readonly<{ width: number; height: number }>,
  proposal: LayoutProposal,
): LayoutProposal => {
  const calculateAxisProposal = (
    authored: number | undefined,
    preferred: number,
    parent: LayoutAxisProposal,
  ): LayoutAxisProposal => {
    if (authored !== undefined) return { kind: LayoutAxisProposalKind.Exact, value: authored };
    if (parent.kind === LayoutAxisProposalKind.Exact) return parent;
    if (parent.kind === LayoutAxisProposalKind.Range) {
      const lowerBounded = Math.max(parent.min, preferred);
      const value = parent.max === undefined ? lowerBounded : Math.min(parent.max, lowerBounded);
      return { kind: LayoutAxisProposalKind.Exact, value };
    }

    return { kind: LayoutAxisProposalKind.Exact, value: preferred };
  };

  return {
    x: calculateAxisProposal(source.layout?.width, layout.width, proposal.x),
    y: calculateAxisProposal(source.layout?.height, layout.height, proposal.y),
  };
};

/**
 * 根据当前活跃的配方注册表创建支持布局协商的 Chart composite 定义
 * @param registry 当前编译边界的 Chart provider 注册表
 * @returns Core composite 定义
 * @throws {RetikzChartError} 当 `registry.recipes` 为空时抛出 `CHART_PROVIDER_REGISTRY_INVALID`
 */
export const createChartDefinition = (
  registry: ChartProviderRegistry,
): CompositeDefinition<IRChartSource, IRChartSource, LayoutChildHandle, typeof CHART_NAMESPACE, string> => {
  if (registry.recipes.size === 0) {
    throw new RetikzChartError({
      code: RetikzChartErrorCode.ProviderRegistryInvalid,
      message: `Chart provider family "${registry.family}" requires at least one active recipe`,
      details: { path: ['recipes'] },
    });
  }

  return defineComposite({
    namespace: CHART_NAMESPACE,
    type: registry.family,
    schema: registry.schema,
    prepare: source => source,
    layout: (source, request, context) => {
      if (request.kind === 'contribution') {
        const canResolveLayoutDirectly =
          source.layout?.width !== undefined ||
          source.coordinate !== undefined ||
          request.proposal.x.kind === LayoutAxisProposalKind.Exact ||
          request.axis === 'y';
        const layout = canResolveLayoutDirectly
          ? resolveChartLayoutForCoordinateType(source, source.coordinate?.type)
          : resolveChartFromProvider(source, { theme: context.theme, registry }).presentation.layout;
        const proposal = chartProposalOf(source, layout, request.proposal);
        const width = proposal.x.kind === LayoutAxisProposalKind.Exact ? proposal.x.value : layout.width,
          height = proposal.y.kind === LayoutAxisProposalKind.Exact ? proposal.y.value : layout.height;
        const { axis } = request;
        return {
          kind: 'contribution',
          contribution: axis === 'x' ? { axis, width } : axis === 'y' ? { axis, height } : { axis, width, height },
        };
      }

      const resolution = resolveChartFromProvider(source, { theme: context.theme, registry });

      for (const warning of resolution.warnings) {
        context.warn(warning.code, warning.message, warning.subPath);
      }

      const proposal = chartProposalOf(source, resolution.presentation.layout, request.proposal);
      const prepared = context.runtimeInput as PreparedPlotData | undefined;
      const surface =
        prepared === undefined
          ? resolution.presentation.surface
          : context.bindChild(resolution.presentation.surface, [
              {
                path:
                  source.presentation === undefined
                    ? ['child']
                    : ['child', 'children', resolution.presentation.slots.indexOf('plot'), 'child'],
                input: prepared,
              },
            ]);
      const probe = context.tryLayoutChild(
        context.getOrCreateChild('surface', () => surface),
        proposal,
      );
      if (probe.kind === LayoutChildProbeKind.Failed) {
        try {
          return context.raise(probe.failure);
        } catch (cause) {
          throw contextualizeChartFailure(source, cause);
        }
      }

      const { width, height } = context.getSlotSize(probe.result);
      return {
        kind: 'layout',
        layout: {
          allocationBounds: { x: 0, y: 0, width, height },
          placements: [{ layout: probe.result }],
          outputInput: probe.result,
        },
      };
    },
    compose: (_, { outputInput }, ctx) => ({ children: [ctx.placeChild(outputInput)] }),
  });
};

/** 从同键的 recipe 参数物化 Chart family 定义 */
export const makeChartDefinition: CoreDependencyProvider<ChartRecipeProviderContribution>['makeDefinition'] =
  contributions => createChartDefinition(resolveChartProviderRegistry(contributions));

/** 当前 Chart provider 使用的稳定依赖顺序 */
const CHART_PROVIDER_DEPENDENCIES = Object.freeze([surfaceProvider.key, flexLayoutProvider.key, plotProviderKey]);

/**
 * 为具体 chartType 创建携带其配方、主题与运行期定义的 provider contribution
 * @template TSource 当前 chartType 的精确 Chart Source IR 类型
 * @param input 包含所属 family、配方定义、可选命名主题及 Plot lowering 选项的配置对象
 * @returns 可注入 Core 编译流程的 Chart provider contribution
 */
export const createChartProviderContribution = <TSource extends IRChartSource>(
  input: Readonly<{
    /** 当前 provider 所属的稳定 Chart family */
    family: string;
    /** 当前 provider 安装的具体 chartType 配方定义 */
    recipe: ChartRecipeDefinition<TSource>;
    /** 当前编译边界可见的命名主题定义 */
    chartThemeDefinitions?: ReadonlyArray<ChartThemeDefinition>;
    /** 与 Plot provider 共享的 lowering 运行期定义选项 */
    lowerOptions?: PlotsLoweringOptions;
  }>,
): ChartProviderContribution => {
  const contribution: ChartRecipeProviderContribution = Object.freeze({
    family: input.family,
    recipe: eraseChartRecipeDefinition(input.recipe),
    chartThemeDefinitions: Object.freeze([...(input.chartThemeDefinitions ?? [])]),
    runtimeDefinitions: Object.freeze({
      ...(input.lowerOptions?.definitions?.channels === undefined
        ? {}
        : { channels: input.lowerOptions.definitions.channels }),
      ...(input.lowerOptions?.definitions?.coordinates === undefined
        ? {}
        : { coordinates: input.lowerOptions.definitions.coordinates }),
      ...(input.lowerOptions?.definitions?.dataTransforms === undefined
        ? {}
        : { dataTransforms: input.lowerOptions.definitions.dataTransforms }),
      ...(input.lowerOptions?.definitions?.dataReducers === undefined
        ? {}
        : { dataReducers: input.lowerOptions.definitions.dataReducers }),
      ...(input.lowerOptions?.definitions?.dataRegressions === undefined
        ? {}
        : { dataRegressions: input.lowerOptions.definitions.dataRegressions }),
      ...(input.lowerOptions?.definitions?.dataSelectors === undefined
        ? {}
        : { dataSelectors: input.lowerOptions.definitions.dataSelectors }),
      ...(input.lowerOptions?.definitions?.scales === undefined
        ? {}
        : { scales: input.lowerOptions.definitions.scales }),
    }),
  });

  const provider: CoreDependencyProvider<ChartRecipeProviderContribution> = Object.freeze({
    key: chartProviderKeyOf(input.family),
    dependencies: CHART_PROVIDER_DEPENDENCIES,
    params: contribution,
    makeDefinition: makeChartDefinition,
  });

  return Object.freeze({
    roots: Object.freeze([provider.key]),
    providers: Object.freeze([surfaceProvider, flexLayoutProvider, provider]),
  });
};
