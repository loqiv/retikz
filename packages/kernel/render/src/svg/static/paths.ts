import type { SvgNode } from '../_shared';

/** 允许参与静态 `<defs>`/`<use>` 几何共享的 `<path>` 属性白名单 */
const SHAREABLE_PATH_ATTRS: ReadonlySet<string> = new Set([
  'd',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'opacity',
]);

/** 允许参与几何共享的 `<path>` 内联样式键白名单（仅承载含 `var(...)` 的颜色声明） */
const SHAREABLE_PATH_STYLE_KEYS: ReadonlySet<string> = new Set(['fill', 'stroke']);

/** `<path id="" d="" />` 与 `<defs></defs>` 等固定标签开销常量，用于无字符串拼接的净字节收益判定 */
const PATH_DEF_OVERHEAD = '<path id="" d="" />'.length;
const DEFS_WRAPPER_OVERHEAD = '<defs></defs>'.length;
const INSTANCE_TAG_DIFF = '<use href="#" />'.length - '<path d="" />'.length;

const isShareablePath = (node: SvgNode): boolean => {
  const { d } = node.attrs;
  if (
    node.tag !== 'path' ||
    typeof d !== 'string' ||
    d.length === 0 ||
    node.children?.length ||
    node.attrs.fill === 'context-stroke' ||
    node.attrs.stroke === 'context-stroke'
  ) {
    return false;
  }

  for (const key in node.attrs) {
    if (node.attrs[key as keyof typeof node.attrs] !== undefined && !SHAREABLE_PATH_ATTRS.has(key)) return false;
  }

  if (node.style !== undefined) {
    for (const key in node.style) {
      if (node.style[key as keyof typeof node.style] !== undefined && !SHAREABLE_PATH_STYLE_KEYS.has(key)) {
        return false;
      }
    }
  }

  return true;
};

const collectShareablePaths = (
  nodes: ReadonlyArray<SvgNode | string>,
  pathNodesByDataMap: Map<string, SvgNode | Array<SvgNode>>,
  skipTopLevelResourceNodes: boolean,
): boolean => {
  let hasDuplicates = false;
  for (const node of nodes) {
    if (typeof node === 'string') continue;
    if (skipTopLevelResourceNodes && (node.tag === 'defs' || node.tag === 'style')) continue;
    if (node.tag === 'g') {
      if (node.children !== undefined && collectShareablePaths(node.children, pathNodesByDataMap, false)) {
        hasDuplicates = true;
      }
      continue;
    }
    if (!isShareablePath(node)) continue;

    const d = node.attrs.d!;
    const existing = pathNodesByDataMap.get(d);
    if (existing === undefined) {
      pathNodesByDataMap.set(d, node);
    } else if (Array.isArray(existing)) {
      existing.push(node);
    } else {
      pathNodesByDataMap.set(d, [existing, node]);
      hasDuplicates = true;
    }
  }
  return hasDuplicates;
};

/** 在静态模式的描述树正文中共享重复的纯几何 `<path>`；绘制属性与资源引用留在 `<use>` 实例，仅在净字节严格缩小时提取 */
export const shareSvgPaths = (children: Array<SvgNode>, safeIdPrefix: string, existingDefs?: SvgNode): void => {
  /** 按路径几何 `d` 索引的候选 `<path>` 节点映射表（单实例直接存节点，出现第二实例再建数组） */
  const pathNodesByDataMap = new Map<string, SvgNode | Array<SvgNode>>();
  if (!collectShareablePaths(children, pathNodesByDataMap, true)) return;

  let defs = existingDefs;
  let index = 0;

  for (const [d, entry] of pathNodesByDataMap) {
    if (!Array.isArray(entry)) continue;
    const id = `retikz-path-${safeIdPrefix}-${index}`;
    const saved = entry.length * (d.length - id.length - INSTANCE_TAG_DIFF);
    const defCost = PATH_DEF_OVERHEAD + id.length + d.length + (defs ? 0 : DEFS_WRAPPER_OVERHEAD);
    if (saved <= defCost) continue;
    if (!defs) {
      defs = { tag: 'defs', attrs: {}, children: [] };
      const afterStyle = children[0]?.tag === 'style';
      children.splice(afterStyle ? 1 : 0, 0, defs);
    }
    (defs.children ??= []).push({ tag: 'path', attrs: { id, d } });
    for (const node of entry) {
      node.tag = 'use';
      delete node.attrs.d;
      node.attrs.href = `#${id}`;
    }
    index += 1;
  }
};
