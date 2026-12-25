import type { IRPlotLinkMark } from '../../../schemas';
import type { MarkDefinition } from '../types';

/** 内置 link mark 纯领域 definition（字段收集归 `resolve/mark`，编译与 Core IR 下沉分别归 `pipeline/compile/mark` 与 `pipeline/lower/mark`） */
export const linkMarkDefinition: MarkDefinition<IRPlotLinkMark> = {
  host: 'path',
};
