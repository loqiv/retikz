import type { CanonicalTheme, IRNode, IRPathStyle, IRTheme } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';

import type { IRLinkGroupShell } from '../../_link';
import type { FlowLayoutEndpoint, FlowThemeDefinition } from '../contract';
import type {
  IRFlowDefaults,
  IRFlowDiagram,
  IRFlowEdge,
  IRFlowEdgeMarker,
  IRFlowGroup,
  IRFlowLayout,
  IRFlowLayoutIntent,
  IRFlowNode,
  IRFlowNodeLayout,
  IRFlowNodeStyle,
  IRFlowRouting,
} from '../schemas';
import type { FlowEdgeDirection } from '../shared';

/** 可按嵌套作用域派生子主题的只读主题上下文 */
export type FlowThemeScope = Readonly<{
  /** 当前作用域生效的完整 Core Theme */
  theme: CanonicalTheme;
  /** 基于当前作用域叠加局部 `IRTheme`，返回派生后的子主题上下文 */
  withTheme: (theme: IRTheme) => FlowThemeScope;
}>;

/** 解析 Flow 流程图所需的主题与扩展注册上下文 */
export type FlowResolveContext = Readonly<{
  /** 当前生效的完整 Core Theme */
  theme: CanonicalTheme;
  /** 按名称索引的 Flow 主题定义注册表 */
  flowThemeDefinitions: ReadonlyMap<string, FlowThemeDefinition>;
  /** 可选的子主题派生函数（与 Core `CompositeLayoutContext.withTheme` 同构）；省略时仅按 Core 内置空主题表解析局部 `group.theme` */
  withTheme?: (theme: IRTheme) => FlowThemeScope;
}>;

/** 解析完成后的规范 Flow 节点 */
export type CanonicalFlowNode = Readonly<{
  /** 节点判别标识 */
  type: 'node';
  /** 全局唯一的节点标识 */
  id: string;
  /** 原始节点 IR 输入 */
  source: IRFlowNode;
  /** 下沉后的 Core Node IR，供测量与最终物化使用 */
  node: IRNode;
  /** 在最近布局作用域内的可选层级约束 */
  rank?: number;
  /** 合并默认配置与实例覆盖后的有效视觉样式 */
  style: IRFlowNodeStyle;
  /** 合并默认配置与实例覆盖后的有效尺寸与文本排版参数 */
  layout: IRFlowNodeLayout;
  /** 该节点在原始输入中的属性路径 */
  path: PropertyPath;
}>;

/** 解析完成后的规范 Flow 可见分组 */
export type CanonicalFlowGroup = Readonly<{
  /** 可见分组判别标识 */
  type: 'group';
  /** 全局唯一的分组标识，可作为边端点引用 */
  id: string;
  /** 原始分组 IR 输入 */
  source: IRFlowGroup;
  /** 下沉后的内部 Group 外框 IR，供外框测量与最终物化使用 */
  shell: IRLinkGroupShell;
  /** 在父布局作用域内的可选层级约束 */
  rank?: number;
  /** 分组内部作用域的稀疏布局意图 */
  layout: IRFlowLayoutIntent;
  /** 分组作用域内边可继承的默认路由覆盖 */
  routing?: IRFlowRouting;
  /** 按直接包含顺序排列的已解析子元素树 */
  elements: ReadonlyArray<CanonicalFlowElement>;
  /** 该分组在原始输入中的属性路径 */
  path: PropertyPath;
}>;

/** 解析完成后的规范 Flow 不可见排列容器 */
export type CanonicalFlowLayout = Readonly<{
  /** 不可见排列容器判别标识 */
  type: 'layout';
  /** 全局唯一的容器标识 */
  id: string;
  /** 原始布局容器 IR 输入 */
  source: IRFlowLayout;
  /** 在父布局作用域内的可选层级约束 */
  rank?: number;
  /** 容器内部作用域的有效布局意图 */
  layout: IRFlowLayoutIntent;
  /** 按直接包含顺序排列的已解析子元素树 */
  elements: ReadonlyArray<CanonicalFlowElement>;
  /** 该容器在原始输入中的属性路径 */
  path: PropertyPath;
}>;

/** 解析完成后的 Flow 元素联合（节点、可见分组或不可见排列容器） */
export type CanonicalFlowElement = CanonicalFlowNode | CanonicalFlowGroup | CanonicalFlowLayout;

/** 解析完成后的规范 Flow 边 */
export type CanonicalFlowEdge = Readonly<{
  /** 端点已归一化为 `FlowLayoutEndpoint` 的边输入 */
  source: Omit<IRFlowEdge, 'source' | 'target'> & {
    /** 已补全默认落点策略的边起点约束 */
    source: FlowLayoutEndpoint;
    /** 已补全默认落点策略的边终点约束 */
    target: FlowLayoutEndpoint;
  };
  /** 合并默认值后的有效方向语义 */
  direction: FlowEdgeDirection;
  /** 合并默认值后的有效 Core Path 样式 */
  style: IRPathStyle;
  /** 合并默认值与方向预设后的起点端标 */
  sourceMarker?: IRFlowEdgeMarker;
  /** 合并默认值与方向预设后的终点端标 */
  targetMarker?: IRFlowEdgeMarker;
  /** 合并默认值后的边标签前景色 */
  labelTextForeground?: IRFlowEdge['labelTextForeground'];
  /** 合并默认值后的边标签字体 */
  labelFont?: IRFlowEdge['labelFont'];
  /** 合并默认值后的边标签不透明度 */
  labelOpacity?: IRFlowEdge['labelOpacity'];
  /** 边局部的显式路由覆盖 */
  routing?: IRFlowRouting;
  /** 该边在原始输入中的属性路径 */
  path: PropertyPath;
}>;

/** 解析完成后的规范 Flow 流程图模型 */
export type CanonicalFlowDiagram = Readonly<{
  /** 原始 Flow 流程图 IR 输入 */
  source: IRFlowDiagram;
  /** 合并主题与内联 `defaultFlow` 后的有效默认配置 */
  defaults: IRFlowDefaults;
  /** 根作用域的有效布局意图 */
  layout: IRFlowLayoutIntent;
  /** 根作用域的边默认路由覆盖 */
  routing?: IRFlowRouting;
  /** 按根级包含顺序排列的已解析元素树 */
  elements: ReadonlyArray<CanonicalFlowElement>;
  /** 保持原始声明顺序的已解析根级边列表 */
  edges: ReadonlyArray<CanonicalFlowEdge>;
}>;
