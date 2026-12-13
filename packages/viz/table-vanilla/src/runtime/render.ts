import type { IRTable } from '@retikz/table';
import { compileTable } from '@retikz/table';

import { renderTableOutput } from './output';
import type { TableRenderArtifactOptions, TableRenderArtifactResult, TableRenderOptions } from './types';

/** 同步编译表格并返回 SVG 与同次布局清单 */
export function renderTable(spec: IRTable, options: TableRenderArtifactOptions): TableRenderArtifactResult;
/** 同步编译表格并返回 SVG 字符串 */
export function renderTable(spec: IRTable, options?: TableRenderOptions): string;
export function renderTable(
  spec: IRTable,
  options: TableRenderOptions | TableRenderArtifactOptions = {},
): string | TableRenderArtifactResult {
  const data = options.datasets ?? {};
  const lowerOptions = options.lowerOptions ?? {};
  const result = compileTable(spec, data, {
    lower: lowerOptions,
    ...(options.theme === undefined ? {} : { theme: options.theme }),
    compile: options.compile,
  });
  return renderTableOutput(result, options);
}
