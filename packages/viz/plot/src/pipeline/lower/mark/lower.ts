import type {
  IRChild,
  IRCoordinate,
  IRGraphicStyle,
  IRNode,
  IRNodeLabel,
  IRPath,
  IRPathLabel,
  IRScope,
  IRStep,
} from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import type { JsonObject, NonEmptyReadonlyArray } from '@retikz/foundation';
import type { Position, Vector2 } from '@retikz/math';
import { isFinitePoint } from '@retikz/math';

import type { CoordinateFrame, MarkChannels, MarkInstance } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotIntervalMark, IRPlotLinkMark, IRPlotMark, IRPlotPathMark, IRPlotPointMark } from '../../../schemas';
import { PlotMark } from '../../../schemas';
import type { CompiledMark, CompiledPathMark } from '../../compile';
import { buildSeriesPathMeta, formatIdentifierSlug } from '../../provenance';
import type { AnchorOwner } from '../anchors';
import type { CoreMarkLoweringContext, PlotLocationCollector } from '../types';
import { applyIsolatedLabelPatch } from './builtin-channels';
import type {
  MarkLowerContext,
  MarkLowerDatumPatchContext,
  MarkLowerEmittedEntry,
  MarkLowerNodePatchContext,
  MarkLowerOutput,
  MarkLowerPathPatchContext,
  MarkLowerPathSegmentPatchContext,
  PatchMarkLowerDefinition,
  ReplaceMarkLowerDefinition,
  MarkLowerPatchHandlers,
} from './contract';
import { bindMarkLowerPatchHandlers } from './contract';
import type { InternalPathSegment, MarkLowerItemReaders, InputPreparedMarkLower } from './prepare';
import { makeMarkLowerReaders, prepareMarkLowerInput } from './prepare';
import { resolveMarkLowerRegistry } from './registry';
import {
  attachMarkAnchor,
  attachMarkLayer,
  buildMarkInheritedMeta,
  buildRenderedDatumFact,
  decorateDatum,
  mergeDatumEffectiveMeta,
  ZERO_OFFSET,
} from './shared';
import type { NormalizedMarkLowerOutput } from './validate';
import { finalizeMarkLowerOutput, forEachNormalizedEntry, lookupAndValidateMarkLower } from './validate';

type InputDispatchReplace = Readonly<{
  definition: ReplaceMarkLowerDefinition<PlotMark>;
  compiled: CompiledMark;
  prepared: InputPreparedMarkLower;
  markIndex: number;
  frame: CoordinateFrame;
  channels: MarkChannels;
  readers: MarkLowerItemReaders;
  params: Readonly<JsonObject> | undefined;
}>;

type InputPatchExecution = Readonly<{
  definition: PatchMarkLowerDefinition;
  compiled: CompiledMark;
  prepared: InputPreparedMarkLower;
  normalized: NormalizedMarkLowerOutput;
  markIndex: number;
  frame: CoordinateFrame;
  readers: MarkLowerItemReaders;
  params: Readonly<JsonObject> | undefined;
}>;

type InputPathFinalization = Readonly<{
  compiled: CompiledPathMark;
  internalSegments: ReadonlyArray<InternalPathSegment>;
  normalized: NormalizedMarkLowerOutput;
  outerDefaults: IRScope['defaults'] | undefined;
  markLayerMeta: JsonObject | undefined;
  markContext: CoreMarkLoweringContext | undefined;
}>;

type InputDatumFinalization = Readonly<{
  compiled: Exclude<CompiledMark, CompiledPathMark>;
  prepared: Exclude<InputPreparedMarkLower, { kind: 'path' }>;
  normalized: NormalizedMarkLowerOutput;
  markIndex: number;
  isPatched: boolean;
  outerDefaults: IRScope['defaults'] | undefined;
  markLayerMeta: JsonObject | undefined;
  markContext: CoreMarkLoweringContext | undefined;
}>;

const wrapLowerError = (mark: IRPlotMark, lowerName: string, phase: string, cause: unknown): never => {
  if (cause instanceof RetikzPlotError) throw cause;
  throw new RetikzPlotError(`Mark "${mark.id ?? mark.type}" lower "${lowerName}": ${phase} failed`, { cause });
};

const applyResolvedScopeStyle = (
  defaults: IRScope['defaults'] | undefined,
  scopeStyle: IRGraphicStyle | undefined,
): IRScope['defaults'] | undefined => {
  if (scopeStyle === undefined) return defaults;
  return {
    ...defaults,
    style: mergeGraphicStyle(defaults?.style, scopeStyle),
  };
};

const isChildArray = (children: MarkLowerEmittedEntry['children']): children is NonEmptyReadonlyArray<IRChild> =>
  Array.isArray(children);

const isIRNode = (child: IRChild): child is IRNode => !('namespace' in child) && child.type === 'node';

const isIRPath = (child: IRChild): child is IRPath => !('namespace' in child) && child.type === 'path';

const visitEntryChildren = (children: MarkLowerEmittedEntry['children'], visit: (child: IRChild) => void): void => {
  if (isChildArray(children)) {
    for (const child of children) visit(child);
  } else {
    visit(children);
  }
};

const dispatchReplaceDefinition = ({
  definition,
  compiled,
  prepared,
  markIndex,
  frame,
  channels,
  readers,
  params,
}: InputDispatchReplace): MarkLowerOutput => {
  const shared = {
    markIndex,
    frame,
    params,
    ...(channels.defaultColor === undefined ? {} : { defaultColor: channels.defaultColor }),
    ...(channels.scopeStyle === undefined ? {} : { scopeStyle: channels.scopeStyle }),
    readItemChannel: readers.readItemChannel,
    readItemLabelChannel: readers.readItemLabelChannel,
    readItemText: readers.readItemText,
    readItemLabelText: readers.readItemLabelText,
    ...(readers.readSegmentPaint === undefined ? {} : { readSegmentPaint: readers.readSegmentPaint }),
    mergeGraphicStyle,
  };

  if (definition.mark === PlotMark.Point && compiled.kind === 'point' && prepared.kind === 'point') {
    const ctx: MarkLowerContext<typeof PlotMark.Point> = {
      ...shared,
      mark: compiled.mark,
      compiled: prepared.compiledInput,
    };
    return definition.lower(ctx);
  }
  if (definition.mark === PlotMark.Interval && compiled.kind === 'interval' && prepared.kind === 'interval') {
    const ctx: MarkLowerContext<typeof PlotMark.Interval> = {
      ...shared,
      mark: compiled.mark,
      compiled: prepared.compiledInput,
    };
    return definition.lower(ctx);
  }
  if (definition.mark === PlotMark.Path && compiled.kind === 'path' && prepared.kind === 'path') {
    const ctx: MarkLowerContext<typeof PlotMark.Path> = {
      ...shared,
      mark: compiled.mark,
      compiled: prepared.compiledInput,
    };
    return definition.lower(ctx);
  }
  if (definition.mark === PlotMark.Link && compiled.kind === 'link' && prepared.kind === 'link') {
    const ctx: MarkLowerContext<typeof PlotMark.Link> = {
      ...shared,
      mark: compiled.mark,
      compiled: prepared.compiledInput,
    };
    return definition.lower(ctx);
  }

  throw new RetikzPlotError(
    `plot: mark lower "${definition.name}" targets "${definition.mark}" marks, not "${compiled.mark.type}"`,
  );
};

const applyPatchHandlers = ({
  definition,
  compiled,
  prepared,
  normalized,
  markIndex,
  frame,
  readers,
  params,
}: InputPatchExecution): void => {
  const { mark } = compiled;
  let handlers: MarkLowerPatchHandlers;
  try {
    handlers = bindMarkLowerPatchHandlers(definition, params);
  } catch (cause) {
    throw wrapLowerError(mark, definition.name, 'parseParams', cause);
  }

  forEachNormalizedEntry(normalized, entry => {
    const itemIndex = entry.itemIndex;
    const channel = (name: string) => readers.readItemChannel(itemIndex, name);
    const labelChannel = (labelIndex: number, name: string) =>
      readers.readItemLabelChannel(itemIndex, labelIndex, name);

    if (prepared.kind === 'point' || prepared.kind === 'interval') {
      const { instance } = prepared.compiledInput.items[itemIndex];
      const nodeCtx: MarkLowerNodePatchContext = {
        mark: mark as IRPlotPointMark | IRPlotIntervalMark,
        markIndex,
        itemIndex,
        instance,
        row: instance.kind === 'row' ? instance.row : undefined,
        frame,
        params,
        channel,
        labelChannel,
        mergeGraphicStyle,
      };

      if (handlers.node !== undefined) {
        const nodeHandler = handlers.node;
        visitEntryChildren(entry.children, child => {
          if (!isIRNode(child)) return;
          try {
            nodeHandler(child, nodeCtx);
          } catch (cause) {
            throw wrapLowerError(mark, definition.name, 'node patch', cause);
          }
        });
      }

      if (handlers.nodeLabel !== undefined && entry.labels !== undefined) {
        const labelHandler = handlers.nodeLabel;
        for (const labelEntry of entry.labels) {
          applyIsolatedLabelPatch(
            labelEntry.label as IRNodeLabel,
            `Mark "${mark.id ?? mark.type}" label[${labelEntry.index}]`,
            draft => {
              labelHandler(draft, { ...nodeCtx, labelIndex: labelEntry.index });
            },
          );
        }
      }
      return;
    }

    let pathCtx: MarkLowerPathPatchContext;
    if (prepared.kind === 'path') {
      const segment = prepared.internalSegments[itemIndex];
      const segmentCtx: MarkLowerPathSegmentPatchContext = {
        mark: mark as IRPlotPathMark,
        markIndex,
        segmentIndex: itemIndex,
        rows: segment.rows,
        row: segment.rows[0],
        ...(segment.series === undefined ? {} : { series: segment.series }),
        frame,
        params,
        channel,
        labelChannel,
        mergeGraphicStyle,
      };
      pathCtx = segmentCtx;
    } else {
      const item = prepared.compiledInput.items[itemIndex];
      const linkCtx: MarkLowerDatumPatchContext<IRPlotLinkMark> = {
        mark: mark as IRPlotLinkMark,
        markIndex,
        itemIndex,
        instance: item.instance,
        row: item.instance.kind === 'row' ? item.instance.row : undefined,
        frame,
        params,
        channel,
        labelChannel,
        mergeGraphicStyle,
      };
      pathCtx = linkCtx;
    }

    if (handlers.path !== undefined) {
      const pathHandler = handlers.path;
      visitEntryChildren(entry.children, child => {
        if (!isIRPath(child)) return;
        try {
          pathHandler(child, pathCtx);
        } catch (cause) {
          throw wrapLowerError(mark, definition.name, 'path patch', cause);
        }
      });
    }

    if (handlers.pathLabel !== undefined && entry.labels !== undefined) {
      const labelHandler = handlers.pathLabel;
      for (const labelEntry of entry.labels) {
        applyIsolatedLabelPatch(
          labelEntry.label as IRPathLabel,
          `Mark "${mark.id ?? mark.type}" label[${labelEntry.index}]`,
          draft => {
            labelHandler(draft, { ...pathCtx, labelIndex: labelEntry.index });
          },
        );
      }
    }
  });
};

const recordPathSeriesEndpoints = (
  collector: PlotLocationCollector,
  steps: ReadonlyArray<IRStep>,
  pathMeta: JsonObject,
  offset: Vector2,
): void => {
  const markIndex = pathMeta.markIndex;
  const series = pathMeta.series;
  if (typeof markIndex !== 'number' || !Number.isInteger(markIndex)) return;
  if (typeof series !== 'string' && typeof series !== 'number') return;

  for (const step of steps) {
    if (!('to' in step) || !Array.isArray(step.to) || !isFinitePoint(step.to)) continue;
    collector.recordPathSeriesEndpoint({
      position: [step.to[0] + offset[0], step.to[1] + offset[1]],
      meta: pathMeta,
      markIndex,
    });
  }
};

const registerPathAnchorCoordinates = (
  compiled: CompiledPathMark,
  emittedRowIndices: ReadonlySet<number> | undefined,
  ctx: CoreMarkLoweringContext | undefined,
): Array<IRCoordinate> => {
  const { mark, anchorPoints } = compiled;
  if (mark.anchorId === undefined || ctx?.anchors === undefined || anchorPoints.length === 0) return [];

  const coordinates: Array<IRCoordinate> = [];
  for (const pointEntry of anchorPoints) {
    if (emittedRowIndices !== undefined && !emittedRowIndices.has(pointEntry.transformedIndex)) continue;
    const owner: AnchorOwner = {
      kind: 'row',
      markType: mark.type,
      markId: mark.id,
      markIndex: ctx.markIndex,
      transformedIndex: pointEntry.transformedIndex,
    };
    const identity = ctx.anchors.identify(
      mark.anchorId,
      { kind: 'row', row: pointEntry.row, transformedIndex: pointEntry.transformedIndex },
      owner,
    );
    coordinates.push(ctx.anchors.coordinate(identity.id, [pointEntry.position[0], pointEntry.position[1]], owner));
    ctx.targets?.register(identity, owner, 'coordinate');
  }
  return coordinates;
};

const finalizePathOutput = ({
  compiled,
  internalSegments,
  normalized,
  outerDefaults,
  markLayerMeta,
  markContext,
}: InputPathFinalization): IRChild | null => {
  const pathMark = compiled.mark;
  const locationCollector = markContext?.locationCollector;
  const offset = markContext?.offset ?? ZERO_OFFSET;
  const markProvenance = markContext?.provenance;
  const needsAnchors =
    pathMark.anchorId !== undefined && markContext?.anchors !== undefined && compiled.anchorPoints.length > 0;
  const trackEmittedSegments = needsAnchors || locationCollector !== undefined;
  const emittedSegmentIndices = trackEmittedSegments ? new Set<number>() : undefined;
  const renderedSeries =
    locationCollector !== undefined && markProvenance !== undefined && pathMark.encodings.series !== undefined
      ? new Set<string | number>()
      : undefined;
  const plotId = markProvenance?.context.plotId;

  const finalizePathChildren = (
    entries: ReadonlyArray<MarkLowerEmittedEntry>,
    groupSeries: string | number | undefined,
  ): Readonly<{ children: Array<IRChild>; baseId?: string; seriesMeta?: JsonObject }> => {
    const baseId =
      groupSeries !== undefined && plotId !== undefined
        ? `${plotId}.series.${formatIdentifierSlug(groupSeries)}`
        : undefined;
    const seriesMeta =
      groupSeries !== undefined && markProvenance !== undefined
        ? buildSeriesPathMeta(pathMark.type, markProvenance.markIndex, groupSeries)
        : undefined;
    const inheritedMeta =
      markLayerMeta !== undefined
        ? seriesMeta !== undefined
          ? mergeDatumEffectiveMeta(markLayerMeta, seriesMeta, markContext?.scopeContext)
          : markLayerMeta
        : undefined;

    const emittedChildren: Array<IRChild> = [];
    const emittedPaths: Array<IRPath> = [];

    for (const entry of entries) {
      emittedSegmentIndices?.add(entry.itemIndex);
      const segment = internalSegments[entry.itemIndex];
      const entrySeries = groupSeries ?? entry.series ?? segment.series;
      if (entrySeries !== undefined) renderedSeries?.add(entrySeries);

      const entrySeriesMeta =
        groupSeries === undefined && entrySeries !== undefined && markProvenance !== undefined
          ? buildSeriesPathMeta(pathMark.type, markProvenance.markIndex, entrySeries)
          : undefined;
      const entryInheritedMeta =
        markLayerMeta !== undefined && entrySeriesMeta !== undefined
          ? mergeDatumEffectiveMeta(markLayerMeta, entrySeriesMeta, markContext?.scopeContext)
          : inheritedMeta;

      visitEntryChildren(entry.children, child => {
        emittedChildren.push(child);
        if (isIRPath(child)) {
          emittedPaths.push(child);
          if (locationCollector !== undefined && entryInheritedMeta !== undefined) {
            recordPathSeriesEndpoints(
              locationCollector,
              child.children,
              mergeDatumEffectiveMeta(entryInheritedMeta, child.meta, markContext?.scopeContext),
              offset,
            );
          }
        }
      });
    }

    if (baseId !== undefined && emittedPaths.length > 1) {
      for (let index = 0; index < emittedPaths.length; index += 1) {
        emittedPaths[index].id = `${baseId}.segment.${index + 1}`;
      }
    }

    return {
      children: emittedChildren,
      ...(baseId === undefined ? {} : { baseId }),
      ...(seriesMeta === undefined ? {} : { seriesMeta }),
    };
  };

  const layerChildren: Array<IRChild> = [];
  if (normalized.groups !== undefined) {
    for (const group of normalized.groups) {
      if (group.entries.length === 0) continue;
      const finalized = finalizePathChildren(group.entries, group.series);
      if (finalized.children.length === 0) continue;
      layerChildren.push({
        type: 'scope',
        ...(finalized.baseId === undefined ? {} : { id: finalized.baseId }),
        ...(finalized.seriesMeta === undefined ? {} : { meta: finalized.seriesMeta }),
        ...(group.defaults === undefined ? {} : { defaults: group.defaults }),
        children: finalized.children,
      });
    }
  } else if (normalized.entries !== undefined) {
    layerChildren.push(...finalizePathChildren(normalized.entries, undefined).children);
  }

  if (layerChildren.length === 0) return null;

  // 全发射保持既有行为等价；仅当外部 replace 跳过至少一个分段且存在定位或锚点消费者时按已发射分段行并集过滤
  let emittedRowIndices: Set<number> | undefined;
  if (emittedSegmentIndices !== undefined && emittedSegmentIndices.size < internalSegments.length) {
    emittedRowIndices = new Set<number>();
    for (const segmentIndex of emittedSegmentIndices) {
      for (const rowIndex of internalSegments[segmentIndex].rowIndices) {
        emittedRowIndices.add(rowIndex);
      }
    }
  }

  if (locationCollector !== undefined && markContext?.markDataView !== undefined && markContext.frame !== undefined) {
    locationCollector.recordPathScope({
      markDataView: markContext.markDataView,
      frame: markContext.frame,
      offset,
      ...(markContext.scopeContext === undefined ? {} : { scopeContext: markContext.scopeContext }),
      ...(renderedSeries === undefined ? {} : { renderedSeries }),
      ...(emittedRowIndices === undefined ? {} : { emittedRowIndices }),
    });
  }

  const coordinates = registerPathAnchorCoordinates(compiled, emittedRowIndices, markContext);
  const layer: IRScope = {
    type: 'scope',
    children: coordinates.length === 0 ? layerChildren : [...coordinates, ...layerChildren],
    ...(outerDefaults === undefined ? {} : { defaults: outerDefaults }),
  };
  return attachMarkLayer(layer, pathMark, markContext);
};

const finalizeDatumOutput = ({
  compiled,
  prepared,
  normalized,
  markIndex,
  isPatched,
  outerDefaults,
  markLayerMeta,
  markContext,
}: InputDatumFinalization): IRChild | null => {
  const { mark } = compiled;
  const locationCollector = markContext?.locationCollector;
  const offset = markContext?.offset ?? ZERO_OFFSET;
  const markProvenance = markContext?.provenance;
  const collectDatumProvenance = markProvenance?.context.datumProvenance === true;
  const compiledIntervalSeriesAnchors: Array<Readonly<{ seriesValue: unknown; anchorPosition: Position }>> | undefined =
    compiled.kind === 'interval' && locationCollector !== undefined && compiled.mark.encodings?.series !== undefined
      ? []
      : undefined;

  const emitDatumEntry = (entry: MarkLowerEmittedEntry, target: Array<IRChild>): void => {
    const itemIndex = entry.itemIndex;
    let instance: MarkInstance;
    let seriesValue: unknown;
    let fallbackPointPosition: Position | undefined;

    if (prepared.kind === 'point') {
      const item = prepared.compiledInput.items[itemIndex];
      instance = item.instance;
      seriesValue = entry.series;
      fallbackPointPosition = item.position;
    } else if (prepared.kind === 'interval') {
      const item = prepared.compiledInput.items[itemIndex];
      instance = item.instance;
      seriesValue = collectDatumProvenance ? item.seriesValue : undefined;
      if (compiledIntervalSeriesAnchors !== undefined && instance.kind === 'row' && item.seriesValue != null) {
        const anchorBase = entry.locatorPosition ?? item.geometry.anchor ?? item.geometry.position;
        compiledIntervalSeriesAnchors.push({
          seriesValue: item.seriesValue,
          anchorPosition: [anchorBase[0] + offset[0], anchorBase[1] + offset[1]],
        });
      }
    } else {
      const item = prepared.compiledInput.items[itemIndex];
      instance = item.instance;
      seriesValue = entry.series;
    }

    const transformedIndex = instance.kind === 'row' ? instance.transformedIndex : undefined;
    const decorateIfRow = <T extends IRNode | IRPath | IRScope>(nodeOrScope: T): T =>
      instance.kind === 'row'
        ? decorateDatum(
            nodeOrScope,
            {
              row: instance.row,
              transformedIndex: instance.transformedIndex,
              markType: mark.type,
              ...(seriesValue === undefined ? {} : { seriesValue }),
            },
            markProvenance,
          )
        : nodeOrScope;

    const recordFact = (
      basePosition: Position | undefined,
      entity: Pick<IRNode | IRPath | IRScope, 'meta' | 'id'>,
    ): void => {
      if (basePosition === undefined) return;
      const fact = buildRenderedDatumFact({
        basePosition,
        entity,
        transformedIndex,
        markIndex,
        markLayerMeta,
        ctx: markContext,
      });
      if (fact !== undefined) locationCollector?.recordDatumFact(fact);
    };

    // 情况 A：显式指定 `anchorTarget`
    if (entry.anchorTarget !== undefined) {
      const decorated = attachMarkAnchor(decorateIfRow(entry.anchorTarget), mark, instance, markContext);
      if (isChildArray(entry.children)) {
        for (const child of entry.children) {
          target.push(child === entry.anchorTarget ? decorated : child);
        }
      } else {
        target.push(decorated);
      }
      const basePos =
        entry.locatorPosition ?? (Array.isArray(decorated.position) ? decorated.position : fallbackPointPosition);
      recordFact(basePos, decorated);
      return;
    }

    // 情况 B：单个顶层 `IRNode` 或 `IRPath`
    const singleChild = isChildArray(entry.children)
      ? entry.children.length === 1
        ? entry.children[0]
        : undefined
      : entry.children;
    if (singleChild !== undefined && (isIRNode(singleChild) || isIRPath(singleChild))) {
      const finalized = attachMarkAnchor(decorateIfRow(singleChild), mark, instance, markContext);
      let basePos: Position | undefined;
      if (isIRNode(finalized)) {
        if (isPatched) {
          if (Array.isArray(finalized.position)) {
            basePos = entry.locatorPosition ?? finalized.position;
          }
        } else {
          basePos = entry.locatorPosition ?? (Array.isArray(finalized.position) ? finalized.position : undefined);
        }
      } else {
        basePos = entry.locatorPosition;
        if (basePos === undefined) {
          const firstMove = finalized.children.find((step: IRStep) => step.kind === 'move');
          if (firstMove !== undefined && Array.isArray(firstMove.to)) {
            basePos = firstMove.to;
          }
        }
      }
      recordFact(basePos, finalized);
      target.push(finalized);
      return;
    }

    // 情况 C：多子元素或 `IRScope`（无显式 `anchorTarget`）→ 外层包 `IRScope` 承载 `datumProvenance`，必要时同位置注册坐标锚点
    const fallbackPos = entry.locatorPosition ?? fallbackPointPosition;
    const scopeChildren: Array<IRChild> = isChildArray(entry.children) ? [...entry.children] : [entry.children];
    let coordinateAnchorId: string | undefined;

    if (
      mark.anchorId !== undefined &&
      markContext?.anchors !== undefined &&
      fallbackPos !== undefined &&
      isFinitePoint(fallbackPos)
    ) {
      const owner: AnchorOwner = {
        markType: mark.type,
        markId: mark.id,
        markIndex,
        ...(instance.kind === 'single'
          ? { kind: 'single' }
          : { kind: 'row', transformedIndex: instance.transformedIndex }),
      };
      const identity = markContext.anchors.identify(mark.anchorId, instance, owner);
      const coord = markContext.anchors.coordinate(identity.id, [fallbackPos[0], fallbackPos[1]], owner);
      markContext.targets?.register(identity, owner, 'coordinate');
      scopeChildren.unshift(coord);
      coordinateAnchorId = identity.id;
    }

    const wrapperScope = decorateIfRow<IRScope>({
      type: 'scope',
      children: scopeChildren,
    });

    const factEntity =
      wrapperScope.id === undefined && coordinateAnchorId !== undefined
        ? { meta: wrapperScope.meta, id: coordinateAnchorId }
        : wrapperScope;
    recordFact(fallbackPos, factEntity);
    target.push(wrapperScope);
  };

  const layerChildren: Array<IRChild> = [];
  if (normalized.groups !== undefined) {
    for (const group of normalized.groups) {
      const groupChildren: Array<IRChild> = [];
      for (const entry of group.entries) {
        emitDatumEntry(entry, groupChildren);
      }
      if (groupChildren.length === 0) continue;
      layerChildren.push({
        type: 'scope',
        ...(group.defaults === undefined ? {} : { defaults: group.defaults }),
        children: groupChildren,
      });
    }
  } else if (normalized.entries !== undefined) {
    for (const entry of normalized.entries) {
      emitDatumEntry(entry, layerChildren);
    }
  }

  if (layerChildren.length === 0) return null;

  if (
    compiled.kind === 'interval' &&
    locationCollector !== undefined &&
    compiledIntervalSeriesAnchors !== undefined &&
    compiledIntervalSeriesAnchors.length > 0
  ) {
    locationCollector.recordIntervalSeriesScope({
      markIndex,
      markType: mark.type,
      ...(markContext?.scopeContext === undefined ? {} : { scopeContext: markContext.scopeContext }),
      entries: compiledIntervalSeriesAnchors,
    });
  }

  const layer: IRScope = {
    type: 'scope',
    children: layerChildren,
    ...(outerDefaults === undefined ? {} : { defaults: outerDefaults }),
  };

  return attachMarkLayer(layer, mark, markContext);
};

/** 将已编译的纯领域图元经统一一等公民 `MarkLowerDefinition` 协议下沉为 Core IR 图层 Scope */
export const lowerCompiledMark = (
  compiled: CompiledMark,
  channels: MarkChannels = {},
  markContext?: CoreMarkLoweringContext,
): IRChild | null => {
  const { mark } = compiled;
  const markIndex = markContext?.markIndex ?? ('markIndex' in compiled ? compiled.markIndex : 0);
  const registry = markContext?.markLowerRegistry ?? resolveMarkLowerRegistry();
  const { definition, params } =
    markContext?.resolvedMarkLower ?? lookupAndValidateMarkLower(mark, markIndex, registry);
  const frame =
    markContext?.frame ??
    (compiled.kind === 'point' || (compiled.kind === 'link' && compiled.mode === 'steps') ? compiled.frame : undefined);
  if (frame === undefined) {
    throw new RetikzPlotError(`plot: lowering mark "${mark.id ?? mark.type}" requires a coordinate frame`);
  }

  const prepared = prepareMarkLowerInput(compiled, markContext);
  if (prepared === null) return null;

  const readers = makeMarkLowerReaders(compiled, prepared, channels, markContext);

  let rawOutput: MarkLowerOutput;
  let outputOwnerName: string;

  if (definition.mode === 'replace') {
    outputOwnerName = definition.name;
    try {
      rawOutput = dispatchReplaceDefinition({
        definition,
        compiled,
        prepared,
        markIndex,
        frame,
        channels,
        readers,
        params,
      });
    } catch (cause) {
      throw wrapLowerError(mark, definition.name, 'lower execution', cause);
    }
  } else {
    const builtinDefinition = registry.get(mark.type) as ReplaceMarkLowerDefinition<PlotMark>;
    outputOwnerName = builtinDefinition.name;
    rawOutput = dispatchReplaceDefinition({
      definition: builtinDefinition,
      compiled,
      prepared,
      markIndex,
      frame,
      channels,
      readers,
      params: undefined,
    });
  }

  const normalized = finalizeMarkLowerOutput(rawOutput, prepared.itemCount, markIndex, outputOwnerName);
  if (normalized === null) return null;

  if (definition.mode === 'patch') {
    applyPatchHandlers({
      definition,
      compiled,
      prepared,
      normalized,
      markIndex,
      frame,
      readers,
      params,
    });
  }

  const markLayerMeta =
    markContext?.locationCollector !== undefined ? buildMarkInheritedMeta(mark, markContext) : undefined;
  const outerDefaults = applyResolvedScopeStyle(normalized.defaults, channels.scopeStyle);

  if (compiled.kind === 'path' && prepared.kind === 'path') {
    return finalizePathOutput({
      compiled,
      internalSegments: prepared.internalSegments,
      normalized,
      outerDefaults,
      markLayerMeta,
      markContext,
    });
  }

  if (compiled.kind !== 'path' && prepared.kind !== 'path') {
    return finalizeDatumOutput({
      compiled,
      prepared,
      normalized,
      markIndex,
      isPatched: definition.mode === 'patch',
      outerDefaults,
      markLayerMeta,
      markContext,
    });
  }

  return null;
};
