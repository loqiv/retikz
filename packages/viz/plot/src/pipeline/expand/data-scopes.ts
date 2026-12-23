import type {
  DataLineageOptions,
  DataLineageRun,
  DataTransformResult,
  DataView,
  Datasets,
  FieldModel,
} from '@retikz/data';
import {
  applyDataTransforms,
  createDataView,
  assertAllValuesValid,
  assertBoundData,
  assertFieldOrders,
  mergeDataExecution,
  resolveDataTransforms,
  tagSourceIndex,
} from '@retikz/data';

import type { PreparedPlotData, ProvenanceContext } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { AnyMarkDefinition } from '../../providers';
import { bindPositionFields } from '../../providers';
import { assertMarkEncodingFieldsAvailable, isSingleMark } from '../../resolve';
import type { MarkDataView } from '../../resolve/coordinate';
import type { FacetPanel } from '../../resolve/view';
import { doesItemMatchFacet, resolveFacetPanels, resolveView } from '../../resolve/view';
import type { IRPlot, IRPlotMark, PlotMark } from '../../schemas';
import { collectMarkEncodingFields } from '../source-fields';
import { applyMarkTransforms, preparePlotRegistries, prepareRows, getPlotDataExecution } from './data';
import { plotMarkTransformsOf } from './preparation';
import type { PlotsLoweringOptions, PreparedPlotRegistries } from './types';

/** 静态推导单个图元局部变换链的输出字段模型，避免零面板时为取模型而执行变换 */
export const resolveMarkOutputModel = (
  mark: IRPlotMark,
  inputModel: FieldModel,
  registries: PreparedPlotRegistries,
): FieldModel => {
  const declarations = plotMarkTransformsOf(mark);
  if (declarations.length === 0) return inputModel;
  const resolution = resolveDataTransforms(declarations, inputModel, {
    registries: {
      transforms: registries.dataTransforms,
      reducers: registries.transformContext.registries?.reducers,
      selectors: registries.transformContext.registries?.selectors,
      regressions: registries.transformContext.registries?.regressions,
    },
  });
  return resolution.stages.at(-1)?.outputModel ?? resolution.inputModel;
};

/** 校验预准备数据与当前 Plot 作用域、分面面板及应执行图元槽位的一致性 */
export const assertPreparedPlotDataMatchesScopes = (
  node: IRPlot,
  preparedData: PreparedPlotData,
  panels: ReadonlyArray<FacetPanel> | undefined,
  markRegistry: Readonly<Record<PlotMark, AnyMarkDefinition>>,
): void => {
  if (preparedData.marks.length !== node.marks.length) {
    throw new RetikzPlotError('Plot prepared mark scopes do not match the current source');
  }
  if (panels === undefined) {
    for (const [markIndex, mark] of node.marks.entries()) {
      if (isSingleMark(mark, { registry: markRegistry })) continue;
      if (preparedData.marks[markIndex] === undefined) {
        throw new RetikzPlotError('Plot prepared mark scopes do not match the current source');
      }
    }
    return;
  }
  if (preparedData.panels.length !== panels.length) {
    throw new RetikzPlotError('Plot prepared facet scopes do not match the current source');
  }
  for (const [panelIndex, panel] of panels.entries()) {
    const preparedPanel = preparedData.panels[panelIndex];
    if (preparedPanel.length !== node.marks.length) {
      throw new RetikzPlotError('Plot prepared facet scopes do not match the current source');
    }
    for (const [markIndex, mark] of node.marks.entries()) {
      if (isSingleMark(mark, { registry: markRegistry }) || !doesItemMatchFacet(mark, panel.facet)) continue;
      if (preparedPanel[markIndex] === undefined) {
        throw new RetikzPlotError('Plot prepared facet scopes do not match the current source');
      }
    }
  }
};

/** 一个作用域内单个图元的确定数据与可选事件 */
type PlotMarkDataResult = { markDataView: MarkDataView; lineage?: DataLineageRun };

/** 在同步调用中解析数据及局部变换，不构造几何或启动协调器 */
export const preparePlotDataScopes = (
  node: IRPlot,
  datasets: Datasets,
  options: PlotsLoweringOptions,
  {
    lineageOptions,
    preparedData,
    skipRootMarks = false,
  }: { lineageOptions?: DataLineageOptions; preparedData?: PreparedPlotData; skipRootMarks?: boolean } = {},
) => {
  if (preparedData === undefined && !Object.hasOwn(datasets, node.data.reference)) {
    throw new RetikzPlotError(`plot: dataset "${node.data.reference}" not found in provided datasets`);
  }

  if (preparedData === undefined) {
    for (const scope of ['root', 'marks'] as const) {
      const declarations = scope === 'root' ? (node.transform ?? []) : node.marks.flatMap(plotMarkTransformsOf);
      const execution = getPlotDataExecution(node.dataExecution, scope);
      for (const declaration of declarations) {
        if (mergeDataExecution(execution, declaration.dataExecution).mode !== 'builtin')
          throw new RetikzPlotError('Plot external/hybrid transforms require the async preparation entry');
      }
    }
  } else if (preparedData.marks.length !== node.marks.length) {
    throw new RetikzPlotError('Plot prepared mark scopes do not match the current source');
  }

  // provenance 总开关：provenance / datumProvenance / datumIdField 任一开启即启用（后两者蕴含 provenance），
  // 全关时为 undefined，下游不写 provenance id 或 meta
  const provenanceEnabled =
    options.provenance === true || options.datumProvenance === true || options.datumIdField !== undefined;
  const provenance: ProvenanceContext | undefined = provenanceEnabled
    ? {
        plotId: node.id,
        dataReference: node.data.reference,
        datumProvenance: options.datumProvenance ?? false,
        datumIdField: options.datumIdField,
      }
    : undefined;

  // 取数：provenance 开时先打源序标记（symbol 键，跨 transform 存活，供 sourceIndex 回指），再过 transform 管线
  const ingested =
    preparedData?.root.rows ??
    (provenance ? tagSourceIndex(datasets[node.data.reference]) : datasets[node.data.reference]);

  // datasetFieldMaps 校验、用户源字段类型解析（严格模式）与摄入归一化，与 locator 共用 prepareRows 保证一致
  // 接入类型 Map 用于类型转换，规范视图以完整 model 为事实源；归一化置于 transform 前、无论有无 model 都执行
  const preparedRootView =
    preparedData === undefined ? undefined : createDataView(preparedData.root.rows, preparedData.root.model);
  const {
    dataView: normalizedDataView,
    fieldTypeMap,
    normalized,
    registries,
  } = preparedRootView === undefined
    ? prepareRows(node, datasets, options, ingested)
    : {
        registries: preparePlotRegistries(options),
        dataView: preparedRootView,
        fieldTypeMap: undefined,
        normalized: preparedRootView.rows,
      };
  const {
    dataTransforms: dataTransformRegistry,
    transformContext,
    marks: markRegistry,
    fieldOrders: fieldOrderRegistry,
  } = registries;

  assertFieldOrders(node.data.model, fieldOrderRegistry);
  if (preparedData !== undefined && !skipRootMarks) {
    assertPreparedPlotDataMatchesScopes(node, preparedData, undefined, markRegistry);
  }

  // 调色板解析器共用内置色带与 options.colorSchemes，供通道比例尺取色与图例色带使用

  if (fieldTypeMap !== undefined && options.validateData) {
    const sampleRows = typeof options.validateData === 'object' ? (options.validateData.sampleRows ?? 100) : 100;
    assertBoundData(normalized, fieldTypeMap, sampleRows);
  }

  // invalid:'error' 在 transform 前对参与字段（fieldTypeMap 键）全量校验，遇非法或缺失值立即报错；
  // 放在 transform 前可把错误定位到原始源字段，避免受变换改写干扰；默认 'skip' 不校验
  if (fieldTypeMap !== undefined && options.invalid === 'error') {
    assertAllValuesValid(normalized, fieldTypeMap);
  }

  const rootTransformResult =
    preparedData !== undefined
      ? { dataView: normalizedDataView, lineage: preparedData.root.lineage ?? { events: [] } }
      : applyDataTransforms(
          normalizedDataView,
          node.transform?.map(declaration => declaration.operation),
          {
            provenance: lineageOptions !== undefined,
            registries: { transforms: dataTransformRegistry },
            context: transformContext,
            lineage: lineageOptions,
          },
        );
  const rootDataView = rootTransformResult.dataView;

  // 在明确 DataView 作用域内执行一次图元局部变换并保留可选 lineage
  const transformMarkData = (
    mark: IRPlotMark,
    markIndex: number,
    inputDataView: DataView,
    prepared?: DataTransformResult,
  ): PlotMarkDataResult => {
    if (isSingleMark(mark, { registry: markRegistry }))
      return { markDataView: { markIndex, mark, dataView: inputDataView }, lineage: undefined };
    if (prepared !== undefined)
      return {
        markDataView: {
          markIndex,
          mark,
          dataView: createDataView(prepared.rows, prepared.model),
        },
        ...(prepared.lineage === undefined ? {} : { lineage: prepared.lineage }),
      };

    const transform = plotMarkTransformsOf(mark).map(declaration => declaration.operation);
    if (lineageOptions === undefined || transform.length === 0) {
      return {
        markDataView: {
          markIndex,
          mark,
          dataView: applyMarkTransforms(mark, inputDataView, {
            registries: { transforms: dataTransformRegistry },
            context: transformContext,
          }),
        },
        ...(lineageOptions !== undefined ? { lineage: { events: [] } satisfies DataLineageRun } : {}),
      };
    }

    const result = applyDataTransforms(inputDataView, transform, {
      provenance: true,
      registries: { transforms: dataTransformRegistry },
      context: transformContext,
      lineage: lineageOptions,
    });

    return {
      markDataView: { markIndex, mark, dataView: result.dataView },
      lineage: result.lineage,
    };
  };

  // 按声明槽缓存每个图元的 encoding 字段集合，避免在多分面作用域重复收集
  const markEncodingFieldsByIndex = node.marks.map(mark => collectMarkEncodingFields(mark, markRegistry));
  const hasRootTransforms = (node.transform?.length ?? 0) > 0;
  const hasExplicitModel = node.data.model !== undefined;

  // 校验最终逻辑模型中的字段依赖，允许字段内的缺失值但拒绝已移除或不存在的字段；空数据且无显式模型时放行
  const executeMarkTransform = (
    mark: IRPlotMark,
    markIndex: number,
    inputDataView: DataView,
    prepared?: DataTransformResult,
  ): PlotMarkDataResult => {
    const result = transformMarkData(mark, markIndex, inputDataView, prepared);
    const hasMarkTransforms = plotMarkTransformsOf(mark).length > 0;
    assertMarkEncodingFieldsAvailable({
      markIndex,
      fields: markEncodingFieldsByIndex[markIndex] ?? collectMarkEncodingFields(mark, markRegistry),
      model: result.markDataView.dataView.model,
      rows: result.markDataView.dataView.rows,
      hasTransforms: hasRootTransforms || hasMarkTransforms,
      hasExplicitModel,
    });
    return result;
  };

  const rootMarkResults = skipRootMarks
    ? []
    : node.marks.map((mark, markIndex) =>
        executeMarkTransform(mark, markIndex, rootDataView, preparedData?.marks[markIndex]),
      );

  return {
    rootDataView,
    rootTransformResult,
    rootMarkResults,
    executeMarkTransform,
    provenance,
    registries,
  };
};

/**
 * 同步准备可复用于绘制与血缘查询的数据结果
 * @description 若包含外部或混合执行模式的数据变换，必须改用异步准备入口 `preparePlotData`
 * @param node Plot 根 IR 节点
 * @param datasets 按引用名索引的外部行数据集
 * @param options Plot 编译选项
 * @param lineage 数据血缘采集选项
 * @returns 包含根节点、各图元与各分面数据变换结果的 `PreparedPlotData`
 * @throws {RetikzPlotError} 缺少目标数据集、遇到非内置执行模式变换或引用不存在字段时抛出
 */
export const preparePlotLineageData = (
  rawNode: IRPlot,
  datasets: Datasets,
  options: PlotsLoweringOptions,
  lineage: DataLineageOptions,
): PreparedPlotData => {
  const node = bindPositionFields(rawNode, options.definitions?.channels);
  const viewResolution = resolveView(node);
  const hasFacets = viewResolution.facets.length > 0;
  const { rootDataView, rootTransformResult, rootMarkResults, executeMarkTransform, registries } =
    preparePlotDataScopes(node, datasets, options, { lineageOptions: lineage, skipRootMarks: hasFacets });
  const reserved = new Set(viewResolution.coordinateScopes.scopes.map(scope => scope.id));
  const panels = viewResolution.facets.flatMap(facet => resolveFacetPanels(facet, rootDataView.rows, reserved));
  const asResult = (result: PlotMarkDataResult): DataTransformResult | undefined => {
    if (isSingleMark(result.markDataView.mark, { registry: registries.marks })) return undefined;
    const { rows, model } = result.markDataView.dataView;
    return { rows, model, ...(result.lineage === undefined ? {} : { lineage: result.lineage }) };
  };
  const marks = hasFacets ? node.marks.map(() => undefined) : rootMarkResults.map(asResult);
  return {
    root: { rows: rootDataView.rows, model: rootDataView.model, lineage: rootTransformResult.lineage },
    marks,
    panels: panels.map(panel => {
      const view = createDataView(panel.rows, rootDataView.model);
      return node.marks.map((mark, index) =>
        doesItemMatchFacet(mark, panel.facet) ? asResult(executeMarkTransform(mark, index, view)) : undefined,
      );
    }),
  };
};
