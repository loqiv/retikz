import type { IRPlotPathMark } from '../../../schemas';
import type { MarkDefinition } from '../types';

/** 内置 path mark 纯领域 definition（字段收集归 `resolve/mark`，Core IR 下沉归 `pipeline/mark`） */
export const pathMarkDefinition: MarkDefinition<IRPlotPathMark> = {
  host: 'path',
};
