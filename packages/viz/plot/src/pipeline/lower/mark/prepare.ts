import type { IRPaintValue, IRStep, IRTarget, IRTextBlock } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type { MarkChannels, MarkInstance } from '../../../contract';
import { PlotWarningCode } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { expandLabelEntries, resolveLabelText } from '../../../resolve';
import { LinkMarkKind, PlotMark } from '../../../schemas';
import type { CompiledLinkEndpoint, CompiledLinkMark, CompiledMark, CompiledPathMark } from '../../compile';
import { evaluateMarkPaint } from '../../compile';
import { runWithDiagnosticRowIndex } from '../../diagnostics';
import { pathCommandsToSteps } from '../path-commands';
import type { CoreMarkLoweringContext } from '../types';
import type { MarkLowerCompiledInputByType } from './contract';
import { createLinkStepsLowerer } from './link-steps';
import { compiledPathCurveToSteps } from './path';

/** 带面板局部行索引的内部路径分段 */
export type InternalPathSegment = Readonly<{
  series?: string | number;
  rows: ReadonlyArray<DataRecord>;
  rowIndices: ReadonlyArray<number>;
  steps: ReadonlyArray<IRStep>;
  bridgesNulls?: boolean;
  representativeRowIndex?: number;
}>;

/** 已完成符号目标解析与缺测端点过滤的连线项 */
export type PreparedLinkItem = Readonly<{
  instance: MarkInstance;
  occurrenceIndex?: number;
  steps: ReadonlyArray<IRStep>;
}>;

/** 按图元类型判别的已准备下沉输入 */
export type PreparedMarkLowerInput =
  | Readonly<{
      kind: 'point';
      compiledInput: MarkLowerCompiledInputByType['point'];
      itemCount: number;
    }>
  | Readonly<{
      kind: 'interval';
      compiledInput: MarkLowerCompiledInputByType['interval'];
      itemCount: number;
    }>
  | Readonly<{
      kind: 'path';
      compiledInput: MarkLowerCompiledInputByType['path'];
      internalSegments: ReadonlyArray<InternalPathSegment>;
      itemCount: number;
    }>
  | Readonly<{
      kind: 'link';
      compiledInput: MarkLowerCompiledInputByType['link'];
      items: ReadonlyArray<PreparedLinkItem>;
      itemCount: number;
    }>;

/** 按编译项/分段绑定精确诊断行游标的懒通道与文本读取器 */
export type MarkLowerItemReaders = Readonly<{
  readItemChannel: (itemIndex: number, name: string) => JsonValue | undefined;
  readItemLabelChannel: (itemIndex: number, labelIndex: number, name: string) => JsonValue | undefined;
  readItemText: (itemIndex: number) => IRTextBlock | undefined;
  readItemLabelText: (itemIndex: number, labelIndex: number) => IRTextBlock | undefined;
  readSegmentPaint?: (
    segmentIndex: number,
    channel: 'fill' | 'stroke',
    fallback?: () => IRPaintValue | undefined,
  ) => IRPaintValue | undefined;
}>;

type ItemLookup = Readonly<{
  row: DataRecord | undefined;
  rowIndex: number | undefined;
}>;

const prepareLinkItems = (
  compiled: CompiledLinkMark,
  context: CoreMarkLoweringContext | undefined,
): Array<PreparedLinkItem> => {
  const { mark } = compiled;
  const diagnostics = context?.diagnostics;
  const isRibbon = mark.properties?.kind === LinkMarkKind.Ribbon;

  const buildEndpointTarget = (
    endpoint: CompiledLinkEndpoint,
    role: string,
    instance: MarkInstance,
  ): IRTarget | undefined => {
    if (endpoint.kind === 'mark') {
      if (context?.targets === undefined) throw new RetikzPlotError('Mark target resolution requires a plot view');
      return context.targets.reference(endpoint.reference, instance, {
        markType: mark.type,
        markId: mark.id,
        markIndex: context.markIndex,
        role,
        ...(instance.kind === 'row'
          ? { kind: 'row', transformedIndex: instance.transformedIndex }
          : { kind: 'single' }),
      });
    }
    if (endpoint.kind === 'missing') return undefined;
    return [endpoint.position[0], endpoint.position[1]];
  };

  const resolved: Array<PreparedLinkItem> = [];
  if (compiled.mode === 'steps') {
    const lowerSteps = createLinkStepsLowerer(mark, compiled.frame, context);
    for (const item of compiled.items) {
      resolved.push({
        instance: item.instance,
        ...(item.occurrenceIndex === undefined ? {} : { occurrenceIndex: item.occurrenceIndex }),
        steps: lowerSteps(item.instance),
      });
    }
    return resolved;
  }

  if (compiled.mode === 'endpoints') {
    for (const item of compiled.items) {
      // 始终先解析两端符号目标再判断坐标缺失，避免缺失坐标吞掉未知目标 key 错误
      const from = buildEndpointTarget(item.from, 'from', item.instance);
      const to = buildEndpointTarget(item.to, 'to', item.instance);
      if (from === undefined || to === undefined) {
        if (item.instance.kind === 'row' && diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
          diagnostics.report({
            code: PlotWarningCode.SkippedPositionDatum,
            channel: from === undefined ? 'from' : 'to',
            row: item.instance.row,
            rowIndex: item.occurrenceIndex,
            message: 'Link endpoint field value is missing or unmappable; datum skipped',
          });
        }
        continue;
      }
      resolved.push({
        instance: item.instance,
        ...(item.occurrenceIndex === undefined ? {} : { occurrenceIndex: item.occurrenceIndex }),
        steps: [
          { type: 'step', kind: 'move', to: from },
          { type: 'step', kind: 'line', to },
        ],
      });
    }
    return resolved;
  }

  for (const item of compiled.items) {
    const lowered = pathCommandsToSteps(item.commands, isRibbon ? { standaloneFullArc: false } : undefined);
    if (lowered === null) {
      throw new RetikzPlotError('Link endpoints require valid mapped-role projection');
    }
    resolved.push({
      instance: item.instance,
      ...(item.occurrenceIndex === undefined ? {} : { occurrenceIndex: item.occurrenceIndex }),
      steps: lowered,
    });
  }
  return resolved;
};

const preparePathSegments = (compiled: CompiledPathMark): Array<InternalPathSegment> => {
  const prepared: Array<InternalPathSegment> = [];
  if (compiled.mode === 'series') {
    for (const group of compiled.seriesGroups) {
      for (const segment of group.segments) {
        const steps = compiledPathCurveToSteps(segment.curve);
        if (steps === null) continue;
        prepared.push({
          series: group.series,
          rows: segment.rows,
          rowIndices: segment.rowIndices,
          steps,
          ...(segment.bridgesNulls === true ? { bridgesNulls: true } : {}),
          ...(segment.representativeRowIndex === undefined
            ? {}
            : { representativeRowIndex: segment.representativeRowIndex }),
        });
      }
    }
    return prepared;
  }

  for (const segment of compiled.segments) {
    const steps = compiledPathCurveToSteps(segment.curve);
    if (steps === null) continue;
    prepared.push({
      rows: segment.rows,
      rowIndices: segment.rowIndices,
      steps,
      ...(segment.bridgesNulls === true ? { bridgesNulls: true } : {}),
      ...(segment.representativeRowIndex === undefined
        ? {}
        : { representativeRowIndex: segment.representativeRowIndex }),
    });
  }
  return prepared;
};

/** 准备下沉前置输入：Link 符号目标解析、Path 曲线转 `IRStep[]`；无可发射项时返回 `null` */
export const prepareMarkLowerInput = (
  compiled: CompiledMark,
  markContext: CoreMarkLoweringContext | undefined,
): PreparedMarkLowerInput | null => {
  if (compiled.kind === 'point') {
    return {
      kind: 'point',
      compiledInput: {
        ...(compiled.orientationRole === undefined ? {} : { orientationRole: compiled.orientationRole }),
        items: compiled.items,
      },
      itemCount: compiled.items.length,
    };
  }
  if (compiled.kind === 'interval') {
    return {
      kind: 'interval',
      compiledInput: {
        locationSource: compiled.locationSource,
        items: compiled.items,
      },
      itemCount: compiled.items.length,
    };
  }
  if (compiled.kind === 'path') {
    const internalSegments = preparePathSegments(compiled);
    if (internalSegments.length === 0) return null;
    return {
      kind: 'path',
      internalSegments,
      compiledInput: {
        hasConnectNullsStyle: compiled.hasConnectNullsStyle,
        mode: compiled.mode,
        segments: internalSegments.map(segment => ({
          ...(segment.series === undefined ? {} : { series: segment.series }),
          rows: segment.rows,
          steps: segment.steps,
          ...(segment.bridgesNulls === true ? { bridgesNulls: true } : {}),
          ...(segment.representativeRowIndex === undefined
            ? {}
            : { representativeRowIndex: segment.representativeRowIndex }),
        })),
      },
      itemCount: internalSegments.length,
    };
  }

  const items = prepareLinkItems(compiled, markContext);
  if (items.length === 0) return null;
  return {
    kind: 'link',
    items,
    compiledInput: { items },
    itemCount: items.length,
  };
};

/** 创建绑定精确诊断行游标的逐项通道与文本读取器 */
export const createMarkLowerReaders = (
  compiled: CompiledMark,
  prepared: PreparedMarkLowerInput,
  channels: MarkChannels,
  markContext: CoreMarkLoweringContext | undefined,
): MarkLowerItemReaders => {
  const { mark } = compiled;
  const diagnostics = markContext?.diagnostics;
  const labelEvaluators = markContext?.labelEvaluators;
  const labelHosts = expandLabelEntries(mark.properties?.label);
  const labelBindings = expandLabelEntries(mark.encodings?.label);

  const lookupItem = (itemIndex: number): ItemLookup => {
    if (!Number.isInteger(itemIndex) || itemIndex < 0 || itemIndex >= prepared.itemCount) {
      return { row: undefined, rowIndex: undefined };
    }
    if (prepared.kind === 'point') {
      const item = prepared.compiledInput.items[itemIndex];
      return {
        row: item.instance.kind === 'row' ? item.instance.row : undefined,
        rowIndex: item.occurrenceIndex,
      };
    }
    if (prepared.kind === 'interval') {
      const item = prepared.compiledInput.items[itemIndex];
      return {
        row: item.instance.kind === 'row' ? item.instance.row : undefined,
        rowIndex: item.occurrenceIndex,
      };
    }
    if (prepared.kind === 'path') {
      const segment = prepared.internalSegments[itemIndex];
      return {
        row: segment.rows[0],
        rowIndex: segment.representativeRowIndex,
      };
    }
    const item = prepared.items[itemIndex];
    return {
      row: item.instance.kind === 'row' ? item.instance.row : undefined,
      rowIndex: item.occurrenceIndex,
    };
  };

  const readItemChannel = (itemIndex: number, name: string): JsonValue | undefined => {
    const evaluator = channels.values?.[name];
    if (evaluator === undefined) return undefined;
    const { row, rowIndex } = lookupItem(itemIndex);
    if (row === undefined) return undefined;
    return runWithDiagnosticRowIndex(diagnostics, rowIndex, () => evaluator(row));
  };

  const readItemLabelChannel = (itemIndex: number, labelIndex: number, name: string): JsonValue | undefined => {
    const entry = labelEvaluators?.[labelIndex]?.[name];
    if (entry === undefined) return undefined;
    const { row, rowIndex } = lookupItem(itemIndex);
    if (row === undefined) return undefined;
    return runWithDiagnosticRowIndex(diagnostics, rowIndex, () => entry.evaluate(row));
  };

  const readItemText = (itemIndex: number): IRTextBlock | undefined => {
    const { row, rowIndex } = lookupItem(itemIndex);
    if (row === undefined) return mark.type === PlotMark.Point ? mark.properties?.text : undefined;
    const evaluator = channels.text;
    if (evaluator === undefined) return undefined;
    return runWithDiagnosticRowIndex(diagnostics, rowIndex, () => evaluator(row));
  };

  const readItemLabelText = (itemIndex: number, labelIndex: number): IRTextBlock | undefined => {
    const host = labelHosts.at(labelIndex);
    const binding = labelBindings.at(labelIndex);
    const { row, rowIndex } = lookupItem(itemIndex);
    if (row === undefined) return host?.text;
    const labelResolver = channels.labelTexts?.[labelIndex];
    const displayFormat =
      host !== undefined && 'displayFormat' in host && typeof host.displayFormat === 'string'
        ? host.displayFormat
        : undefined;
    return runWithDiagnosticRowIndex(diagnostics, rowIndex, () =>
      labelResolver !== undefined
        ? labelResolver(row)
        : resolveLabelText(host?.text, row, { field: binding?.text, displayFormat }),
    );
  };

  const readSegmentPaint =
    prepared.kind === 'path'
      ? (
          segmentIndex: number,
          channel: 'fill' | 'stroke',
          fallback?: () => IRPaintValue | undefined,
        ): IRPaintValue | undefined => {
          const segment = prepared.internalSegments.at(segmentIndex);
          if (segment === undefined) return undefined;
          return runWithDiagnosticRowIndex(diagnostics, segment.representativeRowIndex, () =>
            evaluateMarkPaint(mark, channels, channel, segment.rows, fallback),
          );
        }
      : undefined;

  return {
    readItemChannel,
    readItemLabelChannel,
    readItemText,
    readItemLabelText,
    ...(readSegmentPaint === undefined ? {} : { readSegmentPaint }),
  };
};
