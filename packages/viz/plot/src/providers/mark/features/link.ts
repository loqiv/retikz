import type { IRPlotLinkMark } from '../../../schemas';
import type { MarkDefinition } from '../types';

/** 内置 link mark 纯领域 definition（字段收集归 `resolve/mark`，Core IR 下沉归 `pipeline/mark`） */
export const linkMarkDefinition: MarkDefinition<IRPlotLinkMark> = {
  host: 'path',
};
