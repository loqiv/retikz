import type {
  FieldMeasurementTypeMap,
  DataTransformPreparation,
  DataTransformResult,
  InputDataTransformStage,
  IRDataTransformDeclaration,
  IRDataExecution,
} from '@retikz/data';
import {
  assertAllValuesValid,
  assertFieldOrders,
  createDataTransformExecutor,
  createDataView,
  describeDataTransformInput,
  readSourceIndex,
  readSourceIndices,
  resolveCanonicalDataInput,
  resolveDataTransforms,
  tagSourceIndex,
  assertBoundData,
} from '@retikz/data';

import type { PlotDataPreparation, PlotDataPreparationOptions, PreparedPlotData } from '../../contract';
import { RetikzPlotError } from '../../error';
import { bindPositionFields } from '../../providers';
import { assertMarkEncodingFieldsAvailable, isSingleMark } from '../../resolve';
import { doesItemMatchFacet, resolveFacetPanels, resolveView } from '../../resolve/view';
import type { IRPlot, IRPlotMark } from '../../schemas';
import { collectMarkEncodingFields } from '../source-fields';
import { preparePlotRegistries, prepareRows, getPlotDataExecution } from './data';
import type { PlotsLoweringOptions } from './types';

/** 读取内置图元的局部 Data 变换声明 */
export const plotMarkTransformsOf = (mark: IRPlotMark): Array<IRDataTransformDeclaration> => mark.transforms ?? [];

/**
 * 为 Plot 的根、图元与分面作用域异步准备数据变换计划，并绑定一次性的执行入口
 * @description 缺少数据绑定、绑定选项冲突或执行器不支持计划时，等待准备结果会收到相应错误。执行阶段的错误由 `execute()` 返回的 Promise 报告
 * @template TSource 原生数据源句柄类型，关联数据绑定与执行器支持的源；默认 `never` 表示不接入原生源
 * @param spec Plot 根 IR 节点
 * @param request 数据绑定、执行器、血缘与取消信号等准备参数
 * @param options Plot 编译选项
 * @returns 准备完成后兑现为单次执行句柄的 Promise。准备失败时 Promise 拒绝，尚未开始执行图元计算
 */
export const preparePlotData = async <TSource = never>(
  rawSpec: IRPlot,
  request: PlotDataPreparationOptions<TSource>,
  options: PlotsLoweringOptions = {},
): Promise<PlotDataPreparation> => {
  const spec = bindPositionFields(rawSpec, options.definitions?.channels);
  const reference = spec.data.reference;
  if (!Object.hasOwn(request.dataBindings, reference))
    throw new RetikzPlotError(`Plot data binding "${reference}" not found`);

  const binding = request.dataBindings[reference];
  const provenance =
    options.provenance === true || options.datumProvenance === true || options.datumIdField !== undefined;
  const registries = preparePlotRegistries(options);
  assertFieldOrders(spec.data.model, registries.fieldOrders);
  let input: InputDataTransformStage<TSource>;
  if (binding.kind === 'rows') {
    const rows = provenance ? tagSourceIndex(binding.rows) : binding.rows;
    const prepared = prepareRows(spec, { [reference]: rows }, options, rows, registries);
    if (options.invalid === 'error') assertAllValuesValid(prepared.normalized, prepared.fieldTypeMap);
    if (options.validateData)
      assertBoundData(
        prepared.normalized,
        prepared.fieldTypeMap,
        typeof options.validateData === 'object' ? (options.validateData.sampleRows ?? 100) : 100,
      );

    input = { kind: 'result', result: { rows: prepared.dataView.rows, model: prepared.dataView.model } };
  } else {
    if (options.datasetFieldMaps !== undefined || options.resolveField !== undefined)
      throw new RetikzPlotError(
        'Plot canonical result/source bindings cannot use source format, datasetFieldMaps or parsers',
      );

    const canonical = resolveCanonicalDataInput(binding, spec.data.model);
    if (canonical.kind === 'source') {
      input = canonical;
    } else {
      const view = createDataView(
        provenance ? tagSourceIndex(canonical.result.rows) : canonical.result.rows,
        canonical.result.model,
      );
      if (options.invalid === 'error' || options.validateData) {
        const fieldTypeMap: FieldMeasurementTypeMap = new Map();

        for (const field of view.model) {
          if (field.type !== undefined) fieldTypeMap.set(field.name, field.type);
        }

        if (options.invalid === 'error') assertAllValuesValid(view.rows, fieldTypeMap);
        if (options.validateData)
          assertBoundData(
            view.rows,
            fieldTypeMap,
            typeof options.validateData === 'object' ? (options.validateData.sampleRows ?? 100) : 100,
          );
      }

      input = { kind: 'result', result: { ...canonical.result, rows: view.rows, model: view.model } };
    }
  }

  const preserveProvenance =
    provenance ||
    (input.kind === 'result' &&
      input.result.rows.some(row => readSourceIndex(row) !== undefined || readSourceIndices(row) !== undefined));
  const executor =
    request.dataTransformExecutor ??
    createDataTransformExecutor<TSource>({
      dataTransformImplementations: options.implementations?.dataTransforms,
      dataReducerImplementations: options.implementations?.dataReducers,
      dataSelectorImplementations: options.implementations?.dataSelectors,
      dataRegressionImplementations: options.implementations?.dataRegressions,
    });
  const semantic = {
    registries: {
      transforms: registries.dataTransforms,
      reducers: registries.transformContext.registries?.reducers,
      selectors: registries.transformContext.registries?.selectors,
      regressions: registries.transformContext.registries?.regressions,
    },
  };
  const descriptor = describeDataTransformInput(input);
  assertFieldOrders(descriptor.model, registries.fieldOrders);
  const rootResolution = resolveDataTransforms(spec.transform ?? [], descriptor.model, semantic);
  const model = rootResolution.stages.at(-1)?.outputModel ?? rootResolution.inputModel;
  const markResolutions = spec.marks.map(mark =>
    isSingleMark(mark, { registry: registries.marks })
      ? undefined
      : resolveDataTransforms(plotMarkTransformsOf(mark), model, semantic),
  );

  // 对 canonical result / source 绑定同步核对图元 encoding 字段存在性（遵循空数据规则，且变换后不以变换前样本补证）
  const sampleRows = input.kind === 'result' ? input.result.rows : undefined;
  const hasExplicitModel = spec.data.model !== undefined || descriptor.model.length > 0;
  for (const [markIndex, mark] of spec.marks.entries()) {
    const resolution = markResolutions[markIndex];
    if (resolution === undefined) continue;
    const finalModel = resolution.stages.at(-1)?.outputModel ?? model;
    const hasTransforms = rootResolution.stages.length > 0 || resolution.stages.length > 0;
    assertMarkEncodingFieldsAvailable({
      markIndex,
      fields: collectMarkEncodingFields(mark, registries.marks),
      model: finalModel,
      rows: sampleRows,
      hasTransforms,
      hasExplicitModel,
    });
  }

  const prepareScope = async (
    scope: string,
    scopeDescriptor: typeof descriptor,
    resolution: typeof rootResolution,
    dataExecution: IRDataExecution | undefined,
    lineage: typeof request.lineage,
  ) => {
    for (const stage of resolution.stages) assertFieldOrders(stage.outputModel, registries.fieldOrders);
    try {
      const prepared = await executor.prepare(scopeDescriptor, resolution, {
        dataExecution,
        provenance: preserveProvenance,
        lineage,
        signal: request.signal,
      });
      if (prepared.kind === 'unsupported')
        throw new RetikzPlotError(
          `Plot ${scope}: ${prepared.diagnostics.map(diagnostic => diagnostic.message).join('; ')}`,
        );

      return prepared;
    } catch (cause) {
      throw new RetikzPlotError(
        `Plot ${scope} preparation failed: ${cause instanceof Error ? cause.message : String(cause)}`,
        { cause },
      );
    }
  };

  const root = await prepareScope(
    'root',
    descriptor,
    rootResolution,
    getPlotDataExecution(spec.dataExecution, 'root'),
    request.lineage,
  );
  const marks: Array<Extract<DataTransformPreparation<TSource>, { kind: 'ready' }> | undefined> = [];

  for (const [index, resolution] of markResolutions.entries())
    marks.push(
      resolution === undefined
        ? undefined
        : await prepareScope(
            `mark[${index}]`,
            { kind: 'result', model },
            resolution,
            getPlotDataExecution(spec.dataExecution, 'marks'),
            resolution.stages.length === 0 ? undefined : request.lineage,
          ),
    );
  const view = resolveView(spec);
  let consumed = false;

  return {
    execute: async (): Promise<PreparedPlotData> => {
      if (consumed) throw new RetikzPlotError('Plot data preparation can execute only once');

      consumed = true;

      const run = async (
        scope: string,
        prepared: Extract<DataTransformPreparation<TSource>, { kind: 'ready' }>,
        actual: InputDataTransformStage<TSource>,
      ) => {
        try {
          const result = await prepared.bind(actual).execute();
          assertFieldOrders(result.model, registries.fieldOrders);
          return result;
        } catch (cause) {
          throw new RetikzPlotError(`Plot ${scope} execution failed`, { cause });
        }
      };

      const rootResult = await run('root', root, input);
      const scopeIds = new Set(view.coordinateScopes.scopes.map(scope => scope.id));
      const panels = view.facets.flatMap(facet => resolveFacetPanels(facet, rootResult.rows, scopeIds));
      const hasFacets = view.facets.length > 0;
      const markResults: Array<DataTransformResult | undefined> = [];

      for (const [index, prepared] of marks.entries()) {
        const mark = spec.marks[index];
        const belongsToFacet = hasFacets && view.facets.some(facet => doesItemMatchFacet(mark, facet));
        markResults.push(
          prepared === undefined || belongsToFacet
            ? undefined
            : await run(`mark[${index}]`, prepared, {
                kind: 'result',
                result: { rows: rootResult.rows, model: rootResult.model },
              }),
        );
      }

      const panelResults: Array<Array<DataTransformResult | undefined>> = [];

      for (const [panelIndex, panel] of panels.entries()) {
        const results: Array<DataTransformResult | undefined> = [];

        for (const [markIndex, prepared] of marks.entries()) {
          const mark = spec.marks[markIndex];
          results.push(
            prepared === undefined || !doesItemMatchFacet(mark, panel.facet)
              ? undefined
              : await run(`facet[${panelIndex}].mark[${markIndex}]`, prepared, {
                  kind: 'result',
                  result: { rows: panel.rows, model: rootResult.model },
                }),
          );
        }

        panelResults.push(results);
      }

      return { root: rootResult, marks: markResults, panels: panelResults };
    },
  };
};
