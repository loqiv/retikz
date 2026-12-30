import type { CanonicalTheme, IRChild, IRScope } from '@retikz/core';
import { DEFAULT_CANONICAL_THEME } from '@retikz/core';
import type { DataLineageOptions, Datasets } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect, Vector2 } from '@retikz/math';

import type { CoordinateFrame, PreparedPlotData } from '../../contract';
import type { PlotWarningReporter } from '../../resolve';
import type { IRPlot, IRPlotAxisGuide, IRPlotMark } from '../../schemas';
import type {
  CompiledFacetMarkEntry,
  CompiledPlotPlan,
  CompiledScopedFrame,
  PlotCompileLayoutOptions,
} from '../compile';
import { compilePlotCandidate, hasPlotArea } from '../compile';
import { createPlotWarningCollector } from '../diagnostics';
import { PlotLayerZIndex } from '../layer';
import type { DatumIdRegistrar } from '../provenance';
import { buildRootMeta, createDatumIdRegistrar } from '../provenance';
import type { AnchorRegistry, MarkTargetRegistry } from './anchors';
import { createAnchorRegistry, createMarkTargetRegistry } from './anchors';
import { emitCompiledLegendScope, emitCoordinateAxisLayers, emitCoordinateGridLayers } from './guide';
import type { AnyMarkLowerDefinition } from './mark';
import { resolveMarkLowerRegistry, collectDeclaredMarkLowers, lowerCompiledMark } from './mark';
import {
  buildFacetHeaderScope,
  buildPlotAreaBorderNode,
  buildPlotAreaCarrier,
  buildPlotBackgroundNode,
  withFacetGuideContext,
  withGuideMasterColor,
  withScopeContext,
} from './surface';
import type { LoweredPlotCandidate, PlotLayoutOptions } from './types';
import { createPlotLocationCollector, EMPTY_LOWERED_FACTS } from './types';

const emitScopedAxisLayers = (scopedFrames: ReadonlyArray<CompiledScopedFrame>): Array<IRScope> =>
  scopedFrames.flatMap(scopeFrame =>
    emitCoordinateAxisLayers(scopeFrame.axisGuides, scopeFrame.axisLayouts, {
      fontSize: scopeFrame.axisFontSize,
      ...(scopeFrame.provenance !== undefined ? { provenance: scopeFrame.provenance } : {}),
    }).map(layer => withScopeContext(layer, scopeFrame.scopeContext)),
  );

const emitScopedGridLayers = (scopedFrames: ReadonlyArray<CompiledScopedFrame>): Array<IRScope> =>
  scopedFrames.flatMap(scopeFrame =>
    emitCoordinateGridLayers(
      scopeFrame.frame,
      scopeFrame.guides,
      {
        guides: scopeFrame.gridGuides,
        axisTicksByRole: scopeFrame.axisTicksByRole,
        ...(scopeFrame.guideRoleRanges !== undefined ? { roleRanges: scopeFrame.guideRoleRanges } : {}),
      },
      {
        ...(scopeFrame.provenance !== undefined ? { provenance: scopeFrame.provenance } : {}),
        shouldRejectGrid: (guide: IRPlotAxisGuide) => scopeFrame.explicitDispatchedGridGuides.has(guide),
      },
    ).map(layer => withScopeContext(layer, scopeFrame.scopeContext)),
  );

/** `lowerPlotToCore` 发射选项 */
export type LowerPlotToCoreOptions = Readonly<{
  /** 可选自定义 Mark 下沉定义列表（与内置四类下沉器合并为同一注册表） */
  markLowers?: ReadonlyArray<AnyMarkLowerDefinition>;
  /** 是否在发射阶段正向收集定位事实（仅 Locator / Lineage 定位入口开启） */
  collectFacts?: boolean;
  /** 是否在封存告警后立即触发 `options.onWarning` 回调（Composite 延迟发布模式传 `false`） */
  emitWarnings?: boolean;
}>;

/** 在进入纯编译层前剥离 `definitions.markLowers`，保证 `CompiledPlotPlan.options.definitions` 运行时零持有下沉定义 */
const stripMarkLowersFromLayoutOptions = (options: PlotLayoutOptions): PlotCompileLayoutOptions => {
  if (options.definitions === undefined || !('markLowers' in options.definitions)) {
    return options;
  }
  const { markLowers: _markLowers, ...compileDefinitions } = options.definitions;
  void _markLowers;
  return {
    ...options,
    definitions: compileDefinitions,
  };
};

/** 将纯领域 `CompiledPlotPlan` 下沉为带 `localNamespace` 的 Core IR、可选正向定位事实与封存告警快照 */
export const lowerPlotToCore = (
  plan: CompiledPlotPlan,
  { markLowers, collectFacts = false, emitWarnings = true }: LowerPlotToCoreOptions = {},
): LoweredPlotCandidate => {
  const { node, options, provenance, resolvedTheme, guideMasterColor, compileWarnings } = plan;
  const warningCollector = createPlotWarningCollector(options.warnings, compileWarnings);
  const markDiagnosticsCache = new Map<number, PlotWarningReporter | undefined>();
  const getOrCreateMarkDiagnostics = (
    markIndex: number,
    mark: Pick<IRPlotMark, 'id' | 'type'>,
  ): PlotWarningReporter | undefined => {
    if (markDiagnosticsCache.has(markIndex)) return markDiagnosticsCache.get(markIndex);
    const markView = plan.markDataViews.at(markIndex);
    const rows = markView?.markIndex === markIndex ? markView.dataView.rows : [];
    const reporter = warningCollector.forMark(markIndex, mark, rows);
    markDiagnosticsCache.set(markIndex, reporter);
    return reporter;
  };

  const markLowerRegistry = resolveMarkLowerRegistry(markLowers);
  const validatedMarkLowers = collectDeclaredMarkLowers(
    plan.declaredMarks,
    markLowerRegistry,
    getOrCreateMarkDiagnostics,
  );

  const locationCollector = collectFacts ? createPlotLocationCollector() : undefined;
  const registerDatumId: DatumIdRegistrar | undefined =
    provenance !== undefined && provenance.datumIdField !== undefined && provenance.plotId !== undefined
      ? createDatumIdRegistrar(provenance.datumIdField, provenance.plotId)
      : undefined;

  const rootMeta: JsonObject = provenance !== undefined ? buildRootMeta(provenance.dataReference) : {};
  const legendLayers = plan.legends.map(compiled =>
    withGuideMasterColor(emitCompiledLegendScope(compiled), guideMasterColor),
  );

  type MarkLayerContext = Readonly<{
    anchors: AnchorRegistry;
    targets: MarkTargetRegistry | undefined;
    containerMeta: JsonObject;
    scopeContext: JsonObject | undefined;
    offset: Vector2;
    frame: CoordinateFrame;
  }>;

  const lowerMarkLayer = (entry: CompiledFacetMarkEntry, layerContext: MarkLayerContext): IRChild | null => {
    const { view, compiledMark, channelResolution } = entry;
    const layer = lowerCompiledMark(compiledMark, channelResolution.channels, {
      markIndex: view.markIndex,
      plotId: node.id,
      ...(provenance !== undefined
        ? { provenance: { context: provenance, markIndex: view.markIndex, registerDatumId } }
        : {}),
      anchors: layerContext.anchors,
      targets: layerContext.targets,
      markLowerRegistry,
      resolvedMarkLower: validatedMarkLowers[view.markIndex],
      channelResolution,
      diagnostics: getOrCreateMarkDiagnostics(view.markIndex, view.mark),
      containerMeta: layerContext.containerMeta,
      scopeContext: layerContext.scopeContext,
      offset: layerContext.offset,
      markDataView: view,
      frame: layerContext.frame,
      locationCollector,
    });
    if (layer === null) return null;
    const scopedLayer =
      layerContext.scopeContext === undefined ? layer : withScopeContext(layer, layerContext.scopeContext);
    const zIndex = view.mark.zIndex ?? PlotLayerZIndex.Mark;
    return scopedLayer.type === 'coordinate' ? scopedLayer : { ...scopedLayer, zIndex };
  };

  type InputPlotSurfaceChildren = Readonly<{
    plotArea: BoundsRect;
    frame: CoordinateFrame | undefined;
    gridLayers: ReadonlyArray<IRScope>;
    markLayers: ReadonlyArray<IRChild>;
    axisLayers: ReadonlyArray<IRScope>;
    extraLayers?: ReadonlyArray<IRChild>;
    decorateGuide?: (layer: IRScope) => IRScope;
  }>;

  const composePlotSurfaceChildren = ({
    plotArea,
    frame,
    gridLayers,
    markLayers,
    axisLayers,
    extraLayers = [],
    decorateGuide = layer => withGuideMasterColor(layer, guideMasterColor),
  }: InputPlotSurfaceChildren): Array<IRChild> => {
    const backgroundNode = buildPlotBackgroundNode(plotArea, frame, resolvedTheme.plotArea?.fill, guideMasterColor);
    const borderNode = buildPlotAreaBorderNode(plotArea, frame, resolvedTheme.plotArea?.border, guideMasterColor);
    return [
      ...(backgroundNode ? [backgroundNode] : []),
      ...gridLayers.map(decorateGuide),
      ...markLayers,
      ...(borderNode ? [borderNode] : []),
      ...axisLayers.map(decorateGuide),
      ...extraLayers,
    ];
  };

  const finalizePlotCandidate = (children: Array<IRChild>, carrierRect?: BoundsRect): LoweredPlotCandidate => {
    warningCollector.seal();
    const warnings = warningCollector.flush();
    if (emitWarnings && options.onWarning !== undefined) {
      for (const warning of warnings) options.onWarning(warning);
    }
    const inner: IRScope = {
      type: 'scope',
      localNamespace: true,
      children,
      ...(provenance !== undefined ? { meta: rootMeta } : {}),
    };
    const child: IRChild =
      node.id === undefined
        ? inner
        : {
            type: 'scope',
            id: node.id,
            children: carrierRect === undefined ? [inner] : [inner, buildPlotAreaCarrier(node.id, carrierRect)],
          };
    return {
      child,
      plan,
      loweredFacts: locationCollector?.snapshot() ?? EMPTY_LOWERED_FACTS,
      warnings,
    };
  };

  if (plan.mode.kind === 'facet') {
    const { panels, headers, facetArea, contentSize } = plan.mode.facet;
    const panelScopes = panels.map((compiledPanel): IRScope => {
      const {
        panel,
        frameResolution,
        visibleAxisGuides,
        visibleAxisLayouts,
        axisFontSize,
        gridGuides,
        explicitGridGuides,
        panelContext,
        translateX,
        translateY,
        marks,
      } = compiledPanel;

      const panelAxisLayers = emitCoordinateAxisLayers(visibleAxisGuides, visibleAxisLayouts, {
        fontSize: axisFontSize,
        ...(provenance !== undefined ? { provenance } : {}),
      });
      const panelGridLayers = emitCoordinateGridLayers(
        frameResolution.frame,
        frameResolution.guides,
        { guides: gridGuides, axisTicksByRole: frameResolution.axisTicksByRole },
        {
          ...(provenance !== undefined ? { provenance } : {}),
          shouldRejectGrid: (guide: IRPlotAxisGuide) => explicitGridGuides.has(guide),
        },
      );

      const panelMeta: JsonObject = { source: 'plot', layer: 'facetPanel', facet: panel.facet.id };
      if (panel.row !== undefined) panelMeta.row = panel.row;
      if (panel.column !== undefined) panelMeta.column = panel.column;
      const panelContainerMeta: JsonObject = { ...rootMeta, ...panelMeta };

      const panelLayerContext: MarkLayerContext = {
        anchors: createAnchorRegistry({ plotId: node.id, generators: options.anchorIdGenerators }),
        targets: createMarkTargetRegistry(),
        containerMeta: panelContainerMeta,
        scopeContext: panelContext,
        offset: [translateX, translateY],
        frame: frameResolution.frame,
      };
      const markLayers: Array<IRChild> = [];

      // 分面面板内严格按图元声明顺序下沉与输出图层，不做根级 overlay 排序
      for (const entry of marks) {
        const layer = lowerMarkLayer(entry, panelLayerContext);
        if (layer !== null) markLayers.push(layer);
      }

      const base: IRScope = {
        type: 'scope',
        id: panel.id,
        localNamespace: true,
        meta: panelMeta,
        children: composePlotSurfaceChildren({
          plotArea: frameResolution.plotArea,
          frame: frameResolution.frame,
          gridLayers: panelGridLayers,
          markLayers,
          axisLayers: panelAxisLayers,
          decorateGuide: layer =>
            withGuideMasterColor(withFacetGuideContext(layer, panelContext, node.id, panel.id), guideMasterColor),
        }),
      };

      return translateX === 0 && translateY === 0
        ? base
        : { ...base, transforms: [{ kind: 'translate', x: translateX, y: translateY }] };
    });

    return finalizePlotCandidate([...panelScopes, ...headers.map(buildFacetHeaderScope), ...legendLayers], {
      x: facetArea.x,
      y: facetArea.y,
      width: contentSize.width,
      height: contentSize.height,
    });
  }

  const { scopedFrames, plotArea, defaultFrame, marks } = plan.mode.root;
  const anchorRegistry = createAnchorRegistry({ plotId: node.id, generators: options.anchorIdGenerators });
  const targetsByScope = new Map(
    plan.viewResolution.coordinateScopes.scopes.map(scope => [scope.id, createMarkTargetRegistry()]),
  );

  // 根作用域按声明序注册锚点/目标并下沉图元，再按 `(scopeSortZIndex, markIndex)` 稳定排序图层
  const markLayerEntries: Array<{ layer: IRChild; markIndex: number; scopeSortZIndex: number }> = [];
  for (const entry of marks) {
    const layer = lowerMarkLayer(entry, {
      anchors: anchorRegistry,
      targets: targetsByScope.get(entry.coordinateScopeId),
      containerMeta: rootMeta,
      scopeContext: entry.scopeContext,
      offset: [0, 0],
      frame: entry.frame,
    });
    if (layer !== null) {
      markLayerEntries.push({ layer, markIndex: entry.view.markIndex, scopeSortZIndex: entry.scopeSortZIndex });
    }
  }

  const markLayers = markLayerEntries
    .sort((a, b) => a.scopeSortZIndex - b.scopeSortZIndex || a.markIndex - b.markIndex)
    .map(entry => entry.layer);

  // z-order：背景 → 网格层 → marks → 边框 → 轴层 → legend
  const children = composePlotSurfaceChildren({
    plotArea,
    frame: defaultFrame,
    gridLayers: emitScopedGridLayers(scopedFrames),
    markLayers,
    axisLayers: emitScopedAxisLayers(scopedFrames),
    extraLayers: legendLayers,
  });

  return finalizePlotCandidate(children, hasPlotArea(defaultFrame) ? plotArea : undefined);
};

/** 完整执行单个 Plot 候选尺寸的「领域编译 → Core IR 下沉」管线 */
export const lowerPlotCandidate = (
  plotSource: IRPlot,
  datasets: Datasets,
  options: PlotLayoutOptions,
  effectiveTheme: CanonicalTheme = DEFAULT_CANONICAL_THEME,
  {
    lineageOptions,
    preparedData,
    collectFacts = false,
    emitWarnings = true,
  }: Readonly<{
    lineageOptions?: DataLineageOptions;
    preparedData?: PreparedPlotData;
    collectFacts?: boolean;
    emitWarnings?: boolean;
  }> = {},
): LoweredPlotCandidate => {
  const plan = compilePlotCandidate(plotSource, datasets, stripMarkLowersFromLayoutOptions(options), effectiveTheme, {
    lineageOptions,
    preparedData,
  });
  return lowerPlotToCore(plan, {
    ...(options.definitions?.markLowers === undefined ? {} : { markLowers: options.definitions.markLowers }),
    collectFacts,
    emitWarnings,
  });
};
