import type {
  DataValueSampleOptions,
  DataSourceIdentity,
  Datasets,
  DataRecord,
  IRDataTransformDeclaration,
} from '@retikz/data';
import { readFieldPath } from '@retikz/data';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';

import type {
  PlotAnchorResolution,
  PlotDatumLineage,
  PlotHostLineageMetadata,
  PlotHostLineageMetadataOptions,
  PlotLayoutLineage,
  PlotLineageAnchorResolution,
  PlotLineageLocator,
  PlotLineageLowerResult,
  PlotLineageOptions,
  PlotMarkDataLineage,
  PlotMarkLineage,
  PlotLineageRun,
  PlotScaleLineage,
  PlotSeriesLineage,
  PreparedPlotData,
} from '../contract';
import { readCoordinateScaleNames } from '../contract';
import { RetikzPlotError } from '../error';
import { resolveCoordinateRegistry, MARK_REGISTRY } from '../providers';
import type { ViewResolution } from '../resolve';
import {
  bindPositionFields,
  coordinateScopeIdOf,
  doesItemMatchFacet,
  isSingleMark,
  resolveFacetPanels,
  resolvePlotLineageOptions,
  resolveView,
} from '../resolve';
import type { IRPlot, IRPlotMark } from '../schemas';
import { CoordinateArrangementKind } from '../schemas';
import { formatFacetViewId } from '../shared';
import type { PlotDataArtifact, PlotStandaloneOptions } from './expand';
import { assertPreparedPlotDataMatchesScopes, lowerStandalonePlot } from './expand';
import { buildPlotLocatorFromDataArtifact, encodeFacetAddressValue, resolvePlotLocatorAvailability } from './locator';

/** `lowerPlotWithLineage` 与 `createPlotLineageLocator` 的运行时选项 */
export type PlotLineageLowerOptions = PlotStandaloneOptions & {
  /** Plot 溯源采集开关；设为 `false` 时关闭全部可选摘要，仅返回最小骨架 */
  lineage?: false | PlotLineageOptions;
  /** 宿主传入的可序列化溯源元数据 */
  hostLineageMetadata?: PlotHostLineageMetadata;
};

/** 把任意值裁剪成 JSON-safe metadata */
const toJsonValue = (value: unknown): JsonValue | undefined => {
  if (value === undefined) return undefined;
  if (value === null || typeof value === 'string' || isFiniteNumber(value) || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    const values = value.map(item => toJsonValue(item)).filter((item): item is JsonValue => item !== undefined);
    return values;
  }

  if (typeof value === 'object') {
    const out: Record<string, JsonValue> = {};

    for (const [key, item] of Object.entries(value)) {
      const json = toJsonValue(item);
      if (json !== undefined) out[key] = json;
    }

    return out;
  }

  return String(value);
};

/** 按已校验的编码目标路径记录字段；固定属性与非字段元数据不建立数据 lineage */
const markEncodingFields = (mark: IRPlotMark): PlotMarkLineage['encoding'] => {
  const out: NonNullable<PlotMarkLineage['encoding']> = [];
  const visit = (binding: unknown, channel: string): void => {
    if (typeof binding === 'string') {
      out.push({ channel, field: binding });
      return;
    }
    if (binding === undefined || binding === null || typeof binding !== 'object') return;
    if (!Array.isArray(binding) && ('value' in binding || 'edge' in binding)) return;
    if (!Array.isArray(binding) && 'field' in binding) {
      out.push({
        channel,
        field: binding.field as string,
        ...('scale' in binding ? { scale: binding.scale as string } : {}),
      });
      return;
    }
    for (const [target, value] of Object.entries(binding)) {
      if (
        target === 'channels' &&
        value !== undefined &&
        value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value)
      ) {
        for (const [customChannel, customBinding] of Object.entries(value)) {
          visit(customBinding, `${channel}.${customChannel}`);
        }
      } else {
        visit(value, `${channel}.${target}`);
      }
    }
  };
  const visitLinkTarget = (targetValue: unknown, channel: string): void => {
    if (
      targetValue === undefined ||
      targetValue === null ||
      typeof targetValue !== 'object' ||
      Array.isArray(targetValue)
    )
      return;
    if ('mark' in targetValue) {
      if ('key' in targetValue) {
        const key = (targetValue as { key: unknown }).key;
        if (key !== null && typeof key === 'object' && 'field' in key) {
          out.push({ channel: `${channel}.key`, field: (key as { field: string }).field });
        }
      }
      return;
    }
    if ('x' in targetValue) visit(targetValue, channel);
  };
  for (const [target, binding] of Object.entries(mark.encodings ?? {})) {
    if (target === 'channels' && binding !== undefined && typeof binding === 'object' && !Array.isArray(binding)) {
      for (const [channel, channelBinding] of Object.entries(binding)) visit(channelBinding, channel);
    } else if (target === 'from' || target === 'to') {
      visitLinkTarget(binding, target);
    } else if (target === 'steps' && Array.isArray(binding)) {
      for (let index = 0; index < binding.length; index += 1) {
        const step = binding[index] as Record<string, unknown>;
        for (const key of ['to', 'from', 'control', 'control1', 'control2', 'center'] as const) {
          if (key in step) visitLinkTarget(step[key], `steps.${index}.${key}`);
        }
        if (Array.isArray(step.points)) {
          for (let pointIndex = 0; pointIndex < step.points.length; pointIndex += 1) {
            visitLinkTarget(step.points[pointIndex], `steps.${index}.points.${pointIndex}`);
          }
        }
      }
    } else {
      visit(binding, target);
    }
  }
  return out;
};

/** 取 operation kind 列表 */
const operationKindsOf = (operations: Array<IRDataTransformDeclaration> | undefined): Array<string> =>
  operations?.map(declaration => declaration.operation.kind) ?? [];

/** 按字段白名单裁剪 mark rows */
const sampleRows = (rows: Array<DataRecord>, options: DataValueSampleOptions): Array<DataRecord> =>
  rows.slice(0, options.maxRows).map(row => {
    const out: DataRecord = {};
    for (const field of options.fields) out[field] = readFieldPath(row, field);
    return out;
  });

/** 按开关透传宿主 metadata */
const hostMetadataOf = (
  options: false | PlotHostLineageMetadataOptions,
  metadata: PlotHostLineageMetadata | undefined,
): PlotHostLineageMetadata | undefined => {
  if (options === false || metadata === undefined) return undefined;

  const out: PlotHostLineageMetadata = {};
  if (options.query) {
    if (metadata.queryId !== undefined) out.queryId = metadata.queryId;
    if (metadata.datasetVersion !== undefined) out.datasetVersion = metadata.datasetVersion;
  }

  if (options.ai?.planReference && metadata.aiPlanId !== undefined) out.aiPlanId = metadata.aiPlanId;
  if (options.ai?.promptReference && metadata.promptHash !== undefined) out.promptHash = metadata.promptHash;
  if (options.permission && metadata.permissionPolicyId !== undefined)
    out.permissionPolicyId = metadata.permissionPolicyId;
  if (options.extra && metadata.extra !== undefined) out.extra = metadata.extra;

  return Object.keys(out).length === 0 ? undefined : out;
};

/** 生成 layout lineage 摘要 */
const layoutLineageOf = (spec: IRPlot): PlotLayoutLineage => {
  const viewRegistry = spec.view;
  const coordinateViews = viewRegistry?.views?.map(view => view.id);
  const facets: NonNullable<PlotLayoutLineage['facets']> = [];
  const tracks: NonNullable<PlotLayoutLineage['tracks']> = [];
  for (const arrangement of viewRegistry?.arrangements ?? []) {
    if (arrangement.kind === CoordinateArrangementKind.Facet) {
      facets.push({ id: arrangement.id, view: formatFacetViewId(arrangement) });
    } else {
      tracks.push({ id: arrangement.id, count: arrangement.tracks.length });
    }
  }

  return {
    coordinateType: spec.coordinate?.type,
    hasView: spec.view !== undefined,
    ...(coordinateViews !== undefined && coordinateViews.length > 0 ? { coordinateViews } : {}),
    ...(facets.length > 0 ? { facets } : {}),
    ...(tracks.length > 0 ? { tracks } : {}),
  };
};

const scaleLineageOf = (
  spec: IRPlot,
  definitions: PlotLineageLowerOptions['definitions'],
  viewResolution?: ViewResolution,
): Array<PlotScaleLineage> => {
  const { coordinateScopes, facets } = viewResolution ?? resolveView(spec);
  const registry = resolveCoordinateRegistry(definitions?.coordinates);
  const byName = new Map<string, NonNullable<PlotScaleLineage['channels']>>();
  const facet = facets.at(0);
  const facetViewId = facet !== undefined ? formatFacetViewId(facet) : undefined;
  const coordinateByScopeId =
    facet === undefined
      ? new Map(coordinateScopes.scopes.map(scope => [scope.id, scope.coordinate] as const))
      : undefined;

  spec.marks.forEach((mark, markIndex) => {
    const operation =
      facet !== undefined
        ? mark.coordinateView === undefined || mark.coordinateView === facetViewId
          ? facet.coordinate
          : undefined
        : coordinateByScopeId?.get(coordinateScopeIdOf(mark, coordinateScopes.defaultScope));
    const definition = operation !== undefined ? registry.get(operation.type) : undefined;
    const scaleNames =
      operation !== undefined && definition !== undefined ? readCoordinateScaleNames(definition, operation) : undefined;
    for (const { channel, field, scale } of markEncodingFields(mark) ?? []) {
      const role = channel.startsWith('position.') ? channel.slice('position.'.length) : undefined;
      const name = scale ?? (role !== undefined ? scaleNames?.[role] : undefined);
      if (name === undefined) continue;
      const consumers = byName.get(name) ?? [];
      consumers.push({ markIndex, channel, field });
      byName.set(name, consumers);
    }
  });
  return spec.scales.map(scale => {
    const name = scale.name;
    const domain = 'domain' in scale ? toJsonValue(scale.domain) : undefined;
    const range = 'range' in scale ? toJsonValue(scale.range) : undefined;
    const channels = byName.get(name) ?? [];

    return {
      name,
      type: scale.type,
      ...(domain !== undefined ? { domain } : {}),
      ...(range !== undefined ? { range } : {}),
      ...(channels.length > 0 ? { channels } : {}),
    };
  });
};

/** 从 locator meta 生成 datum source identity */
const sourceIdentityOfMeta = (meta: Record<string, unknown>): DataSourceIdentity | undefined => {
  const sourceIndices = meta.sourceIndices;
  if (Array.isArray(sourceIndices) && sourceIndices.every((value): value is number => typeof value === 'number')) {
    const visible = sourceIndices.slice(0, 20);
    return {
      mode: 'summary',
      count: sourceIndices.length,
      indices: visible,
      truncated: visible.length < sourceIndices.length,
    };
  }

  const sourceIndex = meta.sourceIndex;

  return typeof sourceIndex === 'number'
    ? { mode: 'summary', count: 1, indices: [sourceIndex], truncated: false }
    : undefined;
};

/** 用 plot spec 与数据集生成 runtime-only lineage artifact */
const buildPlotLineage = (
  source: IRPlot,
  options: Pick<PlotLineageLowerOptions, 'lineage' | 'hostLineageMetadata' | 'definitions'>,
  dataArtifact:
    | PlotDataArtifact
    | (Pick<PlotDataArtifact, 'rootLineage' | 'markLineages' | 'markDataViews' | 'rootDataView'> & {
        viewResolution?: ViewResolution;
      }),
): PlotLineageLowerResult['lineage'] => {
  const lineageOptions = resolvePlotLineageOptions(options.lineage);
  const rootLineage = dataArtifact.rootLineage;
  const markLineages = dataArtifact.markLineages;
  if (rootLineage === undefined || markLineages === undefined) {
    throw new RetikzPlotError('plot lineage: lowering data artifact is missing lineage events');
  }

  const spec =
    'viewResolution' in dataArtifact
      ? { ...source, marks: dataArtifact.markDataViews.map(view => view.mark) }
      : bindPositionFields(source, options.definitions?.channels);
  const rootKinds = operationKindsOf(spec.transform);
  const markData: Array<PlotMarkDataLineage> = [];
  const marks: Array<PlotMarkLineage> = [];
  const hostMetadata =
    lineageOptions.hostMetadata === false
      ? undefined
      : hostMetadataOf(lineageOptions.hostMetadata, options.hostLineageMetadata);

  spec.marks.forEach((mark, markIndex) => {
    if (isSingleMark(mark, { registry: MARK_REGISTRY })) {
      marks.push({
        markIndex,
        markType: mark.type,
        ...(lineageOptions.markIdentity && mark.id !== undefined ? { markId: mark.id } : {}),
      });
      return;
    }
    const transform = mark.transforms;
    markData.push({ markIndex, events: markLineages[markIndex]?.events ?? [] });

    const markLineage: PlotMarkLineage = {
      markIndex,
      markType: mark.type,
    };
    if (lineageOptions.markIdentity && mark.id !== undefined) markLineage.markId = mark.id;
    if (lineageOptions.markEncoding) markLineage.encoding = markEncodingFields(mark);
    if (lineageOptions.transformScopes) {
      markLineage.transformScope = { root: rootKinds, mark: operationKindsOf(transform) };
    }

    if (lineageOptions.rowValues !== false) {
      const markRows =
        dataArtifact.markDataViews.find(markDataView => markDataView.markIndex === markIndex)?.dataView.rows ??
        dataArtifact.rootDataView.rows;
      markLineage.rowValues = sampleRows(markRows, lineageOptions.rowValues);
    }

    marks.push(markLineage);
  });

  return {
    ...(spec.id !== undefined ? { plotId: spec.id } : {}),
    dataReference: spec.data.reference,
    data: { root: rootLineage, marks: markData },
    marks,
    ...(lineageOptions.scaleMappings
      ? { scales: scaleLineageOf(spec, options.definitions, dataArtifact.viewResolution) }
      : {}),
    ...(lineageOptions.layoutContext ? { layout: layoutLineageOf(spec) } : {}),
    ...(hostMetadata !== undefined ? { hostMetadata } : {}),
  };
};

/**
 * 从已完成的数据准备结果中读取数据变换事件与行样本，构建 Plot 溯源产物
 * @param spec Plot IR 节点
 * @param prepared 与本次绘制共享的已准备数据结果
 * @param options 溯源采集开关与宿主元数据
 * @returns 完整的 Plot 溯源记录
 * @throws {RetikzPlotError} 当 `options.lineage.rowValues` 配置非法时抛出
 */
export const readPreparedPlotLineage = (
  spec: IRPlot,
  prepared: PreparedPlotData,
  options: Pick<PlotLineageLowerOptions, 'lineage' | 'hostLineageMetadata' | 'definitions'>,
): PlotLineageRun => {
  const view = resolveView(spec);
  const isFaceted = view.facets.length > 0;
  const scopeIds = new Set(view.coordinateScopes.scopes.map(scope => scope.id));
  const panels = isFaceted ? view.facets.flatMap(facet => resolveFacetPanels(facet, prepared.root.rows, scopeIds)) : [];
  assertPreparedPlotDataMatchesScopes(spec, prepared, isFaceted ? panels : undefined, MARK_REGISTRY);
  const rootDataView = prepared.root;
  const markLineages = spec.marks.map((mark, index) => {
    if (!isFaceted) return { events: prepared.marks[index]?.lineage?.events ?? [] };
    const matchedEvents = prepared.panels.flatMap((panel, panelIndex) => {
      const panelInfo = panels.at(panelIndex);
      if (panelInfo !== undefined && !doesItemMatchFacet(mark, panelInfo.facet)) return [];
      return panel[index]?.lineage?.events ?? [];
    });
    return {
      events: matchedEvents.length > 0 ? matchedEvents : (prepared.marks[index]?.lineage?.events ?? []),
    };
  });
  const sampling = options.lineage && options.lineage.rowValues;
  const markDataViews = !sampling
    ? []
    : spec.marks.map((mark, markIndex) => {
        const fallbackResult = prepared.marks[markIndex] ?? prepared.root;
        if (!isFaceted) return { mark, markIndex, dataView: fallbackResult };
        const rows: Array<DataRecord> = [];
        let model = fallbackResult.model;
        let matchedAnyPanel = false;
        for (const [panelIndex, panel] of prepared.panels.entries()) {
          const panelInfo = panels.at(panelIndex);
          if (panelInfo !== undefined && !doesItemMatchFacet(mark, panelInfo.facet)) continue;
          const entry = panel[markIndex];
          if (entry === undefined) continue;
          if (!matchedAnyPanel) {
            model = entry.model;
            matchedAnyPanel = true;
          }
          for (const row of entry.rows) {
            rows.push(row);
            if (rows.length >= sampling.maxRows) break;
          }
          if (rows.length >= sampling.maxRows) break;
        }
        return { mark, markIndex, dataView: matchedAnyPanel ? { rows, model } : fallbackResult };
      });
  return buildPlotLineage(spec, options, {
    rootDataView,
    rootLineage: prepared.root.lineage ?? { events: [] },
    markLineages,
    markDataViews,
    viewResolution: view,
  });
};

/**
 * 下沉单个 Plot IR 节点并同步生成运行时溯源记录
 * @param spec Plot IR 节点
 * @param datasets 外部数据集映射表
 * @param options 布局、扩展定义、主题与溯源选项
 * @param preparedData 可选的已准备数据结果；传入时跳过重复数据变换
 * @returns 包含下沉生成的 Core IR 子节点与完整溯源记录的结果
 * @throws {RetikzPlotError} 当溯源选项非法、数据集缺失或 Plot 下沉校验失败时抛出
 */
export const lowerPlotWithLineage = (
  spec: IRPlot,
  datasets: Datasets,
  options: PlotLineageLowerOptions,
  preparedData?: PreparedPlotData,
): PlotLineageLowerResult => {
  const lineageOptions = resolvePlotLineageOptions(options.lineage);
  const lowered = lowerStandalonePlot(spec, datasets, options, lineageOptions.data, preparedData);
  return { children: [lowered.child], lineage: buildPlotLineage(spec, options, lowered.dataArtifact) };
};

/**
 * 创建同时解析场景锚点与数据溯源信息的 Plot 定位器
 * @description 未传入 `preparedData` 且数据集缺失，或画布尺寸非法时与 `createPlotLocator` 一致返回恒返回 `null` 的空定位器
 * @param spec Plot IR 节点
 * @param datasets 外部数据集映射表
 * @param options 布局、扩展定义、主题与溯源选项
 * @param preparedData 可选的已准备数据结果；传入时跳过重复数据变换并复用已准备结果。为保留原始行 `sourceIdentity` 与数据变换事件，调用 `preparePlotData` 时须启用 `provenance: true`（及按需开启 `lineage`）
 * @returns 支持按数据项、系列值或点路径地址查询锚点与溯源信息的定位器
 * @throws {RetikzPlotError} 当溯源选项非法或 Plot 下沉校验失败时抛出
 */
export const createPlotLineageLocator = (
  spec: IRPlot,
  datasets: Datasets,
  options: PlotLineageLowerOptions,
  preparedData?: PreparedPlotData,
): PlotLineageLocator => {
  const { width, height, valid } = resolvePlotLocatorAvailability(spec, datasets, options, preparedData);
  if (!valid) {
    return {
      datum: () => null,
      series: () => null,
      resolve: () => null,
    };
  }
  const lineageOptions = resolvePlotLineageOptions(options.lineage);
  const lowered = lowerStandalonePlot(
    spec,
    datasets,
    { ...options, layout: { ...options.layout, width, height }, provenance: true, datumProvenance: true },
    lineageOptions.data,
    preparedData,
  );
  const locator = buildPlotLocatorFromDataArtifact(spec, options, lowered);
  const lineage = buildPlotLineage(spec, options, lowered.dataArtifact);

  const withLocatorAnchor = <T extends PlotDatumLineage | PlotSeriesLineage>(
    value: T,
    address: string | undefined,
    anchor: PlotAnchorResolution,
  ): T =>
    !lineageOptions.locatorAnchors || address === undefined ? value : { ...value, locatorAnchor: { address, anchor } };

  const wrapDatum = (
    address: string | undefined,
    anchor: PlotAnchorResolution | null,
  ): PlotLineageAnchorResolution | null => {
    if (anchor === null) return null;

    const meta = anchor.meta;
    if (typeof meta.markIndex !== 'number' || typeof meta.transformedIndex !== 'number') return null;

    const datumLineage: PlotDatumLineage = {
      queryKind: 'datum',
      markIndex: meta.markIndex,
      transformedIndex: meta.transformedIndex,
      sourceIdentity: sourceIdentityOfMeta(meta),
      mark: lineage.marks.find(mark => mark.markIndex === meta.markIndex),
    };

    return { anchor, lineage: withLocatorAnchor(datumLineage, address, anchor) };
  };

  const wrapSeries = (
    address: string | undefined,
    seriesValue: string | number,
    anchor: PlotAnchorResolution | null,
  ): PlotLineageAnchorResolution | null => {
    if (anchor === null) return null;

    const markIndex = anchor.meta.markIndex;
    const seriesLineage: PlotSeriesLineage = {
      queryKind: 'series',
      ...(typeof markIndex === 'number'
        ? { markIndex, mark: lineage.marks.find(mark => mark.markIndex === markIndex) }
        : {}),
      seriesValue,
    };

    return { anchor, lineage: withLocatorAnchor(seriesLineage, address, anchor) };
  };

  const prefix = spec.id === undefined ? '' : `${spec.id}.`;

  const seriesValueOfAddress = (address: string): string | undefined => {
    const parts = address.split('.');
    const rest = spec.id !== undefined && parts[0] === spec.id ? parts.slice(1) : parts;
    return rest.length === 2 && rest[0] === 'series' ? rest[1] : undefined;
  };

  // 地址语法不能表达所有组合条件，仅记录能回读原目标的地址
  const qualifiedAddress = (address: string, anchor: ReturnType<typeof locator.datum>): string | undefined => {
    if (!lineageOptions.locatorAnchors || anchor === null) return undefined;
    const resolved = locator.resolve(address);
    return resolved !== null &&
      resolved.meta.markIndex === anchor.meta.markIndex &&
      resolved.meta.coordinateView === anchor.meta.coordinateView &&
      isJsonStructurallyEqual(resolved.meta.facet, anchor.meta.facet) &&
      resolved.meta.track === anchor.meta.track
      ? address
      : undefined;
  };

  return {
    datum: (transformedIndex, opts) => {
      const anchor = locator.datum(transformedIndex, opts);
      const facet = opts?.facet;
      const facetSegment =
        facet?.row !== undefined && facet.column === undefined
          ? (() => {
              const encoded = encodeFacetAddressValue(facet.row);
              return encoded === undefined ? undefined : `facet.${facet.id}.row.${encoded}.`;
            })()
          : facet?.column !== undefined && facet.row === undefined
            ? (() => {
                const encoded = encodeFacetAddressValue(facet.column);
                return encoded === undefined ? undefined : `facet.${facet.id}.column.${encoded}.`;
              })()
            : undefined;
      const qualifier =
        opts?.coordinateView !== undefined
          ? `view.${opts.coordinateView}.`
          : opts?.track !== undefined
            ? `track.${opts.track}.`
            : (facetSegment ?? '');
      const address = `${prefix}${qualifier}datum.${transformedIndex}`;
      return wrapDatum(opts === undefined ? address : qualifiedAddress(address, anchor), anchor);
    },
    series: (value, opts) => {
      const anchor = locator.series(value, opts);
      const address = `${prefix}series.${String(value)}`;
      return wrapSeries(opts === undefined ? address : qualifiedAddress(address, anchor), value, anchor);
    },
    resolve: address => {
      const seriesValue = seriesValueOfAddress(address);
      return seriesValue === undefined
        ? wrapDatum(address, locator.resolve(address))
        : wrapSeries(address, seriesValue, locator.resolve(address));
    },
  };
};
