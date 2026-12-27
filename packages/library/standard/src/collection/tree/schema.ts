import { CompositeBaseSchema, FoldStepSchema, NodeSchema, PathBaseSchema, ScopePropertiesSchema } from '@retikz/core';
import type { IRScopeProperties } from '@retikz/core';
import { NonNegativeNumberSchema } from '@retikz/foundation';
import { array, literal, never, strictObject, string, union, enum as zodEnum } from 'zod';
import type { ZodType, input as ZodInput } from 'zod';

import { STANDARD_NAMESPACE } from '../../_shared';
import { CollectionDirection, StandardCollectionType } from '../constants';

/** 树节点局部外观配置 */
const TreeNodeSchema = strictObject({
  shape: NodeSchema.shape.shape.describe('Node shape; defaults to circle after merging overrides.'),
  style: NodeSchema.shape.style,
  layout: NodeSchema.shape.layout,
});

/** 树节点默认外观配置 */
export const TreeNodeDefaultsSchema = TreeNodeSchema.extend({
  shape: NodeSchema.shape.shape.unwrap().default('circle'),
  style: NodeSchema.shape.style.unwrap().extend({
    stroke: NodeSchema.shape.style.unwrap().shape.stroke.default('currentColor'),
    strokeWidth: NodeSchema.shape.style.unwrap().shape.strokeWidth.default(1),
    fill: NodeSchema.shape.style.unwrap().shape.fill.default('none'),
  }),
  layout: NodeSchema.shape.layout.unwrap().extend({
    minimumSize: NodeSchema.shape.layout.unwrap().shape.minimumSize.unwrap().default(32),
    padding: NodeSchema.shape.layout.unwrap().shape.padding.unwrap().default(2),
    margin: NodeSchema.shape.layout.unwrap().shape.margin.unwrap().default(0),
  }),
});

/** 树连线路径外观配置 */
const TreePathSchema = PathBaseSchema.omit({ type: true, id: true, children: true, kind: true, kindOptions: true });

/** 树父子连线局部配置 */
const TreeConnectionSchema = union([
  strictObject({
    route: zodEnum(['straight', '-|', '|-']).optional(),
    fraction: never().optional(),
    path: TreePathSchema.optional(),
  }),
  strictObject({
    route: FoldStepSchema.options[1].shape.via,
    fraction: FoldStepSchema.options[1].shape.fraction,
    path: TreePathSchema.optional(),
  }),
]);

/** 树连线路径默认外观 */
const TreePathDefaultsSchema = TreePathSchema.extend({
  style: PathBaseSchema.shape.style.unwrap().extend({
    stroke: PathBaseSchema.shape.style.unwrap().shape.stroke.default('currentColor'),
    strokeWidth: PathBaseSchema.shape.style.unwrap().shape.strokeWidth.default(1),
    fill: PathBaseSchema.shape.style.unwrap().shape.fill.default('none'),
  }),
  marks: PathBaseSchema.shape.marks.unwrap().default([]),
});

/** 树父子连线默认配置 */
export const TreeConnectionDefaultsSchema = union([
  TreeConnectionSchema.options[0].extend({
    route: TreeConnectionSchema.options[0].shape.route.unwrap().default('straight'),
    path: TreePathDefaultsSchema,
  }),
  TreeConnectionSchema.options[1].extend({ path: TreePathDefaultsSchema }),
]);

/** 树整体布局配置 */
export const TreeLayoutSchema = strictObject({
  direction: zodEnum(CollectionDirection)
    .default(CollectionDirection.Down)
    .describe('Direction from root to descendants.'),
  levelGap: NonNegativeNumberSchema.default(32).describe('Clearance between adjacent levels.'),
  siblingGap: NonNegativeNumberSchema.default(24).describe('Clearance between sibling subtree envelopes.'),
});

/** 树节点基础字段配置 */
const TreeItemFieldsSchema = strictObject({
  id: NodeSchema.shape.id,
  content: string().optional().describe('Literal node text; omitted means an empty visible node.'),
  node: TreeNodeSchema.optional().describe('Sparse node shape, style, and layout overrides.'),
  connection: union([literal(false), TreeConnectionSchema])
    .optional()
    .describe('Parent-child connection overrides; false hides the connection.'),
});

/** 递归树节点配置 */
const TreeItemSchema: ZodType<IRTreeItem, IRTreeItem> = union([
  string(),
  TreeItemFieldsSchema.extend({
    get children() {
      return array(TreeItemSchema.nullable()).optional();
    },
  }),
]);

/** 树组件配置 */
export const TreeSchema = CompositeBaseSchema.extend({
  namespace: literal(STANDARD_NAMESPACE).describe('Standard composite namespace.'),
  type: literal(StandardCollectionType.Tree).describe(
    'Tree-wide settings are defaultNode and defaultConnection. Local overrides are node and connection on the affected item. Scope defaults are unrelated.',
  ),
  ...ScopePropertiesSchema.shape,
  defaultNode: TreeNodeSchema.optional().describe(
    'Use defaultNode for tree node shape, style and layout, not defaults.node. Each item overrides only its own node.',
  ),
  defaultConnection: union([literal(false), TreeConnectionSchema])
    .optional()
    .describe(
      'Tree-wide edge settings, overridden by each child connection. Route symbols give successive segments: - horizontal, | vertical. False hides edges.',
    ),
  layout: TreeLayoutSchema.optional().describe(
    'Growth direction and level spacing. Preserve a stated direction even when it matches the default.',
  ),
  label: NodeSchema.shape.label,
  root: union([
    string(),
    TreeItemFieldsSchema.extend({
      connection: never().optional().describe('Root node has no incoming connection.'),
      children: array(TreeItemSchema.nullable()).optional(),
    }),
  ])
    .nullable()
    .describe('Text leaf, configured recursive node, or null for an empty tree.'),
}).superRefine((source, context) => {
  const firstSeenPathById = new Map<string, string>();
  const visit = (item: IRTreeItem | null, path: Array<string | number>) => {
    if (item === null || typeof item === 'string') return;
    if (item.id !== undefined) {
      const firstPath = firstSeenPathById.get(item.id);
      if (firstPath !== undefined) {
        context.addIssue({
          code: 'custom',
          path: [...path, 'id'],
          message: `Duplicate tree node id '${item.id}' (first declared at ${firstPath}).`,
        });
      } else {
        firstSeenPathById.set(item.id, [...path, 'id'].join('.'));
      }
    }
    item.children?.forEach((child, index) => visit(child, [...path, 'children', index]));
  };
  visit(source.root, ['root']);
});

/** 树节点声明输入，可为纯文本叶节点字符串，或包含局部样式、入边与有序子节点的递归对象 */
export type IRTreeItem =
  | string
  | (ZodInput<typeof TreeItemFieldsSchema> & {
      /** 有序子节点列表；传入 `null` 时保留对应位置的空子槽以维持兄弟对齐 */
      children?: Array<IRTreeItem | null>;
    });

/** 树节点的局部形状、样式与文字布局覆盖配置 */
export type IRTreeNode = ZodInput<typeof TreeNodeSchema>;

/** 树父子连线的路由方式、折点比例与路径外观覆盖配置 */
export type IRTreeConnection = ZodInput<typeof TreeConnectionSchema>;

/** 树的生长方向、相邻层级间距与兄弟子树间距配置 */
export type IRTreeLayout = ZodInput<typeof TreeLayoutSchema>;

/** 树（Tree）组件的声明式输入类型，以 `root` 描述整棵有序树并继承容器作用域属性 */
export type IRTree = Omit<ZodInput<typeof TreeSchema>, keyof IRScopeProperties> & IRScopeProperties;
