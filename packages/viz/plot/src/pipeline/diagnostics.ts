import type { DataRecord } from '@retikz/data';
import type { PropertyPath } from '@retikz/foundation';

import type { PlotWarning, PlotWarningCode, PlotWarningEvent, PlotWarningReporter } from '../contract';
import { DEFAULT_PLOT_WARNINGS } from '../contract';
import type { IRPlotMark } from '../schemas';
import type { DiagnosticReporterCursor } from '../shared';
import { registerDiagnosticCursor } from '../shared';

/** 单条聚合告警保留的样本行索引上限 */
const MAX_SAMPLE_ROW_INDICES = 5;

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

/** Plot 单次下沉过程共享的聚合诊断收集器 */
export type PlotWarningCollector = {
  /** 判断指定告警类型是否启用 */
  isEnabled: (code: PlotWarningCode) => boolean;
  /** 在静默诊断上下文内同步执行回调（供 `domainPadding` / `normalExtent` 等前置尺寸探测屏蔽重复或跳过行告警） */
  runMuted: <T>(fn: () => T) => T;
  /** 为指定图元及其按分面顺序展平的行集合创建窄上报器；全部告警关闭时返回 `undefined` */
  forMark: (
    markIndex: number,
    mark: Pick<IRPlotMark, 'id' | 'type'>,
    rows: ReadonlyArray<DataRecord>,
  ) => PlotWarningReporter | undefined;
  /** 导出当前已收集的聚合告警列表（确定性首次出现顺序，样本行号升序） */
  flush: () => ReadonlyArray<PlotWarning>;
};

const EMPTY_WARNINGS: ReadonlyArray<PlotWarning> = Object.freeze([]);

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

/**
 * 创建单次 Plot 下沉使用的聚合告警收集器
 * @description 传入空列表时跳过 `Set` 与上报器分配直接短路；同一 `(markIndex, channel, labelIndex, code)` 按展平行索引去重计数
 * @param enabledWarnings 启用的告警类型白名单；省略时采用 `DEFAULT_PLOT_WARNINGS`
 * @returns 诊断收集器实例
 */
export const createPlotWarningCollector = (
  enabledWarnings: ReadonlyArray<PlotWarningCode> | undefined,
): PlotWarningCollector => {
  if (enabledWarnings !== undefined && enabledWarnings.length === 0) {
    return {
      isEnabled: () => false,
      runMuted: fn => fn(),
      forMark: () => undefined,
      flush: () => EMPTY_WARNINGS,
    };
  }

  const enabled = new Set<PlotWarningCode>(enabledWarnings ?? DEFAULT_PLOT_WARNINGS);
  const buckets = new Map<string, WarningBucket>();
  let collectorMuted = false;

  return {
    isEnabled: code => !collectorMuted && enabled.has(code),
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
      const resolveRowIndex = (event: PlotWarningEvent): number | undefined => {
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
        isEnabled: code => !collectorMuted && !cursor.muted && enabled.has(code),
        report: event => {
          if (collectorMuted || cursor.muted || !enabled.has(event.code)) return;
          const key = `${markIndex}\0${event.channel}\0${event.labelIndex ?? ''}\0${event.code}`;
          const rowIndex = resolveRowIndex(event);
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
              count: 0,
              seenRowIndices: new Set(),
              sampleRowIndices: [],
              message: event.message,
            };
            buckets.set(key, bucket);
          }

          if (rowIndex !== undefined) {
            if (bucket.seenRowIndices.has(rowIndex)) return;
            bucket.seenRowIndices.add(rowIndex);
            insertSampleRowIndex(bucket.sampleRowIndices, rowIndex);
          }
          bucket.count += 1;
        },
      };
      registerDiagnosticCursor(reporter, cursor);
      return reporter;
    },
    flush: () =>
      Array.from(buckets.values(), bucket => ({
        code: bucket.code,
        markIndex: bucket.markIndex,
        ...(bucket.markId === undefined ? {} : { markId: bucket.markId }),
        markType: bucket.markType,
        channel: bucket.channel,
        ...(bucket.labelIndex === undefined ? {} : { labelIndex: bucket.labelIndex }),
        ...(bucket.field === undefined ? {} : { field: bucket.field }),
        count: bucket.count,
        sampleRowIndices: bucket.sampleRowIndices,
        message: `${bucket.message} (${bucket.count} row${bucket.count === 1 ? '' : 's'})`,
      })),
  };
};

/**
 * 将 `PlotWarning` 映射为相对 Plot 节点的属性路径，供 Core `CompositeContext.warn` 桥接
 * @param warning 已聚合的 Plot 告警条目
 * @returns 相对 `IRPlot` 根的属性路径
 */
export const resolvePlotWarningSubPath = (warning: PlotWarning): PropertyPath => {
  const base: Array<string | number> = ['marks', warning.markIndex, 'encodings'];
  if (warning.channel.startsWith('label.')) {
    const rest = warning.channel.slice('label.'.length).split('.');
    return [...base, 'label', ...(warning.labelIndex === undefined ? [] : [warning.labelIndex]), ...rest];
  }
  switch (warning.channel) {
    case 'opacity':
      return [...base, 'opacity', 'overall'];
    case 'fillOpacity':
      return [...base, 'opacity', 'fill'];
    case 'strokeOpacity':
      return [...base, 'opacity', 'stroke'];
    default:
      return [...base, ...warning.channel.split('.')];
  }
};
