import type { CompositeInputBinding, CoreProviderContribution, IRChild, IRScope } from '@retikz/core';
import { RetikzError } from '@retikz/foundation';

import { RetikzVanillaError, RetikzVanillaErrorCode } from '../../error';
import type {
  AnyInputEmbed,
  EmbedChildrenNormalizationResult,
  InputEmbedAuthoringSite,
  InputEmbedContext,
  InputEmbedContribution,
  InputPath,
  InputStep,
} from '../element';
import { normalizeNode, normalizePath } from '../element';
import type { SceneNormalizeContext } from './context';
import { embedSlotSourcePath, formatSourcePath, inputEmbedIdentityOf } from './context';
import type { InputAuthoringSite, InputChild } from './types';

/** 只有作者侧 target 简写需要转换，纯 Core 步骤保持原样 */
const hasTargetShorthand = (step: InputStep): boolean =>
  ('to' in step && typeof step.to === 'string') ||
  (step.kind === 'rectangle' && typeof step.from === 'string') ||
  (step.kind === 'arc' && typeof step.center === 'string') ||
  (step.kind === 'smooth' && step.points.some(point => typeof point === 'string'));

/** 判断一个非 composite child 是否为需经 Vanilla 处理的作者侧路径 */
const isInputPath = (child: Exclude<InputChild, { namespace: string }>): child is InputPath =>
  child.type === 'path' &&
  ('authoring' in child ||
    'way' in child ||
    typeof child.arrow === 'string' ||
    (child.children === undefined && (child.kind === undefined || child.kind === 'stroke')) ||
    child.children?.some(hasTargetShorthand) === true);

/** 将嵌入 slot 的 Input child 在当前 Scene traversal 中归一化 */
const normalizeEmbeddedChildren = (
  children: ReadonlyArray<InputChild>,
  path: Array<string>,
  sourcePrefix: string,
): EmbedChildrenNormalizationResult => {
  const contributions: Array<CoreProviderContribution> = [];
  const runtimeInputs: Array<CompositeInputBinding> = [];
  const authoringSites: Array<InputAuthoringSite> = [];
  const nestedContext: SceneNormalizeContext = {
    path,
    contributions,
    runtimeInputs,
    runtimePath: [0],
    sourcePrefix,
    sourceSegments: [0],
    authoringSites,
  };
  const count = children.length;
  const normalizedChildren = new Array<IRChild>(count);
  for (let index = 0; index < count; index++) {
    nestedContext.runtimePath[0] = index;
    nestedContext.sourceSegments[0] = index;
    normalizedChildren[index] = normalizeChild(children[index], nestedContext);
  }
  const sites: Array<InputEmbedAuthoringSite> = [];

  for (const site of authoringSites) {
    if (site.kind === 'scene') continue;

    sites.push({
      kind: site.kind,
      type: site.type,
      authoring: site.authoring,
    });
  }

  return {
    children: normalizedChildren,
    ...(runtimeInputs.length === 0 ? {} : { runtimeInputs }),
    providerDependencies: {
      roots: contributions.flatMap(contribution => contribution.roots),
      providers: contributions.flatMap(contribution => contribution.providers),
    },
    authoringSites: sites,
  };
};

/** 将一个 InputEmbed 下沉为 Core child 并收集 dependency contribution */
const normalizeEmbed = (input: AnyInputEmbed, ctx: SceneNormalizeContext): IRChild => {
  const sourcePath = formatSourcePath(ctx);
  const embedId = inputEmbedIdentityOf(input, sourcePath);
  const adapter = input.adapter;
  let contribution: InputEmbedContribution;
  try {
    const identityPath = [...ctx.path, embedId];
    let slotIndex = 0;
    const context: InputEmbedContext = {
      id: embedId,
      kind: input.adapter.kind,
      identityPath,
      normalizeChildren: children =>
        normalizeEmbeddedChildren(children, identityPath, embedSlotSourcePath(sourcePath, slotIndex++)),
    };
    contribution = adapter.lower(input.props as never, context);
  } catch (cause) {
    if (cause instanceof RetikzError) throw cause;
    throw new RetikzVanillaError(
      RetikzVanillaErrorCode.Normalize,
      `normalizeScene: adapter "${input.adapter.kind}" failed to lower embed "${embedId}" at ${sourcePath}`,
      { cause },
    );
  }

  for (const binding of contribution.runtimeInputs ?? [])
    ctx.runtimeInputs.push({ path: [...ctx.runtimePath, ...binding.path], input: binding.input });

  ctx.contributions.push(contribution.providerDependencies);

  if (input.authoring !== undefined)
    ctx.authoringSites.push({
      kind: 'embeddable',
      sourcePath,
      type: input.adapter.kind,
      authoring: input.authoring,
    });

  contribution.authoringSites?.forEach(site =>
    ctx.authoringSites.push({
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
  ctx: SceneNormalizeContext,
  kind: 'path' | 'scope' | 'node' | 'coordinate',
  authoring: unknown,
): void => {
  if (authoring === undefined) return;
  ctx.authoringSites.push({ kind, type: kind, sourcePath: `${formatSourcePath(ctx)}.${kind}`, authoring });
};

/** 归一化单个作者子项并收集来源信息 */
export const normalizeChild = (input: InputChild, ctx: SceneNormalizeContext): IRChild => {
  // 带命名空间的复合节点已经是 Core IR，不按内置图元的 type 分派
  if ('namespace' in input) return input;

  // 嵌入项按作者位置确定身份，调用绑定的 adapter 下沉
  if (input.type === 'embed') return normalizeEmbed(input, ctx);

  // 含作者简写或来源信息的路径需要归一化，纯 IR 路径可直接保留
  if (isInputPath(input)) {
    const path = normalizePath(input);
    if (input.authoring !== undefined) recordAuthoringSite(ctx, 'path', input.authoring);

    return path;
  }

  // 单次遍历作用域；仅当子项或作者字段发生转换时重建容器
  if (input.type === 'scope') {
    const hasId = input.id !== undefined;
    if ('authoring' in input && input.authoring !== undefined) recordAuthoringSite(ctx, 'scope', input.authoring);
    const childCount = input.children.length;
    let changed: Array<IRChild> | undefined;
    if (childCount > 0) {
      if (hasId) ctx.path.push(input.id!);
      ctx.sourceSegments.push('.scope', 0);
      ctx.runtimePath.push('children', 0);
      const sourceIndexSlot = ctx.sourceSegments.length - 1;
      const runtimeIndexSlot = ctx.runtimePath.length - 1;
      try {
        for (let index = 0; index < childCount; index++) {
          const child = input.children[index];
          ctx.sourceSegments[sourceIndexSlot] = index;
          ctx.runtimePath[runtimeIndexSlot] = index;
          const normalized = normalizeChild(child, ctx);
          // 此前的子项均原样返回，已经是 IR
          if (!changed && normalized !== child) changed = input.children.slice(0, index) as Array<IRChild>;
          changed?.push(normalized);
        }
      } finally {
        ctx.runtimePath.length -= 2;
        ctx.sourceSegments.length -= 2;
        if (hasId) ctx.path.pop();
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
    if ('authoring' in input && input.authoring !== undefined) recordAuthoringSite(ctx, 'node', input.authoring);
    return normalizeNode(input);
  }

  // 坐标无需转换绘图字段，只分离不进入 IR 的作者来源
  if (input.type === 'coordinate' && 'authoring' in input) {
    const { authoring, ...coordinate } = input;
    if (authoring !== undefined) recordAuthoringSite(ctx, 'coordinate', authoring);

    return coordinate;
  }

  return input;
};
