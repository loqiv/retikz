import type { PlotWarningReporter } from '../contract';

/** 图元诊断上报器的内部游标状态（供同步遍历传当前展平行索引与静默探测） */
export type DiagnosticReporterCursor = {
  /** 当前同步遍历到的按分面展平 0-based 行索引 */
  rowIndex: number | undefined;
  /** 是否处于静默探测阶段（如 `domainPadding` / `normalExtent`） */
  muted: boolean;
};

const reporterCursors = new WeakMap<PlotWarningReporter, DiagnosticReporterCursor>();

/** 为指定上报器登记内部游标对象 */
export const registerDiagnosticCursor = (reporter: PlotWarningReporter, cursor: DiagnosticReporterCursor): void => {
  reporterCursors.set(reporter, cursor);
};

/** 在指定展平行索引上下文内同步执行回调，使嵌套通道解析器精确归因到当前行出现位置 */
export const runWithDiagnosticRowIndex = <T>(
  diagnostics: PlotWarningReporter | undefined,
  rowIndex: number,
  fn: () => T,
): T => {
  if (diagnostics === undefined) return fn();
  const cursor = reporterCursors.get(diagnostics);
  if (cursor === undefined) return fn();
  const previous = cursor.rowIndex;
  cursor.rowIndex = rowIndex;
  try {
    return fn();
  } finally {
    cursor.rowIndex = previous;
  }
};

/** 在静默诊断上下文内同步执行回调（供 `domainPadding` / `normalExtent` 等前置尺寸探测复用回退值而不发出告警） */
export const runWithDiagnosticsMuted = <T>(diagnostics: PlotWarningReporter | undefined, fn: () => T): T => {
  if (diagnostics === undefined) return fn();
  const cursor = reporterCursors.get(diagnostics);
  if (cursor === undefined) return fn();
  const previous = cursor.muted;
  cursor.muted = true;
  try {
    return fn();
  } finally {
    cursor.muted = previous;
  }
};
