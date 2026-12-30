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

const ATTR_ESCAPE_RE = /[&<"]/;
const TEXT_ESCAPE_RE = /[&<>]/;

/** 转义 SVG 属性值中的 XML 特殊字符（先转 `&` 以避免二次转义） */
// ⚡先做单次特殊字符存在性检测，绝大多数纯数值/色值/坐标属性零分配原样返回
const escapeAttr = (value: string): string =>
  ATTR_ESCAPE_RE.test(value) ? value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;') : value;

/** 转义 SVG 文本节点中的 XML 特殊字符 */
const escapeText = (value: string): string =>
  TEXT_ESCAPE_RE.test(value) ? value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') : value;

/** ⚡将节点属性与内联样式直接追加到共享片段数组，消除 Object.entries 与多层临时数组分配 */
const writeAttrs = (node: SvgNode, out: Array<string>): void => {
  const { attrs, style } = node;
  for (const key in attrs) {
    const value = attrs[key as keyof typeof attrs];
    if (value === undefined) continue;
    if (typeof value === 'number') {
      out.push(` ${key}="${value}"`);
    } else {
      out.push(` ${key}="${escapeAttr(value)}"`);
    }
  }

  if (style !== undefined) {
    let styleText = '';
    for (const key in style) {
      const value = style[key as keyof typeof style];
      if (value === undefined) continue;
      if (styleText.length > 0) styleText += ';';
      styleText += `${key}:${String(value)}`;
    }
    if (styleText.length > 0) out.push(` style="${escapeAttr(styleText)}"`);
  }
};

/** ⚡递归向共享输出缓冲区追加 SVG 片段，避免每层 children.map().join() 分配临时数组 */
const writeNode = (node: SvgNode | string, out: Array<string>): void => {
  if (typeof node === 'string') {
    out.push(escapeText(node));
    return;
  }

  out.push(`<${node.tag}`);
  writeAttrs(node, out);
  const { children } = node;
  if (children === undefined || children.length === 0) {
    out.push(' />');
    return;
  }

  out.push('>');
  for (const child of children) {
    writeNode(child, out);
  }
  out.push(`</${node.tag}>`);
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
  const out: Array<string> = [];
  writeNode(root, out);
  return out.join('');
};
