import type { GroupPrimitive, PathPrimitive, ScenePrimitive, TextPrimitive } from '@retikz/core';

/** 深度优先展平 Scene 图元树（包含中间 group） */
export const flatPrimitives = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
  primitives.flatMap(primitive =>
    primitive.type === 'group' ? [primitive, ...flatPrimitives(primitive.children)] : [primitive],
  );

/** 深度优先收集 Scene 图元树中的所有叶子图元（不含 group） */
export const leafPrimitives = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
  primitives.flatMap(primitive => (primitive.type === 'group' ? leafPrimitives(primitive.children) : [primitive]));

/** 收集 Scene 图元树中的所有 GroupPrimitive */
export const groupsOf = (primitives: ReadonlyArray<ScenePrimitive>): Array<GroupPrimitive> =>
  primitives.flatMap(primitive => (primitive.type === 'group' ? [primitive, ...groupsOf(primitive.children)] : []));

/** 收集 Scene 图元树中的所有 PathPrimitive */
export const pathsOf = (primitives: ReadonlyArray<ScenePrimitive>): Array<PathPrimitive> =>
  primitives.flatMap(primitive =>
    primitive.type === 'path' ? [primitive] : primitive.type === 'group' ? pathsOf(primitive.children) : [],
  );

/** 收集 Scene 图元树中的所有 TextPrimitive */
export const textsOf = (primitives: ReadonlyArray<ScenePrimitive>): Array<TextPrimitive> =>
  primitives.flatMap(primitive =>
    primitive.type === 'text' ? [primitive] : primitive.type === 'group' ? textsOf(primitive.children) : [],
  );
