import type { CanonicalTheme, IRChild, IRScope } from '@retikz/core';
import { DEFAULT_CANONICAL_THEME } from '@retikz/core';
import type { DataLineageOptions, Datasets } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';

import type { PreparedPlotData } from '../../contract';
import { coordinateScopeIdOf } from '../../resolve';
import type { IRPlot, IRPlotAxisGuide } from '../../schemas';
import type { CompiledPlotPlan, CompiledScopedFrame, PlotLayoutOptions } from '../compile';
import { compilePlotCandidate, hasPlotArea } from '../compile';
import { PlotLayerZIndex } from '../layer';
import type { DatumIdRegistrar } from '../provenance';
import { buildRootMeta, createDatumIdRegistrar } from '../provenance';
import { createAnchorRegistry, createMarkTargetRegistry } from './anchors';
import { emitCompiledLegendScope, emitCoordinateAxisLayers, emitCoordinateGridLayers } from './guide';
import type { MarkChannelDeliveries } from './mark';
import { bindMarkChannelDeliveries, lowerCompiledMark } from './mark';
import {
  buildFacetHeaderScope,
  buildPlotAreaBorderNode,
  buildPlotAreaCarrier,
  buildPlotBackgroundNode,
  withFacetGuideContext,
  withGuideMasterColor,
  withScopeContext,
} from './surface';
import type { LoweredPlotCandidate } from './types';
import { createPlotLocationCollector, emptyPlotLoweredFacts } from './types';

const withLayerZIndex = (child: IRChild, zIndex: number): IRChild =>
  child.type === 'coordinate' ? child : { ...child, zIndex };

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
        ...(scopeFrame.hasExplicitGridFilter
          ? { shouldRejectGrid: (guide: IRPlotAxisGuide) => scopeFrame.explicitDispatchedGridGuides.has(guide) }
          : {}),
      },
    ).map(layer => withScopeContext(layer, scopeFrame.scopeContext)),
  );

/** `lowerPlotToCore` 发射选项 */
export type LowerPlotToCoreOptions = Readonly<{
  /** 是否在发射阶段正向收集定位事实（仅 Locator / Lineage 定位入口开启） */
  collectFacts?: boolean;
  /** 是否在封存告警后立即触发 `options.onWarning` 回调（Composite 延迟发布模式传 `false`） */
  emitWarnings?: boolean;
}>;

/** 将纯领域 `CompiledPlotPlan` 下沉为带 `localNamespace` 的 Core IR、可选正向定位事实与封存告警快照 */
export const lowerPlotToCore = (
  plan: CompiledPlotPlan,
  { collectFacts = false, emitWarnings = true }: LowerPlotToCoreOptions = {},
): LoweredPlotCandidate => {
  const { node, options, provenance, resolvedTheme, guideMasterColor, warningCollector } = plan;
  const locationCollector = collectFacts ? createPlotLocationCollector() : undefined;
  const registerDatumId: DatumIdRegistrar | undefined =
    provenance !== undefined && provenance.datumIdField !== undefined && provenance.plotId !== undefined
      ? createDatumIdRegistrar(provenance.datumIdField, provenance.plotId)
      : undefined;

  const deliveriesByMarkIndex = new Map<number, MarkChannelDeliveries>();
  const getDeliveries = (markIndex: number, bindings: Parameters<typeof bindMarkChannelDeliveries>[0]) => {
    let cached = deliveriesByMarkIndex.get(markIndex);
    if (cached === undefined) {
      cached = bindMarkChannelDeliveries(bindings);
      deliveriesByMarkIndex.set(markIndex, cached);
    }
    return cached;
  };

  const rootMeta: JsonObject = provenance !== undefined ? buildRootMeta(provenance.dataReference) : {};
  const legendLayers = plan.legends.map(compiled =>
    withGuideMasterColor(emitCompiledLegendScope(compiled), guideMasterColor),
  );

  const finalize = (child: IRChild): LoweredPlotCandidate => {
    warningCollector.seal();
    const warnings = warningCollector.flush();
    if (emitWarnings && options.onWarning !== undefined) {
      for (const warning of warnings) options.onWarning(warning);
    }
    return {
      child,
      plan,
      loweredFacts: locationCollector?.snapshot() ?? emptyPlotLoweredFacts(),
      warnings,
    };
  };

  if (plan.mode.kind === 'facet') {
    const { panels, headers, facetArea, contentSize } = plan.mode.facet;
    const panelScopes = panels.map((compiledPanel): IRScope => {
      const {
        panel,
        panelMarks,
        frameResolution,
        visibleAxisGuides,
        visibleAxisLayouts,
        axisFontSize,
        gridGuides,
        explicitGridGuides,
        hasExplicitGridFilter,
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
        {
          guides: gridGuides,
          axisTicksByRole: frameResolution.axisTicksByRole,
        },
        {
          ...(provenance !== undefined ? { provenance } : {}),
          ...(hasExplicitGridFilter
            ? { shouldRejectGrid: (guide: IRPlotAxisGuide) => explicitGridGuides.has(guide) }
            : {}),
        },
      );

      const backgroundNode = buildPlotBackgroundNode(
        frameResolution.plotArea,
        frameResolution.frame,
        resolvedTheme.plotArea?.fill,
        guideMasterColor,
      );
      const borderNode = buildPlotAreaBorderNode(
        frameResolution.plotArea,
        frameResolution.frame,
        resolvedTheme.plotArea?.border,
        guideMasterColor,
      );

      const panelMeta: JsonObject = { source: 'plot', layer: 'facetPanel', facet: panel.facet.id };
      if (panel.row !== undefined) panelMeta.row = panel.row;
      if (panel.column !== undefined) panelMeta.column = panel.column;
      const panelContainerMeta: JsonObject = { ...rootMeta, ...panelMeta };

      const panelAnchors = createAnchorRegistry({ plotId: node.id, generators: options.anchorIdGenerators });
      const panelTargets = createMarkTargetRegistry(panelMarks, node.marks);
      const markLayers: Array<IRChild> = [];

      // 分面面板内严格按图元声明顺序下沉与输出图层，不做根级 overlay 排序
      for (const entry of marks) {
        const { view, compiledMark, channelResolution, diagnostics } = entry;
        const layer = lowerCompiledMark(compiledMark, channelResolution.channels, {
          markIndex: view.markIndex,
          plotId: node.id,
          ...(provenance !== undefined
            ? { provenance: { context: provenance, markIndex: view.markIndex, registerDatumId } }
            : {}),
          anchors: panelAnchors,
          targets: panelTargets,
          deliveries: getDeliveries(view.markIndex, channelResolution.bindings),
          diagnostics,
          containerMeta: panelContainerMeta,
          scopeContext: panelContext,
          offset: [translateX, translateY],
          markDataView: view,
          frame: frameResolution.frame,
          coordinateProjection: frameResolution.projection,
          locationCollector,
        });
        if (layer === null) continue;
        const scopedLayer = withScopeContext(layer, panelContext);
        markLayers.push(withLayerZIndex(scopedLayer, view.mark.zIndex ?? PlotLayerZIndex.Mark));
      }

      const base: IRScope = {
        type: 'scope',
        id: panel.id,
        localNamespace: true,
        meta: panelMeta,
        children: [
          ...(backgroundNode ? [backgroundNode] : []),
          ...panelGridLayers.map(layer =>
            withGuideMasterColor(withFacetGuideContext(layer, panelContext, node.id, panel.id), guideMasterColor),
          ),
          ...markLayers,
          ...(borderNode ? [borderNode] : []),
          ...panelAxisLayers.map(layer =>
            withGuideMasterColor(withFacetGuideContext(layer, panelContext, node.id, panel.id), guideMasterColor),
          ),
        ],
      };

      if (translateX === 0 && translateY === 0) return base;
      return {
        ...base,
        transforms: [{ kind: 'translate', x: translateX, y: translateY }],
      };
    });

    const facetLabelScopes = headers.map(buildFacetHeaderScope);
    const children: Array<IRChild> = [...panelScopes, ...facetLabelScopes, ...legendLayers];
    const inner: IRScope = { type: 'scope', localNamespace: true, children };
    const innerContent: IRScope = provenance !== undefined ? { ...inner, meta: rootMeta } : inner;

    if (node.id === undefined) return finalize(innerContent);

    const plotAreaCarrier = buildPlotAreaCarrier(node.id, {
      x: facetArea.x,
      y: facetArea.y,
      width: contentSize.width,
      height: contentSize.height,
    });
    return finalize({ type: 'scope', id: node.id, children: [innerContent, plotAreaCarrier] });
  }

  const { scopedFrames, plotArea, defaultFrame, marks } = plan.mode.root;
  const axisLayers = emitScopedAxisLayers(scopedFrames);
  const gridLayers = emitScopedGridLayers(scopedFrames);

  const anchorRegistry = createAnchorRegistry({ plotId: node.id, generators: options.anchorIdGenerators });
  const { coordinateScopes } = plan.viewResolution;
  const targetsByScope = new Map(
    coordinateScopes.scopes.map(scope => [
      scope.id,
      createMarkTargetRegistry(
        node.marks.filter(mark => coordinateScopeIdOf(mark, coordinateScopes.defaultScope) === scope.id),
        node.marks,
      ),
    ]),
  );

  // 根作用域按声明序注册锚点/目标并下沉图元，再按 `(scopeSortZIndex, markIndex)` 稳定排序图层
  const markLayerEntries: Array<{ layer: IRChild; markIndex: number; scopeSortZIndex: number }> = [];
  for (const entry of marks) {
    const { view, coordinateScopeId, frame, projection, scopeContext, compiledMark, channelResolution, diagnostics } =
      entry;
    const layer = lowerCompiledMark(compiledMark, channelResolution.channels, {
      markIndex: view.markIndex,
      plotId: node.id,
      ...(provenance !== undefined
        ? { provenance: { context: provenance, markIndex: view.markIndex, registerDatumId } }
        : {}),
      anchors: anchorRegistry,
      targets: targetsByScope.get(coordinateScopeId),
      deliveries: getDeliveries(view.markIndex, channelResolution.bindings),
      diagnostics,
      containerMeta: rootMeta,
      scopeContext,
      offset: [0, 0],
      markDataView: view,
      frame,
      coordinateProjection: projection,
      locationCollector,
    });
    if (layer === null) continue;

    const scopedLayer = scopeContext === undefined ? layer : withScopeContext(layer, scopeContext);
    markLayerEntries.push({
      layer: withLayerZIndex(scopedLayer, view.mark.zIndex ?? PlotLayerZIndex.Mark),
      markIndex: view.markIndex,
      scopeSortZIndex: entry.scopeSortZIndex,
    });
  }

  const markLayers: Array<IRChild> = markLayerEntries
    .sort((a, b) => a.scopeSortZIndex - b.scopeSortZIndex || a.markIndex - b.markIndex)
    .map(entry => entry.layer);

  // z-order：背景 → 网格层 → marks → 边框 → 轴层 → legend
  const backgroundNode = buildPlotBackgroundNode(
    plotArea,
    defaultFrame,
    resolvedTheme.plotArea?.fill,
    guideMasterColor,
  );
  const borderNode = buildPlotAreaBorderNode(plotArea, defaultFrame, resolvedTheme.plotArea?.border, guideMasterColor);
  const children: Array<IRChild> = [
    ...(backgroundNode ? [backgroundNode] : []),
    ...gridLayers.map(layer => withGuideMasterColor(layer, guideMasterColor)),
    ...markLayers,
    ...(borderNode ? [borderNode] : []),
    ...axisLayers.map(layer => withGuideMasterColor(layer, guideMasterColor)),
    ...legendLayers,
  ];

  const inner: IRScope = { type: 'scope', localNamespace: true, children };
  const innerContent: IRScope = provenance !== undefined ? { ...inner, meta: rootMeta } : inner;
  if (node.id === undefined) return finalize(innerContent);
  if (!hasPlotArea(defaultFrame)) return finalize({ type: 'scope', id: node.id, children: [innerContent] });

  return finalize({
    type: 'scope',
    id: node.id,
    children: [innerContent, buildPlotAreaCarrier(node.id, plotArea)],
  });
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
  const plan = compilePlotCandidate(plotSource, datasets, options, effectiveTheme, {
    lineageOptions,
    preparedData,
  });
  return lowerPlotToCore(plan, { collectFacts, emitWarnings });
};
