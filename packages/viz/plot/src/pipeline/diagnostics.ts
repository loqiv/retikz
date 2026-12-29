import type { DataRecord } from '@retikz/data';
import type { PropertyPath } from '@retikz/foundation';

import type { PlotWarning } from '../contract';
import { DEFAULT_PLOT_WARNINGS, PlotWarningCode } from '../contract';
import type { PlotWarningEvent, PlotWarningReporter } from '../resolve';
import type { IRPlotMark } from '../schemas';
import { isBuiltinChannelName } from '../schemas';

/** 单条聚合告警保留的样本行索引上限 */
const MAX_SAMPLE_ROW_INDICES = 5;

const EMPTY_WARNINGS: ReadonlyArray<PlotWarning> = Object.freeze([]);

/** 直接挂在图元 `encodings` 根上但不在视觉通道保留集中的内置结构键 */
const BUILTIN_MARK_DIRECT_CHANNELS: ReadonlySet<string> = new Set(['from', 'to']);

/** 直接挂在 `encodings.label[i]` 根上的内置标签通道名（其余自定义标签通道位于 `label[i].channels[target]`） */
const BUILTIN_LABEL_CHANNELS: ReadonlySet<string> = new Set([
  'text',
  'font.size',
  'font.weight',
  'textColor',
  'opacity',
  'position',
  'placement',
  'rotate',
]);

type DiagnosticReporterCursor = {
  rowIndex: number | undefined;
  muted: boolean;
};

type WarningBucket = {
  code: PlotWarningCode;
  markIndex: number;
  markId?: string;
  markType: string;
  channel: string;
  labelIndex?: number;
  field?: string;
  count: number;
  seenRowIndices: Set<number>;
  sampleRowIndices: Array<number>;
  message: string;
};

/** Plot 单次编译与下沉过程共享的聚合诊断收集器 */
export type PlotWarningCollector = {
  /** 在静默诊断上下文内同步执行回调（供 `domainPadding` / `normalExtent` 等前置尺寸探测屏蔽重复或跳过行告警） */
  runMuted: <T>(fn: () => T) => T;
  /** 为指定图元及其按分面顺序展平的行集合创建窄上报器；全部告警关闭时返回 `undefined` */
  forMark: (
    markIndex: number,
    mark: Pick<IRPlotMark, 'id' | 'type'>,
    rows: ReadonlyArray<DataRecord>,
  ) => PlotWarningReporter | undefined;
  /** 封存当前收集器，阻断后续所有诊断写入 */
  seal: () => void;
  /** 导出当前已收集的不可变聚合告警快照（按图元索引与首次出现顺序确定性排列，样本行号升序） */
  flush: () => ReadonlyArray<PlotWarning>;
};

const reporterCursors = new WeakMap<PlotWarningReporter, DiagnosticReporterCursor>();

const insertSampleRowIndex = (samples: Array<number>, rowIndex: number): void => {
  if (samples.length < MAX_SAMPLE_ROW_INDICES) {
    let insertAt = samples.length;
    while (insertAt > 0 && samples[insertAt - 1] > rowIndex) insertAt -= 1;
    samples.splice(insertAt, 0, rowIndex);
    return;
  }
  if (rowIndex >= samples[MAX_SAMPLE_ROW_INDICES - 1]) return;
  let insertAt = MAX_SAMPLE_ROW_INDICES - 1;
  while (insertAt > 0 && samples[insertAt - 1] > rowIndex) insertAt -= 1;
  samples.splice(insertAt, 0, rowIndex);
  samples.pop();
};

/** 创建单次 Plot 下沉使用的聚合告警收集器；空列表短路无分配，同一 `(markIndex, channel, labelIndex, code)` 按展平行索引去重计数 */
export const createPlotWarningCollector = (
  enabledWarnings: ReadonlyArray<PlotWarningCode> | undefined,
): PlotWarningCollector => {
  if (enabledWarnings !== undefined && enabledWarnings.length === 0) {
    return {
      runMuted: fn => fn(),
      forMark: () => undefined,
      seal: () => {},
      flush: () => EMPTY_WARNINGS,
    };
  }

  const enabled = new Set<PlotWarningCode>(enabledWarnings ?? DEFAULT_PLOT_WARNINGS);
  const buckets = new Map<string, WarningBucket>();
  let collectorMuted = false;
  let sealed = false;

  return {
    runMuted: fn => {
      const previous = collectorMuted;
      collectorMuted = true;
      try {
        return fn();
      } finally {
        collectorMuted = previous;
      }
    },
    forMark: (markIndex, mark, rows) => {
      const cursor: DiagnosticReporterCursor = { rowIndex: undefined, muted: false };
      let rowIndexByRecord: Map<DataRecord, number> | undefined;
      const getDiagnosticRowIndex = (event: PlotWarningEvent): number | undefined => {
        if (event.rowIndex !== undefined) return event.rowIndex;
        if (cursor.rowIndex !== undefined) return cursor.rowIndex;
        if (event.row === undefined) return undefined;
        if (rowIndexByRecord === undefined) {
          rowIndexByRecord = new Map();
          for (let index = 0; index < rows.length; index++) {
            const record = rows[index];
            if (!rowIndexByRecord.has(record)) rowIndexByRecord.set(record, index);
          }
        }
        return rowIndexByRecord.get(event.row);
      };

      const reporter: PlotWarningReporter = {
        isEnabled: code => !sealed && !collectorMuted && !cursor.muted && enabled.has(code),
        report: event => {
          if (sealed || collectorMuted || cursor.muted || !enabled.has(event.code)) return;
          const key = `${markIndex}\0${event.channel}\0${event.labelIndex ?? ''}\0${event.code}`;
          const isBindingLevelWarning = event.code === PlotWarningCode.UnconsumedChannel;
          const rowIndex = isBindingLevelWarning ? undefined : getDiagnosticRowIndex(event);
          let bucket = buckets.get(key);
          if (bucket === undefined) {
            bucket = {
              code: event.code,
              markIndex,
              ...(mark.id === undefined ? {} : { markId: mark.id }),
              markType: mark.type,
              channel: event.channel,
              ...(event.labelIndex === undefined ? {} : { labelIndex: event.labelIndex }),
              ...(event.field === undefined ? {} : { field: event.field }),
              count: isBindingLevelWarning ? 1 : 0,
              seenRowIndices: new Set(),
              sampleRowIndices: [],
              message: event.message,
            };
            buckets.set(key, bucket);
            if (isBindingLevelWarning) return;
          } else if (isBindingLevelWarning) {
            return;
          }

          if (rowIndex !== undefined) {
            if (bucket.seenRowIndices.has(rowIndex)) return;
            bucket.seenRowIndices.add(rowIndex);
            insertSampleRowIndex(bucket.sampleRowIndices, rowIndex);
          }
          bucket.count += 1;
        },
      };
      reporterCursors.set(reporter, cursor);
      return reporter;
    },
    seal: () => {
      sealed = true;
    },
    flush: () =>
      Object.freeze(
        Array.from(buckets.values())
          .sort((a, b) => a.markIndex - b.markIndex)
          .map(bucket =>
            Object.freeze({
              code: bucket.code,
              markIndex: bucket.markIndex,
              ...(bucket.markId === undefined ? {} : { markId: bucket.markId }),
              markType: bucket.markType,
              channel: bucket.channel,
              ...(bucket.labelIndex === undefined ? {} : { labelIndex: bucket.labelIndex }),
              ...(bucket.field === undefined ? {} : { field: bucket.field }),
              count: bucket.count,
              sampleRowIndices: Object.freeze([...bucket.sampleRowIndices]),
              message:
                bucket.code === PlotWarningCode.UnconsumedChannel
                  ? bucket.message
                  : `${bucket.message} (${bucket.count} row${bucket.count === 1 ? '' : 's'})`,
            }),
          ),
      ),
  };
};

/** 将 `PlotWarning` 映射为相对 `IRPlot` 根的属性路径，供 Core `CompositeContext.warn` 桥接 */
export const buildPlotWarningSubPath = (warning: PlotWarning): PropertyPath => {
  const base: Array<string | number> = ['marks', warning.markIndex, 'encodings'];
  if (warning.labelIndex !== undefined && warning.channel.startsWith('label.')) {
    const target = warning.channel.slice('label.'.length);
    const labelBase: Array<string | number> = [...base, 'label', warning.labelIndex];
    if (warning.code === PlotWarningCode.UnconsumedChannel) {
      return [...labelBase, 'channels', target];
    }
    return BUILTIN_LABEL_CHANNELS.has(target)
      ? [...labelBase, ...target.split('.')]
      : [...labelBase, 'channels', target];
  }
  if (warning.code === PlotWarningCode.UnconsumedChannel) {
    return [...base, 'channels', warning.channel];
  }
  if (warning.channel === 'opacity') return [...base, 'opacity', 'overall'];
  if (
    isBuiltinChannelName(warning.channel) ||
    (warning.code === PlotWarningCode.SkippedPositionDatum &&
      warning.markType === 'link' &&
      BUILTIN_MARK_DIRECT_CHANNELS.has(warning.channel))
  ) {
    return [...base, ...warning.channel.split('.')];
  }
  return [...base, 'channels', warning.channel];
};

/** 在指定展平行索引上下文内同步执行回调，使嵌套通道解析器精确归因到当前行出现位置（缺少诊断器或行索引时直接执行） */
export const runWithDiagnosticRowIndex = <T>(
  diagnostics: PlotWarningReporter | undefined,
  rowIndex: number | undefined,
  callback: () => T,
): T => {
  if (diagnostics === undefined || rowIndex === undefined) return callback();
  const cursor = reporterCursors.get(diagnostics);
  if (cursor === undefined) return callback();
  const previous = cursor.rowIndex;
  cursor.rowIndex = rowIndex;
  try {
    return callback();
  } finally {
    cursor.rowIndex = previous;
  }
};

/** 在静默诊断上下文内同步执行回调（供 `domainPadding` / `normalExtent` 等前置尺寸探测复用回退值而不发出告警） */
export const runWithDiagnosticsMuted = <T>(diagnostics: PlotWarningReporter | undefined, callback: () => T): T => {
  if (diagnostics === undefined) return callback();
  const cursor = reporterCursors.get(diagnostics);
  if (cursor === undefined) return callback();
  const previous = cursor.muted;
  cursor.muted = true;
  try {
    return callback();
  } finally {
    cursor.muted = previous;
  }
};
