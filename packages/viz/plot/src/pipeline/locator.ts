import { readFieldPath, readSourceIndex, readSourceIndices } from '@retikz/data';
import type { Datasets } from '@retikz/data';
import { isRecord } from '@retikz/foundation';
import type { JsonObject } from '@retikz/foundation';
import type { Position } from '@retikz/math';

import type {
  PlotAnchorResolution,
  PlotFacetLocatorOptions,
  PlotLocator,
  PlotLocatorOptions,
  PreparedPlotData,
} from '../contract';
import { doesFacetValueMatch, projectRoleAnchor } from '../resolve';
import type { IRPlot } from '../schemas';
import { PlotMark } from '../schemas';
import { DEFAULT_PLOT_HEIGHT, DEFAULT_PLOT_WIDTH } from '../shared';
import type {
  LoweredPlotCandidate,
  PathSeriesEndpointFact,
  PlotStandaloneOptions,
  RenderedDatumFact,
  RenderedPathScopeFact,
} from './lower';
import { lowerStandalonePlot } from './lower';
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

const hasLoneSurrogate = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = index + 1 < value.length ? value.charCodeAt(index + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        index += 1;
        continue;
      }
      return true;
    }
    if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
};

const encodeFacetScalarSegment = (value: FacetAddressScalar): string | undefined => {
  if (value === null) return '~null';
  if (typeof value === 'boolean') return value ? '~b:true' : '~b:false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return undefined;
    return `~n:${encodeAddressComponent(String(Object.is(value, -0) ? 0 : value))}`;
  }
  return value.length > 0 && !value.startsWith('~') && !/[.%,]/.test(value) && !hasLoneSurrogate(value)
    ? value
    : `~s:${encodeAddressComponent(value)}`;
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

const doesContextMatch = (meta: JsonObject, options: PlotLocatorOptions | undefined): boolean => {
  if (options?.coordinateView !== undefined && meta.coordinateView !== options.coordinateView) return false;
  if (options?.track !== undefined && meta.track !== options.track) return false;
  return doesFacetMatch(meta, options?.facet);
};

const matchesSeriesValue = (candidate: unknown, target: string | number): boolean =>
  candidate != null && (candidate === target || String(candidate) === String(target));

const isRenderedSeriesHit = (renderedSeries: ReadonlySet<string | number> | undefined, value: unknown): boolean =>
  renderedSeries === undefined ||
  ((typeof value === 'string' || typeof value === 'number') && renderedSeries.has(value));

const contextKeyOf = (meta: JsonObject | undefined): string =>
  JSON.stringify({
    coordinateView: meta?.coordinateView,
    arrangement: meta?.arrangement,
    track: meta?.track,
    facet: meta?.facet,
  });

/** 从一次 Plot 下沉产出的正向定位事实创建定位器（零 Core IR 遍历、零 Interval 二次投影） */
export const createPlotLocatorFromCandidate = (
  spec: Pick<IRPlot, 'id' | 'data'>,
  loweredFacts: LoweredPlotCandidate['loweredFacts'],
): PlotLocator => {
  const { datumFacts, pathSeriesFacts, pathScopes, seriesFallbackScopes } = loweredFacts;
  const defaultMarkIndex = 0;

  const anchorResolutionOf = (entry: RenderedDatumFact): PlotAnchorResolution =>
    entry.id === undefined
      ? { position: entry.position, meta: entry.meta }
      : { position: entry.position, meta: entry.meta, id: entry.id };

  const matchingDatumFacts = (
    markIndex: number | undefined,
    transformedIndex: number,
    opts: PlotLocatorOptions | undefined,
  ): Array<RenderedDatumFact> =>
    datumFacts.filter(
      entry =>
        (markIndex === undefined || entry.markIndex === markIndex) &&
        entry.transformedIndex === transformedIndex &&
        doesContextMatch(entry.meta, opts),
    );

  const matchingPathScopes = (
    markIndex: number | undefined,
    opts: PlotLocatorOptions | undefined,
  ): Array<RenderedPathScopeFact> =>
    pathScopes.filter(
      scope =>
        (markIndex === undefined || scope.markDataView.markIndex === markIndex) &&
        doesContextMatch(scope.scopeContext ?? {}, opts),
    );

  // Path 图元无独立 datum 节点时，从正向记录的非空路径作用域投影单行锚点（含分面平移与显式 series 过滤）
  const structuralPathAnchorsAt = (
    markIndex: number | undefined,
    transformedIndex: number,
    opts: PlotLocatorOptions | undefined,
  ): Array<PlotAnchorResolution> => {
    const hits: Array<PlotAnchorResolution> = [];
    for (const scope of matchingPathScopes(markIndex, opts)) {
      const { markDataView, frame, offset, scopeContext } = scope;
      const mark = markDataView.mark;
      if (mark.type !== PlotMark.Path) continue;

      const rows = markDataView.dataView.rows;
      if (!Number.isInteger(transformedIndex) || transformedIndex < 0 || transformedIndex >= rows.length) continue;
      if (scope.emittedRowIndices !== undefined && !scope.emittedRowIndices.has(transformedIndex)) continue;

      const row = rows[transformedIndex];
      const seriesField = mark.encodings.series;
      const seriesValue = seriesField !== undefined ? readFieldPath(row, seriesField) : undefined;
      if (!isRenderedSeriesHit(scope.renderedSeries, seriesValue)) continue;

      const rawPosition = projectRoleAnchor(mark, row, frame);
      if (rawPosition === null) continue;

      const meta: JsonObject = {
        ...(scopeContext ?? {}),
        ...buildDatumMeta(spec.data.reference, {
          markType: mark.type,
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
    const entries = matchingDatumFacts(markIndex, transformedIndex, opts);
    if (entries.length > 1) return null;

    const structuralHits = structuralPathAnchorsAt(markIndex, transformedIndex, opts);
    const totalHits = entries.length + structuralHits.length;
    if (totalHits !== 1) return null;

    return entries.length === 1 ? anchorResolutionOf(entries[0]) : structuralHits[0];
  };

  const series: PlotLocator['series'] = (value, opts) => {
    const hasContext = hasContextOptions(opts);
    const markIndex = opts?.markIndex ?? (hasContext ? undefined : defaultMarkIndex);
    const entries: Array<RenderedDatumFact | PathSeriesEndpointFact> = [...datumFacts, ...pathSeriesFacts].filter(
      entry =>
        (markIndex === undefined || entry.markIndex === markIndex) &&
        doesContextMatch(entry.meta, opts) &&
        matchesSeriesValue(entry.meta.series, value),
    );
    if (entries.length > 0) {
      const contexts = new Set(entries.map(entry => contextKeyOf(entry.meta)));
      if (contexts.size > 1) return null;

      const position: Position = [
        entries.reduce((sum, item) => sum + item.position[0], 0) / entries.length,
        entries.reduce((sum, item) => sum + item.position[1], 0) / entries.length,
      ];
      return { position, meta: entries[entries.length - 1].meta };
    }

    if (seriesFallbackScopes.length === 0) return null;

    const contextKeys = new Set<string>();
    let sumX = 0;
    let sumY = 0;
    let count = 0;
    let matchedScopeMeta: Readonly<{ markType: PlotMark; markIndex: number; scopeContext?: JsonObject }> | undefined;

    const accumulateFallback = (
      x: number,
      y: number,
      scopeMeta: Readonly<{ markType: PlotMark; markIndex: number; scopeContext?: JsonObject }>,
    ): boolean => {
      contextKeys.add(contextKeyOf(scopeMeta.scopeContext));
      if (contextKeys.size > 1) return false;
      sumX += x;
      sumY += y;
      count += 1;
      matchedScopeMeta = scopeMeta;
      return true;
    };

    for (const scope of seriesFallbackScopes) {
      if (scope.kind === 'interval') {
        const { fact } = scope;
        if (
          (markIndex !== undefined && fact.markIndex !== markIndex) ||
          !doesContextMatch(fact.scopeContext ?? {}, opts)
        ) {
          continue;
        }
        const scopeMeta = { markType: fact.markType, markIndex: fact.markIndex, scopeContext: fact.scopeContext };
        for (const entry of fact.entries) {
          if (!matchesSeriesValue(entry.seriesValue, value)) continue;
          if (!accumulateFallback(entry.anchorPosition[0], entry.anchorPosition[1], scopeMeta)) return null;
        }
        continue;
      }

      const { fact } = scope;
      const { markDataView, frame, offset, scopeContext } = fact;
      const mark = markDataView.mark;
      if (
        mark.type !== PlotMark.Path ||
        (markIndex !== undefined && markDataView.markIndex !== markIndex) ||
        !doesContextMatch(scopeContext ?? {}, opts) ||
        mark.encodings.series === undefined
      ) {
        continue;
      }
      const scopeMeta = { markType: mark.type, markIndex: markDataView.markIndex, scopeContext };

      for (let rowIndex = 0; rowIndex < markDataView.dataView.rows.length; rowIndex += 1) {
        if (fact.emittedRowIndices !== undefined && !fact.emittedRowIndices.has(rowIndex)) continue;
        const row = markDataView.dataView.rows[rowIndex];
        const fieldValue = readFieldPath(row, mark.encodings.series);
        if (!matchesSeriesValue(fieldValue, value) || !isRenderedSeriesHit(fact.renderedSeries, fieldValue)) continue;

        const rawPosition = projectRoleAnchor(mark, row, frame);
        if (rawPosition === null) continue;
        if (!accumulateFallback(rawPosition[0] + offset[0], rawPosition[1] + offset[1], scopeMeta)) return null;
      }
    }

    if (count === 0 || matchedScopeMeta === undefined) return null;

    const meta: JsonObject = {
      ...(matchedScopeMeta.scopeContext ?? {}),
      source: 'plot',
      dataReference: spec.data.reference,
      mark: matchedScopeMeta.markType,
      markIndex: matchedScopeMeta.markIndex,
      series: typeof value === 'string' || typeof value === 'number' ? value : String(value),
    };

    return { position: [sumX / count, sumY / count], meta };
  };

  const lookupIndexedDatum = (token: string, opts?: PlotLocatorOptions): PlotAnchorResolution | null => {
    const index = Number(token);
    return Number.isInteger(index) ? datum(index, opts) : null;
  };

  const resolve: PlotLocator['resolve'] = address => {
    if (typeof address !== 'string' || address.length === 0) return null;

    const parts = address.split('.');
    let rest: Array<string>;
    if (spec.id !== undefined && parts[0] === spec.id) {
      rest = parts.slice(1);
    } else if (spec.id === undefined) {
      rest = parts;
    } else {
      return null;
    }

    if (rest.at(-2) === 'datum' && rest.at(-1)?.trim() === '') return null;

    if (rest[0] === 'view' && rest.length === 4 && rest[2] === 'datum') {
      return lookupIndexedDatum(rest[3], { coordinateView: rest[1] });
    }
    if (rest[0] === 'track' && rest.length === 4 && rest[2] === 'datum') {
      return lookupIndexedDatum(rest[3], { track: rest[1] });
    }
    if (rest[0] === 'facet' && rest.length === 6 && rest[4] === 'datum') {
      const decoded = decodeFacetAddressValue(rest[3]);
      if (decoded === undefined) return null;
      if (rest[2] === 'row') return lookupIndexedDatum(rest[5], { facet: { id: rest[1], row: decoded } });
      if (rest[2] === 'column') return lookupIndexedDatum(rest[5], { facet: { id: rest[1], column: decoded } });
      return null;
    }

    if (rest.length !== 2) return null;
    const [kind, token] = rest;
    if (kind === 'datum') return lookupIndexedDatum(token);
    return kind === 'series' ? series(token) : null;
  };

  return { datum, series, resolve };
};

/** 检查定位器生效画布尺寸与数据集可用性，供普通定位器与血缘定位器共用 */
export const getPlotLocatorAvailability = (
  spec: IRPlot,
  datasets: Datasets,
  layout: PlotStandaloneOptions['layout'],
  preparedData?: PreparedPlotData,
): Readonly<{ width: number; height: number; valid: boolean }> => {
  const width = spec.width ?? layout?.width ?? DEFAULT_PLOT_WIDTH;
  const height = spec.height ?? layout?.height ?? DEFAULT_PLOT_HEIGHT;
  const hasDataset =
    preparedData !== undefined ||
    (Object.hasOwn(datasets, spec.data.reference) && Boolean(datasets[spec.data.reference]));
  const sizeValid = Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0;
  return { width, height, valid: hasDataset && sizeValid };
};

/** 组装开启完整数据项溯源的独立定位下沉选项（供普通定位器与血缘定位器共用） */
export const buildProvenanceLocatorOptions = <TOptions extends PlotStandaloneOptions>(
  options: TOptions,
  width: number,
  height: number,
): TOptions => ({
  ...options,
  layout: { ...options.layout, width, height },
  provenance: true,
  datumProvenance: true,
});

/**
 * 使用与 Plot 编译相同的 `spec`、`datasets` 和 `options` 创建场景锚点定位器
 * @description 定位器直接消费一次完整编译与下沉正向产出的定位事实；未传入 `preparedData` 且数据集缺失，或画布尺寸非法时返回恒返回 `null` 的空定位器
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
  const { width, height, valid } = getPlotLocatorAvailability(spec, datasets, options.layout, preparedData);

  // 数据集缺失（且未提供 preparedData）或尺寸非法时给出空 locator（解析全 null），而非抛——保 resolve 永不 throw 的契约
  if (!valid) {
    return {
      datum: () => null,
      series: () => null,
      resolve: () => null,
    };
  }

  const lowered = lowerStandalonePlot(spec, datasets, buildProvenanceLocatorOptions(options, width, height), {
    preparedData,
    collectFacts: true,
  });

  return createPlotLocatorFromCandidate(spec, lowered.loweredFacts);
};
