import type { CanonicalTheme, IRChild, IRScope } from '@retikz/core';
import { DEFAULT_CANONICAL_THEME } from '@retikz/core';
import type { DataLineageOptions, Datasets } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect, Vector2 } from '@retikz/math';

import type { CoordinateFrame, PreparedPlotData } from '../../contract';
import type { IRPlot, IRPlotAxisGuide } from '../../schemas';
import type { CompiledFacetMarkEntry, CompiledPlotPlan, CompiledScopedFrame, PlotLayoutOptions } from '../compile';
import { compilePlotCandidate, hasPlotArea } from '../compile';
import { PlotLayerZIndex } from '../layer';
import type { DatumIdRegistrar } from '../provenance';
import { buildRootMeta, createDatumIdRegistrar } from '../provenance';
import type { AnchorRegistry, MarkTargetResolution } from './anchors';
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
import { createPlotLocationCollector, EMPTY_LOWERED_FACTS } from './types';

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
        shouldRejectGrid: (guide: IRPlotAxisGuide) => scopeFrame.explicitDispatchedGridGuides.has(guide),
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

  const lowerMarkLayer = (
    entry: CompiledFacetMarkEntry,
    anchors: AnchorRegistry,
    targets: MarkTargetResolution | undefined,
    containerMeta: JsonObject,
    scopeContext: JsonObject | undefined,
    offset: Vector2,
    frame: CoordinateFrame,
  ): IRChild | null => {
    const { view, compiledMark, channelResolution, diagnostics } = entry;
    const layer = lowerCompiledMark(compiledMark, channelResolution.channels, {
      markIndex: view.markIndex,
      plotId: node.id,
      ...(provenance !== undefined
        ? { provenance: { context: provenance, markIndex: view.markIndex, registerDatumId } }
        : {}),
      anchors,
      targets,
      deliveries: getDeliveries(view.markIndex, channelResolution.bindings),
      diagnostics,
      containerMeta,
      scopeContext,
      offset,
      markDataView: view,
      frame,
      locationCollector,
    });
    if (layer === null) return null;
    const scopedLayer = scopeContext === undefined ? layer : withScopeContext(layer, scopeContext);
    return withLayerZIndex(scopedLayer, view.mark.zIndex ?? PlotLayerZIndex.Mark);
  };

  const composePlotSurfaceChildren = (
    plotArea: BoundsRect,
    frame: CoordinateFrame | undefined,
    gridLayers: ReadonlyArray<IRScope>,
    markLayers: ReadonlyArray<IRChild>,
    axisLayers: ReadonlyArray<IRScope>,
    extraLayers: ReadonlyArray<IRChild> = [],
    decorateGuide: (layer: IRScope) => IRScope = layer => withGuideMasterColor(layer, guideMasterColor),
  ): Array<IRChild> => {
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

  const finalize = (children: Array<IRChild>, carrierRect?: BoundsRect): LoweredPlotCandidate => {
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

      const panelAnchors = createAnchorRegistry({ plotId: node.id, generators: options.anchorIdGenerators });
      const panelTargets = createMarkTargetRegistry();
      const markLayers: Array<IRChild> = [];

      // 分面面板内严格按图元声明顺序下沉与输出图层，不做根级 overlay 排序
      for (const entry of marks) {
        const layer = lowerMarkLayer(
          entry,
          panelAnchors,
          panelTargets,
          panelContainerMeta,
          panelContext,
          [translateX, translateY],
          frameResolution.frame,
        );
        if (layer !== null) markLayers.push(layer);
      }

      const base: IRScope = {
        type: 'scope',
        id: panel.id,
        localNamespace: true,
        meta: panelMeta,
        children: composePlotSurfaceChildren(
          frameResolution.plotArea,
          frameResolution.frame,
          panelGridLayers,
          markLayers,
          panelAxisLayers,
          [],
          layer =>
            withGuideMasterColor(withFacetGuideContext(layer, panelContext, node.id, panel.id), guideMasterColor),
        ),
      };

      return translateX === 0 && translateY === 0
        ? base
        : { ...base, transforms: [{ kind: 'translate', x: translateX, y: translateY }] };
    });

    return finalize([...panelScopes, ...headers.map(buildFacetHeaderScope), ...legendLayers], {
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
    const layer = lowerMarkLayer(
      entry,
      anchorRegistry,
      targetsByScope.get(entry.coordinateScopeId),
      rootMeta,
      entry.scopeContext,
      [0, 0],
      entry.frame,
    );
    if (layer !== null) {
      markLayerEntries.push({ layer, markIndex: entry.view.markIndex, scopeSortZIndex: entry.scopeSortZIndex });
    }
  }

  const markLayers = markLayerEntries
    .sort((a, b) => a.scopeSortZIndex - b.scopeSortZIndex || a.markIndex - b.markIndex)
    .map(entry => entry.layer);

  // z-order：背景 → 网格层 → marks → 边框 → 轴层 → legend
  const children = composePlotSurfaceChildren(
    plotArea,
    defaultFrame,
    emitScopedGridLayers(scopedFrames),
    markLayers,
    emitScopedAxisLayers(scopedFrames),
    legendLayers,
  );

  return finalize(children, hasPlotArea(defaultFrame) ? plotArea : undefined);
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
