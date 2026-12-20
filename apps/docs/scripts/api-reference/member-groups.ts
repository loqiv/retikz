/** 所有 API 属性表共用的短分组名 */
export const apiReferenceGroupLabels = {
  Main: { zh: '主要', en: 'Main' },
  Input: { zh: '输入', en: 'Input' },
  Output: { zh: '输出', en: 'Output' },
  Data: { zh: '数据', en: 'Data' },
  Geometry: { zh: '几何', en: 'Geometry' },
  Layout: { zh: '布局', en: 'Layout' },
  Style: { zh: '样式', en: 'Style' },
  Rendering: { zh: '渲染', en: 'Rendering' },
  Callbacks: { zh: '回调', en: 'Callbacks' },
  Animation: { zh: '动画', en: 'Animation' },
  Runtime: { zh: '运行时', en: 'Runtime' },
  Extensions: { zh: '扩展', en: 'Extensions' },
} as const;

/** 属性分组的固定英文键 */
export type ApiReferenceGroupName = keyof typeof apiReferenceGroupLabels;

/** LLM 审阅后的字段归属；字段类型、说明和组内顺序仍来自源码 */
export type ApiReferenceGroupPlan = {
  order: ReadonlyArray<ApiReferenceGroupName>;
  members: Readonly<Record<string, ApiReferenceGroupName>>;
};

/** React、Vanilla 与 Core 节点输入共享的字段用途 */
const nodeMemberGroups = {
  paintOnly: 'Main',
  pointerEvents: 'Main',
  key: 'Main',
  aliasIds: 'Main',
  animations: 'Animation',
  boundary: 'Geometry',
  cornerRadius: 'Geometry',
  id: 'Main',
  label: 'Main',
  layout: 'Geometry',
  meta: 'Runtime',
  position: 'Geometry',
  rotate: 'Geometry',
  scale: 'Geometry',
  shape: 'Geometry',
  style: 'Style',
  text: 'Main',
  zIndex: 'Style',
} as const satisfies Readonly<Record<string, ApiReferenceGroupName>>;

/** Vanilla 与 Core 作用域共享的字段用途 */
const scopeMemberGroups = {
  paintOnly: 'Main',
  pointerEvents: 'Main',
  key: 'Main',
  animations: 'Animation',
  boundingShape: 'Geometry',
  children: 'Main',
  clip: 'Geometry',
  defaults: 'Style',
  id: 'Main',
  localNamespace: 'Main',
  meta: 'Runtime',
  position: 'Geometry',
  theme: 'Style',
  transforms: 'Geometry',
  type: 'Main',
  zIndex: 'Style',
} as const satisfies Readonly<Record<string, ApiReferenceGroupName>>;

/** 以公开包名和符号名定位分组，不在各 API 页面脚本中设置条件 */
export const apiReferenceMemberGroups: Readonly<Partial<Record<string, ApiReferenceGroupPlan>>> = {
  '@retikz/react#ScopeProps': {
    order: ['Main', 'Geometry', 'Style', 'Callbacks', 'Animation', 'Runtime'],
    members: {
      children: 'Main',
      id: 'Main',
      itemKey: 'Main',
      localNamespace: 'Main',
      paintOnly: 'Main',
      pointerEvents: 'Main',
      boundingShape: 'Geometry',
      clip: 'Geometry',
      position: 'Geometry',
      transforms: 'Geometry',
      defaults: 'Style',
      theme: 'Style',
      zIndex: 'Style',
      onClick: 'Callbacks',
      onDoubleClick: 'Callbacks',
      onPointerDown: 'Callbacks',
      onPointerEnter: 'Callbacks',
      onPointerLeave: 'Callbacks',
      onPointerMove: 'Callbacks',
      onPointerUp: 'Callbacks',
      onRightClick: 'Callbacks',
      onWheel: 'Callbacks',
      animations: 'Animation',
      authoring: 'Runtime',
      meta: 'Runtime',
    },
  },
  '@retikz/vanilla#InputScope': {
    order: ['Main', 'Geometry', 'Style', 'Animation', 'Runtime'],
    members: { ...scopeMemberGroups, authoring: 'Runtime' },
  },
  '@retikz/core#IRScope': {
    order: ['Main', 'Geometry', 'Style', 'Animation', 'Runtime'],
    members: scopeMemberGroups,
  },
  '@retikz/vanilla#InputNode': {
    order: ['Main', 'Geometry', 'Style', 'Animation', 'Runtime'],
    members: { ...nodeMemberGroups, authoring: 'Runtime', type: 'Main' },
  },
  '@retikz/core#IRNode': {
    order: ['Main', 'Geometry', 'Style', 'Animation', 'Runtime'],
    members: { ...nodeMemberGroups, type: 'Main' },
  },
};
