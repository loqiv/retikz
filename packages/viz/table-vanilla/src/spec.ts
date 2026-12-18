import { createDetailTableIR, createManualTableIR } from '@retikz/table';
import type { DetailTableOptions, IRDetailTable, IRManualTable, IRTable, ManualTableOptions } from '@retikz/table';
import { embed } from '@retikz/vanilla';
import type { InputEmbed } from '@retikz/vanilla';

import { tableInputEmbedAdapter } from './adapter';
import type { InputTableEmbed, InputTableData } from './normalize/table';

/**
 * 根据明细表格配置构造独立的明细表格 IR
 * @param options 明细表格构造选项
 * @returns 独立的明细表格组合 IR
 */
export const detailTable = (options: DetailTableOptions): IRDetailTable => createDetailTableIR(options);

/**
 * 根据手工表格配置构造独立的手工表格 IR
 * @param options 手工表格构造选项
 * @returns 独立的手工表格组合 IR
 */
export const manualTable = (options: ManualTableOptions): IRManualTable => createManualTableIR(options);

/**
 * 将表格 IR 与数据集、扩展选项包装为可嵌入 `@retikz/vanilla` 场景的嵌入式输入节点
 * @param spec 顶层表格组合 IR
 * @param options 可选的外部数据集或预处理数据、表格扩展选项及单元格内嵌组合定义
 * @returns 绑定了 `tableInputEmbedAdapter` 的嵌入式输入节点
 */
export const embedTable = (
  spec: IRTable,
  options: InputTableData & Pick<InputTableEmbed, 'composites' | 'lowerOptions'> = {},
): InputEmbed<InputTableEmbed> =>
  embed({
    adapter: tableInputEmbedAdapter,
    ...(spec.id === undefined ? {} : { id: spec.id }),
    props: { table: spec, ...options },
  });
