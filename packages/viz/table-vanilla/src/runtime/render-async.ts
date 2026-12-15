import type { IRTable } from '@retikz/table';
import { prepareTableData } from '@retikz/table';
import { compileToScene, scene } from '@retikz/vanilla';

import { embedTable } from '../spec';
import { renderTableOutput } from './output';
import type { TableRenderArtifactResult, TableRenderAsyncCommonOptions } from './types';

/** 异步准备数据并返回 SVG 与同次布局清单 */
export function renderTableAsync<TSource = never>(
  spec: IRTable,
  options: TableRenderAsyncCommonOptions<TSource> & { artifacts: true },
): Promise<TableRenderArtifactResult>;
/** 异步准备数据并返回 SVG 字符串 */
export function renderTableAsync<TSource = never>(
  spec: IRTable,
  options?: TableRenderAsyncCommonOptions<TSource> & { artifacts?: false },
): Promise<string>;
export async function renderTableAsync<TSource = never>(
  spec: IRTable,
  options: TableRenderAsyncCommonOptions<TSource> & { artifacts?: boolean } = {},
): Promise<string | TableRenderArtifactResult> {
  const preparation = await prepareTableData(
    spec,
    {
      dataBindings:
        options.dataBindings ??
        Object.fromEntries(
          Object.entries(options.datasets ?? {}).map(([name, rows]) => [name, { kind: 'rows' as const, rows }]),
        ),
      dataTransformExecutor: options.dataTransformExecutor,
      signal: options.signal,
    },
    options.lowerOptions,
  );
  const input = embedTable(spec, { preparedData: await preparation.execute(), lowerOptions: options.lowerOptions });
  const result = compileToScene(
    scene({ ...(options.theme === undefined ? {} : { theme: options.theme }), children: [input] }),
    {
      compile: options.compile,
      ...(options.artifacts === true ? { reconciler: { shouldCaptureArtifacts: true } } : {}),
    },
  );
  return renderTableOutput(result, options);
}
