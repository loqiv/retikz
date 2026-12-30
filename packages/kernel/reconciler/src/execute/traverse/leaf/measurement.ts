import type { CanonicalScopeInheritance, IRNode, LayoutProposal, NodeResolveContext } from '@retikz/core';
import { createContractViolationError, layoutNodeBody, measureNodeBody, resolveNode } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
import { boundsOf, boundsToRect } from '@retikz/math';

import type { CompileRuntime } from '../../runtime';
import { buildCompileChildPath } from '../../shared';
import { createTreePositionContext } from '../_shared';

/** 创建全量与增量共用的 Node 确定化上下文 */
export const createNodeResolveContext = (
  runtime: CompileRuntime,
  irPath: PropertyPath,
  inheritance: CanonicalScopeInheritance,
  warn: NodeResolveContext['warn'] = (code, message, path = irPath) =>
    runtime.state.workspace.diagnosticCollector.collect({ code, message, path }),
): NodeResolveContext => {
  const { shapeRegistry, boundaryRegistry, patternRegistry } = runtime.env.registries;
  return {
    shapeRegistry,
    boundaryRegistry,
    patternRegistry,
    round: runtime.env.layout.round,
    isInlineMathEnabled: runtime.env.host.lowerTex !== undefined,
    scopeDefaults: inheritance.defaults,
    theme: inheritance.theme,
    irPath,
    warn,
  };
};

/** 普通正文只消费有效宽度上限或内在宽度模式 */
const widthConstraint = ({ x }: LayoutProposal) =>
  x.kind === 'intrinsic' ? x.mode : x.kind === 'range' ? (x.max ?? 'natural') : x.value;

/** 与通用贡献共享有界缓存；身份编号仅在本次编译有效 */
const nodePrefix = (runtime: CompileRuntime, child: IRNode, inheritance: CanonicalScopeInheritance) => {
  const state = runtime.state.composite;
  return (
    'node:' +
    state.getOrCreateIdentity(child) +
    ':' +
    state.getOrCreateIdentity(inheritance.defaults.node) +
    ':' +
    state.getOrCreateIdentity(inheritance.theme) +
    ':'
  );
};

/** 只读取本轮已经求得的无副作用主体；不传递发布权、来源或引用读取 */
export const findNodeMeasurement = (
  runtime: CompileRuntime,
  child: IRNode,
  inheritance: CanonicalScopeInheritance,
  proposal?: LayoutProposal,
) => {
  if (
    !runtime.state.composite.hasMeasurementIdentity(child) ||
    (child.position !== undefined && !Array.isArray(child.position))
  )
    return;
  const state = runtime.state.composite;
  const prefix = nodePrefix(runtime, child, inheritance);
  const width = proposal === undefined ? 'natural' : widthConstraint(proposal);
  const entry = state.touchMeasurement(prefix + width);
  if (entry?.layout && entry.result.axis === 'both') return { layout: entry.layout, size: entry.result };
  if (typeof width !== 'number') return;
  // 居中主体的自然宽度未舍入，可容纳时求解器不会进入重排分支
  const natural = state.touchMeasurement(prefix + 'natural');
  if (
    natural?.layout &&
    natural.layout.placement === undefined &&
    natural.result.axis === 'both' &&
    natural.result.width <= width
  )
    return { layout: natural.layout, size: natural.result };
};

/** 对无需访问名称空间的直接子节点，按本地坐标计算主体贡献 */
const calculateLocalNodeLayout = (
  runtime: CompileRuntime,
  child: IRNode,
  inheritance: CanonicalScopeInheritance,
  proposal: LayoutProposal,
  full: boolean,
  sourcePath?: PropertyPath,
) => {
  const cached = findNodeMeasurement(runtime, child, inheritance, proposal);
  if (cached && !full) return { size: cached.size };
  const irPath = sourcePath ?? buildCompileChildPath([], 0);
  const diagnostics = { warned: false };
  const warn = () => {
    diagnostics.warned = true;
  };
  const { layout, host } = runtime.env;
  const canon = resolveNode(child, createNodeResolveContext(runtime, irPath, inheritance, warn));
  const context = {
    irPath,
    measureText: host.measureText,
    texLowering: { lowerTex: host.lowerTex, warn },
    allocationWidthProposal: proposal.x,
  };

  const body = cached?.layout.frame
    ? { ...cached.layout, frame: cached.layout.frame }
    : measureNodeBody(canon, context);
  const { position, padding, margin, rotate } = canon.layout;
  // 非零中心平移后的浮点减法与裸尺寸可能不同，必须与正式占位使用相同角点
  const centered =
    Array.isArray(position) &&
    position[0] === 0 &&
    position[1] === 0 &&
    rotate === 0 &&
    body.frame.offset === undefined &&
    padding.left === padding.right &&
    padding.top === padding.bottom &&
    margin.left === margin.right &&
    margin.top === margin.bottom;
  const local =
    centered && !full
      ? undefined
      : layoutNodeBody(
          canon,
          { ...context, positionContext: createTreePositionContext(runtime, []), round: layout.round },
          body,
        );
  const measured = local?.layout ?? body;
  const bounds = local === undefined ? undefined : boundsToRect(boundsOf(local.layout.allocationPoints)!);
  const size = bounds ?? {
    width: measured.frame.size.width + margin.left + margin.right,
    height: measured.frame.size.height + margin.top + margin.bottom,
  };
  if (
    !Number.isFinite(size.width) ||
    !Number.isFinite(size.height) ||
    size.width < 0 ||
    size.height < 0 ||
    (bounds !== undefined && (!Number.isFinite(bounds.x + bounds.width) || !Number.isFinite(bounds.y + bounds.height)))
  ) {
    throw createContractViolationError('Node produced invalid allocationBounds.');
  }
  if (!diagnostics.warned) {
    const key = nodePrefix(runtime, child, inheritance);
    const width = widthConstraint(proposal);
    const entry = { result: { axis: 'both' as const, width: size.width, height: size.height }, layout: measured };
    const state = runtime.state.composite;
    state.setMeasurement(key + width, entry);
    // minimum 已保留每条完整原文且无截断时，放宽预算不会改变正文；反向不成立
    if (
      width === 'minimum' &&
      !canon.text?.textOverflow &&
      measured.frame.contentWidthBudget === undefined &&
      (!canon.text ||
        (measured.content?.lines?.length === canon.text.lines.length &&
          measured.content.lines.every(
            (line, i) => line.sourceLineIndex === i && line.text === canon.text!.lines[i].plainText,
          )))
    ) {
      state.setMeasurement(key + 'natural', entry);
    }
  }
  return { size, bounds, local };
};

/** 测量无需访问名称空间的直接子节点主体尺寸 */
export const measureLocalNode = (
  runtime: CompileRuntime,
  child: IRNode,
  inheritance: CanonicalScopeInheritance,
  proposal: LayoutProposal,
  sourcePath?: PropertyPath,
) => calculateLocalNodeLayout(runtime, child, inheritance, proposal, false, sourcePath).size;

/** 仅补齐位置与对齐线，不产生标签、图元和资源 */
export const layoutLocalNode = (
  runtime: CompileRuntime,
  child: IRNode,
  inheritance: CanonicalScopeInheritance,
  proposal: LayoutProposal,
  sourcePath?: PropertyPath,
) => {
  const { bounds, local } = calculateLocalNodeLayout(runtime, child, inheritance, proposal, true, sourcePath);
  const alignmentGuides = local!.alignmentGuides?.map(guide => {
    if (!Number.isFinite(guide.position)) {
      throw createContractViolationError('Node produced a non-finite alignment guide position.');
    }
    return Object.freeze({ ...guide, position: guide.position + 0 });
  });
  return {
    allocationBounds: Object.freeze({
      x: bounds!.x + 0,
      y: bounds!.y + 0,
      width: bounds!.width + 0,
      height: bounds!.height + 0,
    }),
    alignmentGuides: alignmentGuides === undefined ? undefined : Object.freeze(alignmentGuides),
  };
};
