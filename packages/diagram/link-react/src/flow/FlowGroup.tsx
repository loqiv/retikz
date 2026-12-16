import type { InputFlowGroup } from '@retikz/link-vanilla/flow';
import type { WithReactItemKey } from '@retikz/react';
import type { FC, ReactNode } from 'react';

import { LinkDisplayName } from '../display-name';
import type { FlowMarkerComponent } from './authoring';

type FlowGroupMarkerProps<TGroup extends InputFlowGroup = InputFlowGroup> = TGroup extends InputFlowGroup
  ? WithReactItemKey<Omit<TGroup, 'children'>>
  : never;

/** `<FlowGroup>` 声明组件属性 */
export type FlowGroupProps = FlowGroupMarkerProps &
  Readonly<{
    /** 分组内包含的 `<FlowNode>`、`<FlowNodes>`、`<FlowGroup>` 或 `<FlowLayout>` 子节点 */
    children?: ReactNode;
  }>;

const FlowGroupComponent: FC<FlowGroupProps> = () => null;

/** 在 `<FlowDiagram>` 内声明带可见外框与自动布局能力的 Flow 分组容器 */
export const FlowGroup = FlowGroupComponent as FlowMarkerComponent<FlowGroupProps>;

FlowGroup.displayName = LinkDisplayName.FlowGroup;
FlowGroup.flowMarkerKind = 'group';
