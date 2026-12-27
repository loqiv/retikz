import type { Scene } from '@retikz/core';

import { calculateDisplaySize } from '../../_shared';
import { SvgOutputMode } from './_shared';
import type { SvgNode } from './_shared';
import { buildSvgDocument } from './document';
import type { SvgDocumentOptions } from './document';

const SVG_XMLNS = 'http://www.w3.org/2000/svg';

/** `renderToSvgString` 的配置项，包含文档构建配置与根 `<svg>` 显示尺寸 */
export type RenderToStringOptions = SvgDocumentOptions & {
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

/** 转义 SVG 属性值中的 XML 特殊字符（先转 `&` 以避免二次转义） */
const escapeAttr = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** 将节点属性与内联样式序列化为带前导空格的 SVG 标签属性片段 */
const serializeAttrs = (node: SvgNode): string => {
  const parts: Array<string> = [];

  for (const [k, v] of Object.entries(node.attrs)) {
    if (v === undefined) continue;
    parts.push(`${k}="${escapeAttr(String(v))}"`);
  }

  if (node.style) {
    const s = Object.entries(node.style)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${k}:${String(v)}`)
      .join(';');
    if (s) parts.push(`style="${escapeAttr(s)}"`);
  }

  return parts.length ? ` ${parts.join(' ')}` : '';
};

/** 将单个 `SvgNode` 或文本序列化为 SVG 字符串 */
const serializeNode = (node: SvgNode | string): string => {
  if (typeof node === 'string') return node.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const attrs = serializeAttrs(node);
  const children = node.children ?? [];
  if (children.length === 0) return `<${node.tag}${attrs} />`;

  const inner = children.map(serializeNode).join('');

  return `<${node.tag}${attrs}>${inner}</${node.tag}>`;
};

/**
 * 将场景序列化为完整的 SVG 字符串，适用于服务端渲染与独立静态文件导出
 * @description 相同场景配合相同 `idPrefix` 会生成确定性一致的 SVG 标记；默认 `hydratable` 模式可用于客户端水合，`static` 模式自动写入 `xmlns` 并启用离线体积优化
 * @param scene 待序列化的场景对象
 * @param options ID 前缀、输出模式、显示尺寸、字体与动画等配置
 * @returns 完整的 `<svg>...</svg>` 字符串
 */
export const renderToSvgString = (scene: Scene, options: RenderToStringOptions): string => {
  const size = calculateDisplaySize(scene.layout, options.width, options.height);
  const document = buildSvgDocument(scene, options);
  const root: SvgNode = {
    ...document,
    attrs: {
      ...(options.mode === SvgOutputMode.Static ? { xmlns: SVG_XMLNS } : {}),
      ...document.attrs,
      width: size.width,
      height: size.height,
    },
  };
  return serializeNode(root);
};
