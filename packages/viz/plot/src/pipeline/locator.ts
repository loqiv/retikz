import type { IRChild, IRNode, IRPath, IRScope } from '@retikz/core';
import { readSourceIndex, readSourceIndices, readFieldPath } from '@retikz/data';
import type { DataRecord, Datasets } from '@retikz/data';
import { isRecord } from '@retikz/foundation';
import type { JsonObject } from '@retikz/foundation';
import type { Position, Vector2 } from '@retikz/math';

import type {
  IntervalContext,
  PlotAnchorResolution,
  PlotFacetLocatorOptions,
  PlotLocator,
  PlotLocatorOptions,
  PreparedPlotData,
} from '../contract';
import type { CellProjectionResolverEntry } from '../providers';
import {
  buildIntervalContext,
  collectCellProjectionResolvers,
  MARK_REGISTRY,
  projectIntervalCellGeometry,
} from '../providers';
import { doesFacetValueMatch, parseCoordinateProjection, resolveDatumAnchor } from '../resolve';
import type { IRPlot, IRPlotMark } from '../schemas';
import { PlotMark } from '../schemas';
import { DEFAULT_PLOT_HEIGHT, DEFAULT_PLOT_WIDTH } from '../shared';
import type {
  PlotDataArtifactLowerResult,
  PlotStandaloneOptions,
  PlotsLoweringOptions,
  PlotStructuralScope,
} from './expand';
import { lowerStandalonePlot } from './expand';
import type { ProvenanceContext } from './provenance';
import { buildDatumMeta } from './provenance';

type FacetAddressScalar = string | number | boolean | null;
type FacetAddressValue = FacetAddressScalar | ReadonlyArray<FacetAddressScalar>;

const CANONICAL_NUMBER_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const LONE_SURROGATE_TOKEN_RE = /%u([0-9A-Fa-f]{4})/g;

/** 可逆编码任意 JS 字符串（含孤立 UTF-16 代理项与点号），绝不抛 URIError */
const encodeAddressComponent = (raw: string): string => {
  let out = '';
  for (let index = 0; index < raw.length; index += 1) {
    const code = raw.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = index + 1 < raw.length ? raw.charCodeAt(index + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += encodeURIComponent(raw.slice(index, index + 2));
        index += 1;
      } else {
        out += `%u${code.toString(16).toUpperCase().padStart(4, '0')}`;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      out += `%u${code.toString(16).toUpperCase().padStart(4, '0')}`;
      continue;
    }
    const char = raw[index];
    out += char === '.' ? '%2E' : encodeURIComponent(char);
  }
  return out;
};

/** 严格解码由 `encodeAddressComponent` 生成的段，非法转义返回 `undefined` */
const decodeAddressComponent = (encoded: string): string | undefined => {
  try {
    let out = '';
    let lastIndex = 0;
    LONE_SURROGATE_TOKEN_RE.lastIndex = 0;
    for (
      let match = LONE_SURROGATE_TOKEN_RE.exec(encoded);
      match !== null;
      match = LONE_SURROGATE_TOKEN_RE.exec(encoded)
    ) {
      out += decodeURIComponent(encoded.slice(lastIndex, match.index));
      out += String.fromCharCode(Number.parseInt(match[1], 16));
      lastIndex = match.index + match[0].length;
    }
    out += decodeURIComponent(encoded.slice(lastIndex));
    return out;
  } catch {
    return undefined;
  }
};

const isPlainFacetSegment = (value: string): boolean => {
  if (value.length === 0 || value.startsWith('~') || /[.%,]/.test(value)) return false;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = index + 1 < value.length ? value.charCodeAt(index + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        index += 1;
        continue;
      }
      return false;
    }
    if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return true;
};

const encodeFacetScalarSegment = (value: FacetAddressScalar): string | undefined => {
  if (value === null) return '~null';
  if (typeof value === 'boolean') return value ? '~b:true' : '~b:false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return undefined;
    return `~n:${encodeAddressComponent(String(Object.is(value, -0) ? 0 : value))}`;
  }
  return isPlainFacetSegment(value) ? value : `~s:${encodeAddressComponent(value)}`;
};

const decodeFacetScalarSegment = (segment: string): FacetAddressScalar | undefined => {
  if (segment.length === 0) return undefined;
  if (!segment.startsWith('~')) return segment;
  if (segment === '~null') return null;
  if (segment === '~b:true') return true;
  if (segment === '~b:false') return false;
  if (segment.startsWith('~n:')) {
    const raw = decodeAddressComponent(segment.slice(3));
    if (raw === undefined || !CANONICAL_NUMBER_RE.test(raw)) return undefined;
    const numeric = Number(raw);
    if (!Number.isFinite(numeric) || Object.is(numeric, -0)) return undefined;
    return numeric;
  }
  if (segment.startsWith('~s:')) return decodeAddressComponent(segment.slice(3));
  return undefined;
};

const isFacetTuple = (value: FacetAddressValue): value is ReadonlyArray<FacetAddressScalar> => Array.isArray(value);

/** 将分面键值编码为不含点号且保持类型可逆的地址段；普通安全字符串保持原样 */
export const encodeFacetAddressValue = (value: FacetAddressValue): string | undefined => {
  if (!isFacetTuple(value)) return encodeFacetScalarSegment(value);
  const parts: Array<string> = [];
  for (const item of value) {
    const encoded = encodeFacetScalarSegment(item);
    if (encoded === undefined) return undefined;
    parts.push(encoded);
  }
  return parts.length === 0 ? undefined : `~t:${parts.join(',')}`;
};

/** 将分面地址段可逆解码为原始类型键值；非法编码或未知前缀返回 `undefined` */
export const decodeFacetAddressValue = (segment: string): PlotFacetLocatorOptions['row'] | undefined => {
  if (!segment.startsWith('~t:')) return decodeFacetScalarSegment(segment);
  const body = segment.slice(3);
  if (body.length === 0) return undefined;
  const decoded: Array<FacetAddressScalar> = [];
  for (const token of body.split(',')) {
    const scalar = decodeFacetScalarSegment(token);
    if (scalar === undefined) return undefined;
    decoded.push(scalar);
  }
  return decoded;
};

/** 取某 mark 的 series 字段名（无则 undefined）；只有 path / interval 含 series */
const seriesFieldOf = (mark: IRPlotMark): string | undefined =>
  mark.type === PlotMark.Path || mark.type === PlotMark.Interval ? mark.encodings?.series : undefined;

type RenderDatumEntry = PlotAnchorResolution & {
  transformedIndex: number;
  markIndex: number;
};

type RenderSeriesEntry = PlotAnchorResolution & {
  markIndex: number;
};

const isScope = (child: IRChild): child is IRScope => child.type === 'scope';

const isNode = (child: IRChild): child is IRNode => child.type === 'node';

const isPath = (child: IRChild): child is IRPath => child.type === 'path';

const mergeMeta = (parent: JsonObject, own: JsonObject | undefined): JsonObject => ({
  ...parent,
  ...(own ?? {}),
});

const translateOffsetOf = (scope: IRScope): Vector2 => {
  let x = 0;
  let y = 0;

  for (const transform of scope.transforms ?? []) {
    if (transform.kind !== 'translate') continue;
    x += transform.x;
    y += transform.y;
  }

  return [x, y];
};

/** 从已下沉 datum Node 读取节点屏幕位置 */
const renderDatumPositionOf = (node: IRNode, offset: Vector2): Position | null =>
  Array.isArray(node.position) ? [node.position[0] + offset[0], node.position[1] + offset[1]] : null;

const collectRenderDatumEntries = (
  child: IRChild,
  parentMeta: JsonObject = {},
  offset: Vector2 = [0, 0],
): Array<RenderDatumEntry> => {
  if (isNode(child) || isPath(child)) {
    const meta = mergeMeta(parentMeta, child.meta);
    const transformedIndex = meta.transformedIndex;
    const markIndex = meta.markIndex;
    if (typeof transformedIndex !== 'number' || !Number.isInteger(transformedIndex)) return [];
    if (typeof markIndex !== 'number' || !Number.isInteger(markIndex)) return [];

    const start = isPath(child) ? child.children.find(step => step.kind === 'move') : undefined;
    const position: Position | null = isNode(child)
      ? renderDatumPositionOf(child, offset)
      : start !== undefined && Array.isArray(start.to)
        ? [start.to[0] + offset[0], start.to[1] + offset[1]]
        : null;
    if (position === null) return [];

    const entry: RenderDatumEntry = {
      position,
      meta,
      transformedIndex,
      markIndex,
    };

    return child.id !== undefined ? [{ ...entry, id: child.id }] : [entry];
  }

  if (!isScope(child)) return [];

  const meta = mergeMeta(parentMeta, child.meta);
  const [dx, dy] = translateOffsetOf(child);
  const nextOffset: Vector2 = [offset[0] + dx, offset[1] + dy];

  return child.children.flatMap(item => collectRenderDatumEntries(item, meta, nextOffset));
};

/** 从已下沉 Path endpoint 收集带 series / facet context 的结构锚点 */
const collectRenderSeriesEntries = (
  child: IRChild,
  parentMeta: JsonObject = {},
  offset: Vector2 = [0, 0],
): Array<RenderSeriesEntry> => {
  if (isPath(child)) {
    const meta = mergeMeta(parentMeta, child.meta);
    const markIndex = meta.markIndex;
    const series = meta.series;
    if (typeof markIndex !== 'number' || !Number.isInteger(markIndex)) return [];
    if (typeof series !== 'string' && typeof series !== 'number') return [];

    return child.children.flatMap(step => {
      if (!('to' in step) || !Array.isArray(step.to)) return [];

      const [x, y] = step.to;
      if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) return [];

      return [{ position: [x + offset[0], y + offset[1]], meta, markIndex } satisfies RenderSeriesEntry];
    });
  }

  if (!isScope(child)) return [];

  const meta = mergeMeta(parentMeta, child.meta);
  const [dx, dy] = translateOffsetOf(child);
  const nextOffset: Vector2 = [offset[0] + dx, offset[1] + dy];

  return child.children.flatMap(item => collectRenderSeriesEntries(item, meta, nextOffset));
};

const hasContextOptions = (opts: PlotLocatorOptions | undefined): boolean =>
  opts?.coordinateView !== undefined || opts?.facet !== undefined || opts?.track !== undefined;

const doesFacetMatch = (meta: JsonObject, facet: PlotFacetLocatorOptions | undefined): boolean => {
  if (facet === undefined) return true;

  const found = meta.facet;
  if (!isRecord(found)) return false;

  const facetMeta = found;
  if (facetMeta.id !== facet.id) return false;

  if (facet.row !== undefined && !doesFacetValueMatch(facetMeta.row, facet.row)) return false;
  if (facet.column !== undefined && !doesFacetValueMatch(facetMeta.column, facet.column)) return false;

  return true;
};

const doesTrackMatch = (meta: JsonObject, track: PlotLocatorOptions['track']): boolean =>
  track === undefined ? true : meta.track === track;

const doesContextMatch = (meta: JsonObject, options: PlotLocatorOptions | undefined): boolean => {
  if (options?.coordinateView !== undefined && meta.coordinateView !== options.coordinateView) return false;
  if (!doesTrackMatch(meta, options?.track)) return false;
  return doesFacetMatch(meta, options?.facet);
};

const scopeLookupKeyOf = (markIndex: number, context: JsonObject | undefined): string =>
  JSON.stringify([markIndex, context?.coordinateView ?? null, context?.track ?? null, context?.facet ?? null]);

/** 从一次 Plot lowering 的数据产物创建定位器 */
export const createPlotLocatorFromDataArtifact = (
  spec: IRPlot,
  options: PlotsLoweringOptions,
  lowered: PlotDataArtifactLowerResult,
): PlotLocator => {
  const renderEntries = collectRenderDatumEntries(lowered.child);
  const renderSeriesEntries = collectRenderSeriesEntries(lowered.child);
  const { structuralScopes } = lowered.dataArtifact;
  const markRegistry = MARK_REGISTRY;

  // 仅索引带自定义 projectCell 的 interval 作用域（无 projectCell 的默认采样兜底从不设置独立 anchor，entry.position 即精确值）
  const customIntervalScopeByKey = new Map<string, PlotStructuralScope>();
  for (const scope of structuralScopes) {
    if (scope.markDataView.mark.type === PlotMark.Interval && scope.frame.projectCell !== undefined) {
      customIntervalScopeByKey.set(scopeLookupKeyOf(scope.markDataView.markIndex, scope.scopeContext), scope);
    }
  }

  const intervalScopeCache = new WeakMap<
    PlotStructuralScope,
    {
      intervalContext: IntervalContext | undefined;
      geometryOptions: {
        validatedStaticParams: JsonObject | null;
        parseCell?: (params: JsonObject) => JsonObject;
        cellProjectionChannels?: Readonly<Record<string, string>>;
        channels: PlotStructuralScope['channels'];
        projectionResolvers: ReadonlyArray<CellProjectionResolverEntry> | undefined;
      };
    }
  >();

  const getOrCreateIntervalScopeCache = (scope: PlotStructuralScope) => {
    const cached = intervalScopeCache.get(scope);
    if (cached !== undefined) return cached;
    const mark = scope.markDataView.mark;
    const rows = scope.markDataView.dataView.rows;
    const entry = {
      intervalContext: mark.type === PlotMark.Interval ? buildIntervalContext(mark, scope.frame, rows) : undefined,
      geometryOptions: {
        validatedStaticParams:
          mark.type === PlotMark.Interval
            ? (parseCoordinateProjection(mark.properties?.projection, scope.projection, scope.frame.type, 'cell') ??
              null)
            : null,
        parseCell: scope.projection?.parseCell,
        cellProjectionChannels: scope.projection?.cellProjectionChannels,
        channels: scope.channels,
        projectionResolvers:
          mark.type === PlotMark.Interval && scope.channels !== undefined
            ? collectCellProjectionResolvers(mark, scope.projection?.cellProjectionChannels, scope.channels)
            : undefined,
      },
    };
    intervalScopeCache.set(scope, entry);
    return entry;
  };

  const intervalAnchorInScope = (scope: PlotStructuralScope, row: DataRecord): Position | null => {
    const mark = scope.markDataView.mark;
    if (mark.type !== PlotMark.Interval) return null;
    const { intervalContext, geometryOptions } = getOrCreateIntervalScopeCache(scope);
    const geometry = projectIntervalCellGeometry(mark, row, scope.frame, intervalContext, geometryOptions);
    return geometry === null ? null : (geometry.anchor ?? geometry.position);
  };

  const resolveRenderEntryPosition = (entry: RenderDatumEntry): Position => {
    if (customIntervalScopeByKey.size === 0 || entry.meta.mark !== PlotMark.Interval) return entry.position;
    const scope = customIntervalScopeByKey.get(scopeLookupKeyOf(entry.markIndex, entry.meta));
    if (scope === undefined) return entry.position;
    const rows = scope.markDataView.dataView.rows;
    if (entry.transformedIndex < 0 || entry.transformedIndex >= rows.length) return entry.position;
    const anchor = intervalAnchorInScope(scope, rows[entry.transformedIndex]);
    return anchor === null ? entry.position : [anchor[0] + scope.offset[0], anchor[1] + scope.offset[1]];
  };

  // path结构锚点合成同构meta；point / interval直接返回实际Scene entry的meta与id
  const metaContext: ProvenanceContext = {
    plotId: spec.id,
    dataReference: spec.data.reference,
    datumProvenance: true,
    datumIdField: options.datumIdField,
  };
  const defaultMarkIndex = 0;
  const anchorResolutionOf = (entry: RenderDatumEntry): PlotAnchorResolution => {
    const position = resolveRenderEntryPosition(entry);
    return entry.id === undefined ? { position, meta: entry.meta } : { position, meta: entry.meta, id: entry.id };
  };
  const matchingDatumEntries = (
    markIndex: number | undefined,
    transformedIndex: number,
    opts: PlotLocatorOptions | undefined,
  ): Array<RenderDatumEntry> =>
    renderEntries.filter(
      entry =>
        (markIndex === undefined || entry.markIndex === markIndex) &&
        entry.transformedIndex === transformedIndex &&
        doesContextMatch(entry.meta, opts),
    );

  const matchingStructuralScopes = (
    markIndex: number | undefined,
    opts: PlotLocatorOptions | undefined,
  ): Array<PlotStructuralScope> =>
    structuralScopes.filter(
      scope =>
        (markIndex === undefined || scope.markDataView.markIndex === markIndex) &&
        doesContextMatch(scope.scopeContext ?? {}, opts),
    );

  // path 图元没有独立 datum Node 时，从本次下沉记录的对应作用域投影结构锚点（含分面平移与布局上下文）
  const structuralPathAnchorsAt = (
    markIndex: number | undefined,
    transformedIndex: number,
    opts: PlotLocatorOptions | undefined,
  ): Array<PlotAnchorResolution> => {
    const hits: Array<PlotAnchorResolution> = [];
    for (const scope of matchingStructuralScopes(markIndex, opts)) {
      const { markDataView, frame, offset, scopeContext } = scope;
      if (markDataView.mark.type !== PlotMark.Path) continue;

      const rows = markDataView.dataView.rows;
      if (!Number.isInteger(transformedIndex) || transformedIndex < 0 || transformedIndex >= rows.length) continue;

      const row = rows[transformedIndex];
      const seriesField = seriesFieldOf(markDataView.mark);
      const seriesValue = seriesField ? readFieldPath(row, seriesField) : undefined;
      if (
        scope.renderedSeries !== undefined &&
        (typeof seriesValue !== 'string' && typeof seriesValue !== 'number'
          ? true
          : !scope.renderedSeries.has(seriesValue))
      ) {
        continue;
      }
      const rawPosition = resolveDatumAnchor(
        markDataView.mark,
        { kind: 'row', row, transformedIndex },
        frame,
        { registry: markRegistry },
        undefined,
        scope.projection,
      );
      if (rawPosition === null) continue;

      const meta: JsonObject = {
        ...(scopeContext ?? {}),
        ...buildDatumMeta(metaContext, {
          markType: markDataView.mark.type,
          markIndex: markDataView.markIndex,
          transformedIndex,
          sourceIndex: readSourceIndex(row),
          series: seriesValue,
          sourceIndices: readSourceIndices(row),
        }),
      };
      hits.push({
        position: [rawPosition[0] + offset[0], rawPosition[1] + offset[1]],
        meta,
      });
    }
    return hits;
  };

  const datum: PlotLocator['datum'] = (transformedIndex, opts) => {
    if (!Number.isInteger(transformedIndex) || transformedIndex < 0) return null;

    const hasContext = hasContextOptions(opts);
    const markIndex = opts?.markIndex ?? (hasContext ? undefined : defaultMarkIndex);
    const entries = matchingDatumEntries(markIndex, transformedIndex, opts);
    if (entries.length > 1) return null;

    const structuralHits = structuralPathAnchorsAt(markIndex, transformedIndex, opts);
    const totalHits = entries.length + structuralHits.length;
    if (totalHits !== 1) return null;

    return entries.length === 1 ? anchorResolutionOf(entries[0]) : structuralHits[0];
  };

  const series: PlotLocator['series'] = (value, opts) => {
    const hasContext = hasContextOptions(opts);
    const markIndex = opts?.markIndex ?? (hasContext ? undefined : defaultMarkIndex);
    const entries = [...renderEntries, ...renderSeriesEntries].filter(entry => {
      if ((markIndex !== undefined && entry.markIndex !== markIndex) || !doesContextMatch(entry.meta, opts)) {
        return false;
      }

      const seriesValue = entry.meta.series;

      return seriesValue != null && (seriesValue === value || String(seriesValue) === String(value));
    });
    if (entries.length > 0) {
      const contexts = new Set(
        entries.map(entry =>
          JSON.stringify({
            coordinateView: entry.meta.coordinateView,
            arrangement: entry.meta.arrangement,
            track: entry.meta.track,
            facet: entry.meta.facet,
          }),
        ),
      );
      if (contexts.size > 1) return null;

      const isRenderDatumEntry = (entry: RenderDatumEntry | RenderSeriesEntry): entry is RenderDatumEntry =>
        'transformedIndex' in entry;
      const positions = entries.map(entry =>
        isRenderDatumEntry(entry) ? resolveRenderEntryPosition(entry) : entry.position,
      );
      const position: Position = [
        positions.reduce((sum, item) => sum + item[0], 0) / positions.length,
        positions.reduce((sum, item) => sum + item[1], 0) / positions.length,
      ];

      return { position, meta: entries[entries.length - 1].meta };
    }

    const candidates = matchingStructuralScopes(markIndex, opts);
    if (candidates.length === 0) return null;

    const contextKeys = new Set<string>();
    let sumX = 0;
    let sumY = 0;
    let count = 0;
    let matchedScope: PlotStructuralScope | undefined;

    for (const scope of candidates) {
      const { markDataView, frame, offset, scopeContext } = scope;
      const mark = markDataView.mark;
      const seriesField = seriesFieldOf(mark);
      if (seriesField === undefined) continue;

      const rows = markDataView.dataView.rows;

      for (const [transformedIndex, row] of rows.entries()) {
        // 系列值匹配：先精确相等，再按字符串比对（兼容 resolve 传入的字符串形式数值）
        const fieldValue = readFieldPath(row, seriesField);
        if (fieldValue == null || (fieldValue !== value && String(fieldValue) !== String(value))) continue;
        if (
          scope.renderedSeries !== undefined &&
          (typeof fieldValue !== 'string' && typeof fieldValue !== 'number'
            ? true
            : !scope.renderedSeries.has(fieldValue))
        ) {
          continue;
        }

        const rawPosition =
          mark.type === PlotMark.Interval
            ? intervalAnchorInScope(scope, row)
            : resolveDatumAnchor(
                mark,
                { kind: 'row', row, transformedIndex },
                frame,
                { registry: markRegistry },
                undefined,
              );
        if (!rawPosition) continue;

        contextKeys.add(
          JSON.stringify({
            coordinateView: scopeContext?.coordinateView,
            arrangement: scopeContext?.arrangement,
            track: scopeContext?.track,
            facet: scopeContext?.facet,
          }),
        );
        if (contextKeys.size > 1) return null;

        sumX += rawPosition[0] + offset[0];
        sumY += rawPosition[1] + offset[1];
        count++;
        matchedScope = scope;
      }
    }

    if (count === 0 || matchedScope === undefined) return null;

    const meta: JsonObject = {
      ...(matchedScope.scopeContext ?? {}),
      source: 'plot',
      dataReference: spec.data.reference,
      mark: matchedScope.markDataView.mark.type,
      markIndex: matchedScope.markDataView.markIndex,
      series: typeof value === 'string' || typeof value === 'number' ? value : String(value),
    };

    return { position: [sumX / count, sumY / count], meta };
  };

  const resolve: PlotLocator['resolve'] = address => {
    if (typeof address !== 'string' || address.length === 0) return null;

    const parts = address.split('.');

    // 形态：'<plotId>.datum.<i>' / '<plotId>.series.<v>'；root 无 id 时 'datum.<i>' / 'series.<v>'
    let rest: Array<string>;
    if (spec.id !== undefined && parts[0] === spec.id) {
      rest = parts.slice(1);
    } else if (spec.id === undefined) {
      rest = parts;
    } else {
      return null; // 有 plotId 但前缀不符
    }

    if (rest.at(-2) === 'datum' && rest.at(-1)?.trim() === '') return null;

    if (rest[0] === 'view' && rest.length === 4 && rest[2] === 'datum') {
      const index = Number(rest[3]);
      return !Number.isInteger(index) ? null : datum(index, { coordinateView: rest[1] });
    }

    if (rest[0] === 'track' && rest.length === 4 && rest[2] === 'datum') {
      const index = Number(rest[3]);
      return !Number.isInteger(index) ? null : datum(index, { track: rest[1] });
    }

    if (rest[0] === 'facet' && rest.length === 6 && rest[4] === 'datum') {
      const index = Number(rest[5]);
      if (!Number.isInteger(index)) return null;
      const decoded = decodeFacetAddressValue(rest[3]);
      if (decoded === undefined) return null;
      if (rest[2] === 'row') return datum(index, { facet: { id: rest[1], row: decoded } });
      if (rest[2] === 'column') return datum(index, { facet: { id: rest[1], column: decoded } });

      return null;
    }

    if (rest.length !== 2) return null;

    const [kind, token] = rest;
    if (kind === 'datum') {
      const index = Number(token);
      return !Number.isInteger(index) ? null : datum(index);
    }

    return kind === 'series' ? series(token) : null;
  };

  return { datum, series, resolve };
};

/** 解析定位器生效画布尺寸并检查数据集可用性，供普通定位器与血缘定位器共用 */
export const resolvePlotLocatorAvailability = (
  spec: IRPlot,
  datasets: Datasets,
  options: PlotStandaloneOptions,
  preparedData?: PreparedPlotData,
): Readonly<{ width: number; height: number; valid: boolean }> => {
  const width = spec.width ?? options.layout?.width ?? DEFAULT_PLOT_WIDTH;
  const height = spec.height ?? options.layout?.height ?? DEFAULT_PLOT_HEIGHT;
  const dataset = Object.hasOwn(datasets, spec.data.reference) ? datasets[spec.data.reference] : undefined;
  const hasDataset = preparedData !== undefined || Boolean(dataset);
  const sizeValid = Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0;
  return { width, height, valid: hasDataset && sizeValid };
};

/**
 * 使用与 Plot 编译相同的 `spec`、`datasets` 和 `options` 创建场景锚点定位器
 * @description 定位器直接消费一次完整下沉产出的场景与运行时产物；未传入 `preparedData` 且数据集缺失，或画布尺寸非法时返回恒返回 `null` 的空定位器
 * @param spec Plot IR 节点
 * @param datasets 外部数据集映射表
 * @param options 布局、扩展定义与主题等独立编译选项
 * @param preparedData 可选的已准备数据结果；传入时跳过外部数据集查表与重复数据变换。若需在结果 `meta` 中保留原始 `sourceIndex`，准备阶段须开启 `provenance: true`
 * @returns 支持按数据项、系列值或点路径地址查询场景锚点的定位器
 * @throws {RetikzPlotError} 当数据集可用且尺寸合法但 Plot 声明、数据或坐标系校验失败时抛出
 */
export const createPlotLocator = (
  spec: IRPlot,
  datasets: Datasets,
  options: PlotStandaloneOptions,
  preparedData?: PreparedPlotData,
): PlotLocator => {
  const { width, height, valid } = resolvePlotLocatorAvailability(spec, datasets, options, preparedData);

  // 数据集缺失（且未提供 preparedData）或尺寸非法时给出空 locator（解析全 null），而非抛——保 resolve 永不 throw 的契约
  if (!valid) {
    return {
      datum: () => null,
      series: () => null,
      resolve: () => null,
    };
  }

  const lowered = lowerStandalonePlot(
    spec,
    datasets,
    {
      ...options,
      layout: { ...options.layout, width, height },

      provenance: true,
      datumProvenance: true,
    },
    undefined,
    preparedData,
  );

  return createPlotLocatorFromDataArtifact(spec, options, lowered);
};
