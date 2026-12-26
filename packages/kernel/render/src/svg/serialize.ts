import type { Scene } from '@retikz/core';

import { calculateDisplaySize } from '../_shared';
import { buildSvgDocument } from './builders';
import type { SvgDocumentOptions } from './builders';
import { shareSvgPaths } from './share-paths';
import type { SvgNode, SvgStyle } from './types';

/** 转义 SVG 属性值中的 XML 特殊字符（先转 `&` 以避免二次转义） */
const escapeAttr = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** 转义文本内容中的 XML 特殊字符 */
const escapeText = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 将内联样式对象序列化为 CSS 声明字符串 */
const serializeStyle = (style: SvgStyle): string =>
  Object.entries(style)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}:${String(v)}`)
    .join(';');

/** 将节点属性与内联样式序列化为带前导空格的 SVG 标签属性片段 */
const serializeAttrs = (node: SvgNode): string => {
  const parts: Array<string> = [];

  for (const [k, v] of Object.entries(node.attrs)) {
    if (v === undefined) continue;
    parts.push(`${k}="${escapeAttr(String(v))}"`);
  }

  if (node.style) {
    const s = serializeStyle(node.style);
    if (s) parts.push(`style="${escapeAttr(s)}"`);
  }

  return parts.length ? ` ${parts.join(' ')}` : '';
};

/** 将单个 `SvgNode` 或文本序列化为 SVG 字符串 */
const serializeNode = (node: SvgNode | string): string => {
  if (typeof node === 'string') return escapeText(node);

  const attrs = serializeAttrs(node);
  const children = node.children ?? [];
  if (children.length === 0) return `<${node.tag}${attrs} />`;

  const inner = children.map(serializeNode).join('');

  return `<${node.tag}${attrs}>${inner}</${node.tag}>`;
};

/** `renderToSvgString` 的配置项，包含文档构建配置与根 `<svg>` 显示尺寸 */
export type RenderToStringOptions = SvgDocumentOptions & {
  /**
   * 是否在独立导出的 SVG 中抽取并复用重复的匿名填充路径
   * @description 开启后会以 `<defs>` 与 `<use>` 精简体积，但会改变 DOM 结构，不适用于需要客户端水合的场景
   * @default false
   */
  reusePaths?: boolean;
  /**
   * 根 `<svg>` 的显示宽度
   * @description 省略时取 `Scene.layout.width`；仅指定宽或高时，另一轴按原图宽高比自动推导
   */
  width?: number;
  /**
   * 根 `<svg>` 的显示高度
   * @description 省略时取 `Scene.layout.height`；仅指定宽或高时，另一轴按原图宽高比自动推导
   */
  height?: number;
};

/** 为根 `<svg>` 节点写入显示宽高属性 */
const withRootSize = (root: SvgNode, width: number, height: number): SvgNode => ({
  ...root,
  attrs: {
    ...root.attrs,
    width,
    height,
  },
});

/**
 * 将场景序列化为完整的 SVG 字符串，适用于服务端渲染与静态文件导出
 * @description 相同场景配合相同 `idPrefix` 会生成确定性一致的 SVG 标记，可直接用于客户端水合
 * @param scene 待序列化的场景对象
 * @param options ID 前缀、显示尺寸、路径复用、字体与动画等配置
 * @returns 完整的 `<svg>...</svg>` 字符串
 */
export const renderToSvgString = (scene: Scene, options: RenderToStringOptions): string => {
  const size = calculateDisplaySize(scene.layout, options.width, options.height);
  const root = withRootSize(buildSvgDocument(scene, options), size.width, size.height);
  if (options.reusePaths) shareSvgPaths(root, options.idPrefix);
  return serializeNode(root);
};
