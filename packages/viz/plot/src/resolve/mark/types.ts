import type { IRNodeTarget } from '@retikz/core';
import type { DataView } from '@retikz/data';

import type { AnchorOwner, MarkAnchorIdentity, MarkInstance } from '../../contract';
import type { AnyMarkDefinition } from '../../providers';
import type { IRPlotMark, IRPlotMarkTarget, PlotMark } from '../../schemas';

/** 单个图元及其当前可见数据行的 lowering 视图 */
export type MarkDataView = {
  /** Source marks 数组中的稳定序号 */
  markIndex: number;
  /** 当前 scope 消费的 mark operation */
  mark: IRPlotMark;
  /** 当前作用域的完整数据行与字段模型 */
  dataView: DataView;
};

/** 图元领域解析器使用的内置行为定义表上下文 */
export type MarkResolveContext = {
  /** provider 层的内置图元行为定义 */
  registry: Readonly<Record<PlotMark, AnyMarkDefinition>>;
};

/** 已与行为定义配对的图元操作 */
export type MarkOperationResolution = {
  /** 与 operation type 对应的 lowering definition */
  definition: AnyMarkDefinition;
  /** 已类型化的 JSON 图元操作 */
  operation: IRPlotMark;
};

/** 单个视图内的 Mark 目标解析能力 */
export type MarkTargetResolution = {
  /** 登记实际生成的可寻址实体 */
  register: (identity: MarkAnchorIdentity, owner: AnchorOwner, kind: 'node' | 'coordinate') => void;
  /** 解析已经声明并生成的端点目标 */
  reference: (target: IRPlotMarkTarget, instance: MarkInstance, owner: AnchorOwner) => IRNodeTarget;
};
