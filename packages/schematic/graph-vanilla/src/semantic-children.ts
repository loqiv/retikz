import type { CompositeCoreProviderKey, CompositeInputBinding } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
import type { GraphType } from '@retikz/graph';
import { entityProviderKey, graphProviderKey, groupProviderKey, relationProviderKey } from '@retikz/graph';
import type { InputChild, InputEmbedContext } from '@retikz/vanilla';

import { RetikzGraphVanillaError, RetikzGraphVanillaErrorCode } from './errors';
import type { InputGraphChild, InputGraphMember } from './normalize';
import { createGraphNormalizers } from './normalize';

const providerKeyByType: Readonly<Record<GraphType, CompositeCoreProviderKey>> = Object.freeze({
  graph: graphProviderKey,
  group: groupProviderKey,
  entity: entityProviderKey,
  relation: relationProviderKey,
});

const providerBitByType: Readonly<Record<GraphType, number>> = Object.freeze({
  graph: 1,
  group: 2,
  entity: 4,
  relation: 8,
});

/** 判断子节点是否为可直接按 Graph 语义归一化的内置输入 */
const isGraphSemanticInput = (child: InputGraphChild): child is InputGraphMember =>
  !('namespace' in child) && child.type in providerKeyByType;

/** 判断子节点是否应委托给外层 Vanilla 宿主进行归一化 */
const isGraphAuthoringChild = (child: InputGraphChild): child is InputChild => !isGraphSemanticInput(child);

const EMPTY_PROVIDER_ROOTS: ReadonlyArray<CompositeCoreProviderKey> = Object.freeze([]);
let sharedSemanticOnlyNormalizers: ReturnType<typeof createGraphNormalizers> | undefined;

const getOrCreateSemanticOnlyNormalizers = () =>
  (sharedSemanticOnlyNormalizers ??= createGraphNormalizers(() => {
    throw new RetikzGraphVanillaError({
      code: RetikzGraphVanillaErrorCode.NormalizeSceneRequired,
      message: 'Unexpected authored child during semantic-only Graph normalization.',
      details: { label: 'Graph.children' },
    });
  }));

const collectAuthoringPaths = (
  children: ReadonlyArray<InputGraphChild>,
  slotPath: (index: number) => PropertyPath,
): Array<PropertyPath> => {
  const paths: Array<PropertyPath> = [];
  const visit = (child: InputGraphChild, path: PropertyPath): void => {
    if (isGraphAuthoringChild(child)) {
      paths.push(path);
      return;
    }
    if ((child.type === 'graph' || child.type === 'group') && child.children !== undefined) {
      for (let index = 0; index < child.children.length; index++) {
        visit(child.children[index], [...path, 'children', index]);
      }
    }
  };
  for (let index = 0; index < children.length; index++) {
    visit(children[index], slotPath(index));
  }
  return paths;
};

/**
 * 递归扫描 Graph 容器子节点，将非 Graph 语义的普通子元素交由外层 `normalizeScene` 归一化并重映射运行时绑定路径
 * @param children 待处理的混合子节点列表
 * @param context 外层 `normalizeScene` 传入的嵌入归一化上下文
 * @param label 用于错误提示的宿主槽位名称
 * @param slotPath 将顶层子项索引映射为相对路径的回调，默认返回 `['children', index]`
 * @returns 组装好的 Graph 归一化器集合、嵌套提供者根键、外层归一化结果及重映射后的运行时输入绑定
 * @throws {RetikzGraphVanillaError} 存在普通子元素但缺少 `context.normalizeChildren` 时抛出 `GRAPH_VANILLA_NORMALIZE_SCENE_REQUIRED`
 */
export const normalizeGraphAuthoringChildren = (
  children: ReadonlyArray<InputGraphChild>,
  context: InputEmbedContext,
  label: string,
  slotPath: (index: number) => PropertyPath = index => ['children', index],
) => {
  if (children.length === 0) {
    return {
      normalizers: getOrCreateSemanticOnlyNormalizers(),
      providerRoots: EMPTY_PROVIDER_ROOTS,
      nested: undefined,
      runtimeInputs: undefined,
    };
  }

  const authoredChildren: Array<InputChild> = [];
  const providerRoots: Array<CompositeCoreProviderKey> = [];
  let seenProviderMask = 0;

  const collect = (child: InputGraphChild): void => {
    if (isGraphAuthoringChild(child)) {
      authoredChildren.push(child);
      return;
    }

    const bit = providerBitByType[child.type];
    if ((seenProviderMask & bit) === 0) {
      seenProviderMask |= bit;
      providerRoots.push(providerKeyByType[child.type]);
    }

    if ((child.type === 'graph' || child.type === 'group') && child.children !== undefined) {
      for (const nestedChild of child.children) collect(nestedChild);
    }
  };

  for (const child of children) collect(child);

  if (authoredChildren.length === 0) {
    return {
      normalizers: getOrCreateSemanticOnlyNormalizers(),
      providerRoots,
      nested: undefined,
      runtimeInputs: undefined,
    };
  }

  if (context.normalizeChildren === undefined) {
    throw new RetikzGraphVanillaError({
      code: RetikzGraphVanillaErrorCode.NormalizeSceneRequired,
      message: `${label} authoring requires a normalizeScene embed context.`,
      details: { label },
    });
  }

  const nested = context.normalizeChildren(authoredChildren);
  let cursor = 0;
  const normalizers = createGraphNormalizers(() => nested.children[cursor++]);
  const rawBindings = nested.runtimeInputs;
  let runtimeInputs: Array<CompositeInputBinding> | undefined;
  if (rawBindings !== undefined && rawBindings.length > 0) {
    const paths = collectAuthoringPaths(children, slotPath);
    runtimeInputs = rawBindings.map(binding => {
      const index = binding.path[0];
      if (typeof index !== 'number')
        throw new RetikzGraphVanillaError({
          code: RetikzGraphVanillaErrorCode.NormalizeSceneRequired,
          message: 'Expected a binding below an authored child.',
          details: { label },
        });
      return { input: binding.input, path: [...paths[index], ...binding.path.slice(1)] };
    });
  }
  return { normalizers, providerRoots, nested, runtimeInputs };
};
