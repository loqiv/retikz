import type { IRChild, IRScope } from '@retikz/core';
import { RetikzError } from '@retikz/foundation';

import { RetikzVanillaError, RetikzVanillaErrorCode } from '../../error';
import type {
  AnyInputEmbed,
  EmbedChildrenNormalizationResult,
  InputEmbedAuthoringSite,
  InputEmbedContext,
  InputEmbedContribution,
  InputPath,
} from '../element';
import { normalizeNode, normalizePath } from '../element';
import type { SceneNormalizeContext, SceneNormalizeState } from './context';
import { createSceneNormalizeState, embedSlotSourcePath, formatSourcePath, inputEmbedIdentityOf } from './context';
import type { InputChild } from './types';

/** 判断一个非 composite child 是否为需经 Vanilla 处理的作者侧路径 */
const isInputPath = (child: Exclude<InputChild, { namespace: string }>): child is InputPath =>
  child.type === 'path' &&
  ('authoring' in child ||
    'way' in child ||
    typeof child.arrow === 'string' ||
    (child.children === undefined && (child.kind === undefined || child.kind === 'stroke')) ||
    child.children?.some(
      step =>
        ('to' in step && typeof step.to === 'string') ||
        (step.kind === 'rectangle' && typeof step.from === 'string') ||
        (step.kind === 'arc' && typeof step.center === 'string') ||
        (step.kind === 'smooth' && step.points.some(point => typeof point === 'string')),
    ) === true);

/** 将嵌入 slot 的 Input child 在当前 Scene traversal 中归一化 */
const normalizeEmbeddedChildren = (
  children: ReadonlyArray<InputChild>,
  path: ReadonlyArray<string>,
  sourcePrefix: string,
): EmbedChildrenNormalizationResult => {
  const nestedState = createSceneNormalizeState();
  const normalizedChildren = normalizeChildList(children, nestedState, {
    path,
    runtimePath: [],
    sourcePrefix,
    sourceSegments: [],
  });
  const sites: Array<InputEmbedAuthoringSite> = [];

  for (const site of nestedState.authoringSites) {
    if (site.kind === 'scene') continue;

    sites.push({
      kind: site.kind,
      type: site.type,
      authoring: site.authoring,
    });
  }

  return {
    children: normalizedChildren,
    ...(nestedState.runtimeInputs.length === 0 ? {} : { runtimeInputs: nestedState.runtimeInputs }),
    providerDependencies: {
      roots: nestedState.contributions.flatMap(contribution => contribution.roots),
      providers: nestedState.contributions.flatMap(contribution => contribution.providers),
    },
    authoringSites: sites,
  };
};

/** 将一个 InputEmbed 下沉为 Core child 并收集 dependency contribution */
const normalizeEmbed = (
  input: AnyInputEmbed,
  index: number,
  state: SceneNormalizeState,
  context: SceneNormalizeContext,
): IRChild => {
  const sourcePath = formatSourcePath(context, index);
  const embedId = inputEmbedIdentityOf(input, sourcePath);
  const adapter = input.adapter;
  let contribution: InputEmbedContribution;
  try {
    const identityPath = [...context.path, embedId];
    let slotIndex = 0;
    const embedContext: InputEmbedContext = {
      id: embedId,
      kind: input.adapter.kind,
      identityPath,
      normalizeChildren: children =>
        normalizeEmbeddedChildren(children, identityPath, embedSlotSourcePath(sourcePath, slotIndex++)),
    };
    contribution = adapter.lower(input.props as never, embedContext);
  } catch (cause) {
    if (cause instanceof RetikzError) throw cause;
    throw new RetikzVanillaError(
      RetikzVanillaErrorCode.Normalize,
      `normalizeScene: adapter "${input.adapter.kind}" failed to lower embed "${embedId}" at ${sourcePath}`,
      { cause },
    );
  }

  for (const binding of contribution.runtimeInputs ?? [])
    state.runtimeInputs.push({ path: [...context.runtimePath, index, ...binding.path], input: binding.input });

  state.contributions.push(contribution.providerDependencies);

  if (input.authoring !== undefined)
    state.authoringSites.push({
      kind: 'embeddable',
      sourcePath,
      type: input.adapter.kind,
      authoring: input.authoring,
    });

  contribution.authoringSites?.forEach(site =>
    state.authoringSites.push({
      ...site,
      sourcePath,
    }),
  );

  if (input.paintOnly || input.pointerEvents)
    return {
      ...contribution.node,
      ...(input.paintOnly ? { paintOnly: input.paintOnly } : {}),
      ...(input.pointerEvents ? { pointerEvents: input.pointerEvents } : {}),
    };
  return contribution.node;
};

/** 记录内置子项显式提供的作者来源 */
const recordAuthoringSite = (
  state: SceneNormalizeState,
  context: SceneNormalizeContext,
  index: number,
  kind: 'path' | 'scope' | 'node' | 'coordinate',
  authoring: unknown,
): void => {
  if (authoring === undefined) return;
  state.authoringSites.push({ kind, type: kind, sourcePath: `${formatSourcePath(context, index)}.${kind}`, authoring });
};

/** 归一化单个作者子项并收集来源信息 */
const normalizeChild = (
  input: InputChild,
  index: number,
  state: SceneNormalizeState,
  context: SceneNormalizeContext,
): IRChild => {
  // 带命名空间的复合节点已经是 Core IR，不按内置图元的 type 分派
  if ('namespace' in input) return input;

  // 嵌入项按作者位置确定身份，调用绑定的 adapter 下沉
  if (input.type === 'embed') return normalizeEmbed(input, index, state, context);

  // 含作者简写或来源信息的路径需要归一化，纯 IR 路径可直接保留
  if (isInputPath(input)) {
    const path = normalizePath(input);
    if (input.authoring !== undefined) recordAuthoringSite(state, context, index, 'path', input.authoring);

    return path;
  }

  // 单次遍历作用域；仅当子项或作者字段发生转换时重建容器
  if (input.type === 'scope') {
    if ('authoring' in input && input.authoring !== undefined)
      recordAuthoringSite(state, context, index, 'scope', input.authoring);
    const childCount = input.children.length;
    let changed: Array<IRChild> | undefined;
    if (childCount > 0) {
      const scopeContext: SceneNormalizeContext = {
        path: input.id === undefined ? context.path : [...context.path, input.id],
        sourcePrefix: context.sourcePrefix,
        sourceSegments: [...context.sourceSegments, index, '.scope'],
        runtimePath: [...context.runtimePath, index, 'children'],
      };
      for (let childIndex = 0; childIndex < childCount; childIndex++) {
        const child = input.children[childIndex];
        const normalized = normalizeChild(child, childIndex, state, scopeContext);
        // 此前的子项均原样返回，已经是 IR
        if (!changed && normalized !== child) changed = input.children.slice(0, childIndex) as Array<IRChild>;
        changed?.push(normalized);
      }
    }
    // 未替换的 children 已逐项归一；只在作用域本身带作者字段时剔除它
    if ('authoring' in input) {
      const { authoring: _authoring, ...scope } = input;
      return changed ? { ...scope, children: changed } : (scope as IRScope);
    }
    return changed ? { ...input, children: changed } : (input as IRScope);
  }

  // 节点的作者来源单独记录，绘图字段交给节点归一化逻辑
  if (input.type === 'node') {
    if ('authoring' in input && input.authoring !== undefined)
      recordAuthoringSite(state, context, index, 'node', input.authoring);
    return normalizeNode(input);
  }

  // 坐标无需转换绘图字段，只分离不进入 IR 的作者来源
  if (input.type === 'coordinate' && 'authoring' in input) {
    const { authoring, ...coordinate } = input;
    if (authoring !== undefined) recordAuthoringSite(state, context, index, 'coordinate', authoring);

    return coordinate;
  }

  return input;
};

/** 归一化同一容器下的有序作者子项列表 */
export const normalizeChildList = (
  children: ReadonlyArray<InputChild>,
  state: SceneNormalizeState,
  context: SceneNormalizeContext,
): Array<IRChild> => {
  const count = children.length;
  const output = new Array<IRChild>(count);
  for (let index = 0; index < count; index++) {
    output[index] = normalizeChild(children[index], index, state, context);
  }
  return output;
};
