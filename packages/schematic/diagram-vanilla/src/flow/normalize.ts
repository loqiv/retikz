import { DIAGRAM_NAMESPACE, DiagramType } from '@retikz/diagram';
import type { IRFlowDiagram, IRFlowEntity, IRFlowGroup, IRFlowLayout, IRFlowRelation } from '@retikz/diagram/flow';

/** Flow 实体的 Vanilla 编写输入 */
export type InputFlowEntity = IRFlowEntity;

/** Flow 可见分组的 Vanilla 编写输入 */
export type InputFlowGroup = IRFlowGroup;

/** Flow 固定排列容器的 Vanilla 编写输入 */
export type InputFlowLayout = IRFlowLayout;

/** Flow 关系的 Vanilla 编写输入 */
export type InputFlowRelation = IRFlowRelation;

/** Flow 流程图的 Vanilla 编写输入（省略自动填充的 `namespace` 与 `type`） */
export type InputFlowDiagram = Omit<IRFlowDiagram, 'namespace' | 'type'>;

/**
 * 将 Vanilla 流程图输入补全固定标识并浅拷贝各目录与子元素数组，组装为 `IRFlowDiagram`
 * @param input 省略 `namespace` 与 `type` 的流程图输入
 * @returns 带 `namespace: 'diagram'` 与 `type: 'flow'` 的流程图 IR
 */
export const normalizeFlowDiagram = (input: InputFlowDiagram): IRFlowDiagram => {
  const { entities, groups, layouts, relations, children, ...root } = input;
  return {
    namespace: DIAGRAM_NAMESPACE,
    type: DiagramType.Flow,
    ...root,
    entities: [...entities],
    ...(groups !== undefined ? { groups: groups.map(group => ({ ...group, children: [...group.children] })) } : {}),
    ...(layouts !== undefined
      ? { layouts: layouts.map(layout => ({ ...layout, children: [...layout.children] })) }
      : {}),
    ...(relations === undefined ? {} : { relations: [...relations] }),
    children: [...children],
  };
};
