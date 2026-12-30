import type { CssColorValue } from '@retikz/core';
import { readPropertyPath } from '@retikz/foundation';

import type {
  SemanticTableCell,
  SemanticTableModel,
  TableCellAppearanceTracePath,
  TableCellPlanSource,
  TableLegendDescriptor,
} from '../../contract';
import { TableCellAppearanceTracePathSchema, TableCellPlanSourceKind } from '../../contract';
import { RetikzTableError } from '../../error';
import { resolveCellVisualScaleRegistry } from '../../providers';
import { resolveCellVisualScale } from '../../providers/encoding';
import type {
  IRTableCellStyle,
  IRTableCellRule,
  IRTableCellVisualEncoding,
  IRTableFormatterReference,
  IRTablePresentationReference,
} from '../../schemas';
import {
  TableCellStyleSchema,
  TableCellContentStyleSchema,
  BuiltinTableCellFormatter,
  TableCellLocation,
  TableCellPayloadKind,
  BuiltinTableCellPresentation,
  TableVisualChannel,
} from '../../schemas';
import { cascadeTableCellAppearance } from './cascade';
import { doesTableCellMatchSelector } from './match';
import type {
  TableCellPlanResolution,
  TablePlanResolution,
  TableCellPlansResolveOptions,
  TableCellAppearanceTrace,
} from './types';

const DEFAULT_SOURCE = { kind: TableCellPlanSourceKind.Default } as const;

const STRUCTURE_SOURCE = { kind: TableCellPlanSourceKind.Structure } as const;

const VALID_TRACE_PATHS: ReadonlySet<string> = new Set(TableCellAppearanceTracePathSchema.options);

type MutableValuePlan = {
  kind: 'value';
  cellId?: string;
  formatter: IRTableFormatterReference;
  presentation: IRTablePresentationReference;
  appearance: IRTableCellStyle;
  trace: {
    formatter: TableCellPlanSource;
    presentation: TableCellPlanSource;
    appearance: TableCellAppearanceTrace;
    matchedRuleIndices: Array<number>;
    encodingIds?: Array<string>;
  };
};

type MutableContentPlan = {
  kind: 'content';
  cellId?: string;
  appearance: IRTableCellStyle;
  trace: { appearance: TableCellAppearanceTrace; matchedRuleIndices: Array<number> };
};

type MutablePlan = MutableValuePlan | MutableContentPlan;

/** 查找表格默认样式中某个属性路径最终生效的来源层 */
const defaultsSourceOf = (
  layers: NonNullable<TableCellPlansResolveOptions['defaultTable']>['layers'] | undefined,
  path: ReadonlyArray<string>,
): TableCellPlanSource => {
  const layer = layers?.findLast(item => readPropertyPath(item.defaults, path) !== undefined);
  return layer === undefined ? DEFAULT_SOURCE : { kind: TableCellPlanSourceKind.Defaults, path: layer.path };
};

/** 递归收集默认外观中的叶字段并写入逐叶溯源记录 */
const traceAppearanceLeaves = (
  value: unknown,
  appearancePath: ReadonlyArray<string>,
  defaultsPath: ReadonlyArray<string>,
  layers: NonNullable<TableCellPlansResolveOptions['defaultTable']>['layers'] | undefined,
  trace: Partial<Record<TableCellAppearanceTracePath, TableCellPlanSource>>,
): void => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    const path = '/' + appearancePath.join('/');
    if (VALID_TRACE_PATHS.has(path)) {
      trace[path as TableCellAppearanceTracePath] = defaultsSourceOf(layers, defaultsPath);
    }

    return;
  }

  Object.entries(value).forEach(([key, child]) =>
    traceAppearanceLeaves(child, [...appearancePath, key], [...defaultsPath, key], layers, trace),
  );
};

/** 根据已解析的表格默认样式构造指定区域单元格的默认外观及逐叶溯源 */
const styleAppearanceForLocation = (
  location: 'columnHeader' | 'body',
  defaultTable: TableCellPlansResolveOptions['defaultTable'],
  shouldCaptureArtifacts: boolean,
): Readonly<{ appearance: IRTableCellStyle; trace: TableCellAppearanceTrace }> => {
  const defaults = defaultTable?.defaults.defaultCellStyle?.[location];
  const layers = defaultTable?.layers;
  const trace: Partial<Record<TableCellAppearanceTracePath, TableCellPlanSource>> = {};
  const appearance: IRTableCellStyle = {};

  if (defaults?.background?.fill !== undefined) {
    appearance.background = TableCellStyleSchema.shape.background.unwrap().parse({
      fill: defaults.background.fill,
      fillOpacity: defaults.background.fillOpacity ?? 1,
    });
  }

  if (defaults?.content !== undefined) {
    appearance.content = TableCellContentStyleSchema.parse(defaults.content);
  }

  if (defaults?.borders !== undefined) {
    appearance.borders = TableCellStyleSchema.shape.borders.unwrap().parse(defaults.borders);
  }

  if (shouldCaptureArtifacts) {
    if (appearance.background !== undefined)
      traceAppearanceLeaves(
        appearance.background,
        ['background'],
        ['defaultCellStyle', location, 'background'],
        layers,
        trace,
      );

    if (defaults?.background?.fillOpacity === undefined) {
      delete trace['/background/fillOpacity'];
    }

    if (appearance.content !== undefined)
      traceAppearanceLeaves(appearance.content, ['content'], ['defaultCellStyle', location, 'content'], layers, trace);
  }

  if (appearance.borders !== undefined)
    Object.keys(appearance.borders).forEach(side => {
      const path = `/borders/${side}`;
      if (VALID_TRACE_PATHS.has(path)) {
        trace[path as TableCellAppearanceTracePath] = defaultsSourceOf(layers, [
          'defaultCellStyle',
          location,
          'borders',
          side,
        ]);
      }
    });

  return { appearance, trace };
};

/** 合并默认样式与结构显式边框以生成单元格初始外观 */
const initialAppearanceOf = (
  cell: SemanticTableCell,
  styleByLocation: Readonly<
    Record<'columnHeader' | 'body', Readonly<{ appearance: IRTableCellStyle; trace: TableCellAppearanceTrace }>>
  >,
  shouldCaptureArtifacts: boolean,
): Readonly<{ appearance: IRTableCellStyle; trace: TableCellAppearanceTrace }> => {
  const location = cell.location === TableCellLocation.ColumnHeader ? 'columnHeader' : 'body';
  const style = styleByLocation[location];
  if (cell.layout.borders === undefined) return style;

  return cascadeTableCellAppearance(
    style.appearance,
    style.trace,
    { borders: cell.layout.borders as IRTableCellStyle['borders'] },
    STRUCTURE_SOURCE,
    shouldCaptureArtifacts,
  );
};

/** 为单个规范单元格初始化包含默认值、默认样式与结构声明的计划 */
const initialPlanOf = (
  cell: SemanticTableCell,
  styleByLocation: Readonly<
    Record<'columnHeader' | 'body', Readonly<{ appearance: IRTableCellStyle; trace: TableCellAppearanceTrace }>>
  >,
  shouldCaptureArtifacts: boolean,
): MutablePlan => {
  const initial = initialAppearanceOf(cell, styleByLocation, shouldCaptureArtifacts);
  if (cell.payload.kind === TableCellPayloadKind.Content) {
    return {
      kind: TableCellPayloadKind.Content,
      ...(cell.id === undefined ? {} : { cellId: cell.id }),
      appearance: initial.appearance,
      trace: { appearance: initial.trace, matchedRuleIndices: [] },
    };
  }

  return {
    kind: TableCellPayloadKind.Value,
    ...(cell.id === undefined ? {} : { cellId: cell.id }),
    formatter: cell.payload.formatter ?? { name: BuiltinTableCellFormatter.Identity },
    presentation: cell.payload.presentation ?? { name: BuiltinTableCellPresentation.Text },
    appearance: initial.appearance,
    trace: {
      formatter: cell.payload.formatter === undefined ? DEFAULT_SOURCE : STRUCTURE_SOURCE,
      presentation: cell.payload.presentation === undefined ? DEFAULT_SOURCE : STRUCTURE_SOURCE,
      appearance: initial.trace,
      matchedRuleIndices: [],
    },
  };
};

/** 将视觉编码计算出的颜色写入单个标量值单元格计划 */
const applyEncodingColor = (
  plan: MutableValuePlan,
  encoding: IRTableCellVisualEncoding,
  color: string,
  shouldCaptureArtifacts: boolean,
): void => {
  const source = { kind: TableCellPlanSourceKind.Encoding, encodingId: encoding.id } as const;
  const cssColor = color as CssColorValue;
  if (encoding.channel === TableVisualChannel.BackgroundFill) {
    plan.appearance = {
      ...plan.appearance,
      background: {
        fill: cssColor,
        ...(plan.appearance.background?.fillOpacity === undefined
          ? {}
          : { fillOpacity: plan.appearance.background.fillOpacity }),
      },
    };
    if (shouldCaptureArtifacts) plan.trace.appearance = { ...plan.trace.appearance, '/background/fill': source };
  } else {
    plan.appearance = {
      ...plan.appearance,
      content: {
        ...plan.appearance.content,
        defaults: {
          ...plan.appearance.content?.defaults,
          style: { ...plan.appearance.content?.defaults?.style, color: cssColor },
          node: {
            ...plan.appearance.content?.defaults?.node,
            style: { ...plan.appearance.content?.defaults?.node?.style, textColor: cssColor },
          },
        },
      },
    };
    if (shouldCaptureArtifacts)
      plan.trace.appearance = { ...plan.trace.appearance, '/content/defaults/style/color': source };
  }

  if (shouldCaptureArtifacts) {
    plan.trace.encodingIds ??= [];
    plan.trace.encodingIds.push(encoding.id);
  }
};

/** 按声明顺序将命中的单元格规则叠加到单个单元格计划 */
const applyRule = (
  plan: MutablePlan,
  rule: IRTableCellRule,
  ruleIndex: number,
  cellLabel: string,
  shouldCaptureArtifacts: boolean,
): void => {
  if (shouldCaptureArtifacts) plan.trace.matchedRuleIndices.push(ruleIndex);
  const source = { kind: TableCellPlanSourceKind.RootRule, ruleIndex } as const;
  if (plan.kind === TableCellPayloadKind.Content) {
    if (rule.formatter !== undefined) {
      throw new RetikzTableError(
        `table: rule ${ruleIndex} matched content Cell ${cellLabel} and cannot override formatter`,
      );
    }

    if (rule.presentation !== undefined) {
      throw new RetikzTableError(
        `table: rule ${ruleIndex} matched content Cell ${cellLabel} and cannot override presentation`,
      );
    }
  } else {
    if (rule.formatter !== undefined) {
      plan.formatter = rule.formatter;
      if (shouldCaptureArtifacts) plan.trace.formatter = source;
    }

    if (rule.presentation !== undefined) {
      plan.presentation = rule.presentation;
      if (shouldCaptureArtifacts) plan.trace.presentation = source;
    }
  }

  if (rule.style !== undefined) {
    const cascaded = cascadeTableCellAppearance(
      plan.appearance,
      plan.trace.appearance,
      rule.style,
      source,
      shouldCaptureArtifacts,
    );
    plan.appearance = cascaded.appearance;
    plan.trace.appearance = cascaded.trace;
  }
};

/** 结合默认样式、视觉编码与根级规则解析全部规范单元格的最终计划、编码摘要与图例描述；规则覆盖直接内容单元格的格式化器或呈现器、或比例尺解析失败时抛出错误 */
export const resolveTableCellPlans = (
  model: SemanticTableModel,
  options: TableCellPlansResolveOptions,
): TablePlanResolution => {
  const shouldCaptureArtifacts = options.shouldCaptureArtifacts ?? true;
  const parsedRules = options.rules ?? [];
  const parsedEncodings = options.encodings ?? [];
  const registry =
    parsedEncodings.length === 0 ? undefined : resolveCellVisualScaleRegistry(options.visualScaleDefinitions);
  const styleByLocation = {
    columnHeader: styleAppearanceForLocation('columnHeader', options.defaultTable, shouldCaptureArtifacts),
    body: styleAppearanceForLocation('body', options.defaultTable, shouldCaptureArtifacts),
  };
  const plans = model.cells.map(cell => initialPlanOf(cell, styleByLocation, shouldCaptureArtifacts));
  const legendDescriptors: Array<TableLegendDescriptor> = [];
  const encodingSummaries = parsedEncodings.map((encoding, encodingIndex) => {
    const selected = model.cells.flatMap((cell, index) =>
      cell.payload.kind === TableCellPayloadKind.Value &&
      cell.payload.value !== null &&
      doesTableCellMatchSelector(cell, encoding.selector)
        ? [{ cell, index, value: cell.payload.value }]
        : [],
    );
    const resolution = resolveCellVisualScale({
      scaleReference: encoding.scale,
      values: selected.map(candidate => candidate.value),
      context: options.scaleContext,
      registry: registry!,
      encodingIndex,
    });
    const cellIndices: Array<number> = [];
    if (resolution !== undefined) {
      selected.forEach(candidate => {
        const color = resolution.of(candidate.value);
        if (color === undefined) return;

        const plan = plans[candidate.index];
        if (plan.kind !== TableCellPayloadKind.Value)
          throw new RetikzTableError('table: internal encoding candidate kind differs');

        applyEncodingColor(plan, encoding, color, shouldCaptureArtifacts);
        if (shouldCaptureArtifacts) cellIndices.push(candidate.index);
      });
      if (shouldCaptureArtifacts && typeof encoding.legend === 'object') {
        legendDescriptors.push({
          encodingId: encoding.id,
          channel: encoding.channel,
          scaleName: encoding.scale.name,
          ...(encoding.legend.title === undefined ? {} : { title: encoding.legend.title }),
          form: resolution.legendForm,
          domain: [...resolution.domain],
          range: [...resolution.range] as Array<CssColorValue>,
          ...(resolution.edges === undefined ? {} : { edges: [...resolution.edges] }),
        });
      }
    }

    return { id: encoding.id, channel: encoding.channel, scaleName: encoding.scale.name, cellIndices };
  });

  parsedRules.forEach((rule, ruleIndex) => {
    model.cells.forEach((cell, cellIndex) => {
      if (doesTableCellMatchSelector(cell, rule.selector)) {
        const cellLabel = cell.id === undefined ? `${cell.rowIndex}:${cell.columnIndex}` : `"${cell.id}"`;
        applyRule(plans[cellIndex], rule, ruleIndex, cellLabel, shouldCaptureArtifacts);
      }
    });
  });

  return {
    cells: plans satisfies Array<TableCellPlanResolution>,
    legendDescriptors,
    encodings: shouldCaptureArtifacts ? encodingSummaries : [],
  };
};
