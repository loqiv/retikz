import { PathLineCap, PathLineJoin } from '@retikz/core';
import type { LoweredTexPaint, LoweredTexPath } from '@retikz/core';

import { RetikzTexError, RetikzTexErrorCode } from '../error';

const SUPPORTED_SVG_STYLE_PROPERTIES: ReadonlySet<string> = new Set([
  'color',
  'fill',
  'stroke',
  'fill-opacity',
  'stroke-opacity',
  'stroke-width',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'fill-rule',
  'opacity',
]);

const UNSUPPORTED_VISUAL_ATTRIBUTES = [
  'clip-path',
  'clip-rule',
  'display',
  'visibility',
  'mask',
  'filter',
  'mix-blend-mode',
  'isolation',
  'paint-order',
  'vector-effect',
  'shape-rendering',
  'marker-start',
  'marker-mid',
  'marker-end',
] as const;

const UNSUPPORTED_VISUAL_ATTRIBUTE_SET: ReadonlySet<string> = new Set(UNSUPPORTED_VISUAL_ATTRIBUTES);

const PAINT_ATTRIBUTE_NAMES = [
  'style',
  'color',
  'fill',
  'stroke',
  'fill-opacity',
  'stroke-opacity',
  'stroke-width',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'fill-rule',
  'opacity',
] as const;

const PAINT_ATTRIBUTE_SET: ReadonlySet<string> = new Set(PAINT_ATTRIBUTE_NAMES);

const PATH_LINE_CAP_SET: ReadonlySet<string> = new Set(Object.values(PathLineCap));

const PATH_LINE_JOIN_SET: ReadonlySet<string> = new Set(Object.values(PathLineJoin));

/** 标记由宿主继承的 SVG `currentColor` */
export const HOST_COLOR = Symbol('host-color');

/** MathJax SVG 中受支持的可绘制图元标签集合 */
export const DRAWABLE_SVG_ELEMENTS: ReadonlySet<string> = new Set(['path', 'use', 'rect', 'line', 'polygon']);

/** 轻量 SVG XML 节点表示 */
export type SvgNode = {
  name: string;
  attributes: Map<string, string>;
  children: Array<SvgNode>;
};

type SvgColorValue = string | typeof HOST_COLOR;

type ParsedStyle = Partial<Record<string, string>>;

/** 沿 SVG 树传递的绘制样式上下文 */
export type PaintContext = Pick<LoweredTexPath, 'dashPattern' | 'dashOffset' | 'strokeLinecap' | 'strokeLinejoin'> & {
  color: SvgColorValue;
  fill: string;
  stroke: string;
  fillOpacity?: number;
  strokeOpacity?: number;
  strokeWidth?: number;
  fillRule?: 'nonzero' | 'evenodd';
};

const isPathLineCap = (value: string): value is PathLineCap => PATH_LINE_CAP_SET.has(value);

const isPathLineJoin = (value: string): value is PathLineJoin => PATH_LINE_JOIN_SET.has(value);

const hasOwnPaintOrOpacity = (node: SvgNode): boolean => {
  const { attributes } = node;
  if (attributes.size === 0) return false;
  if (attributes.size < PAINT_ATTRIBUTE_SET.size) {
    for (const name of attributes.keys()) {
      if (PAINT_ATTRIBUTE_SET.has(name)) return true;
    }
    return false;
  }
  for (const name of PAINT_ATTRIBUTE_NAMES) {
    if (attributes.has(name)) return true;
  }
  return false;
};

/** 解析 inline style，并保留当前 SVG lowering 支持的样式属性 */
const parseStyle = (value: string | undefined): ParsedStyle => {
  const style: ParsedStyle = {};
  if (!value) return style;

  for (const declaration of value.split(';')) {
    const trimmed = declaration.trim();
    if (!trimmed) continue;

    const separator = trimmed.indexOf(':');
    if (separator < 1) throwMalformedSvgError(`Malformed SVG style declaration: ${trimmed}`);
    const property = trimmed.slice(0, separator).trim();
    const propertyValue = trimmed.slice(separator + 1).trim();
    if (property === 'vertical-align' || property === 'border') continue;
    if (!SUPPORTED_SVG_STYLE_PROPERTIES.has(property)) {
      throwUnsupportedSvgError(`Unsupported SVG style property: ${property}`);
    }

    style[property] = propertyValue;
  }

  return style;
};

const readPresentationValue = (node: SvgNode, style: ParsedStyle, name: string): string | undefined =>
  style[name] ?? readSvgAttribute(node, name);

/** 解析限制在 `0..1` 区间内的 SVG 透明度属性 */
const parseSvgUnitInterval = (value: string | undefined): number | undefined => {
  if (value === undefined) return undefined;

  const parsed = parseFiniteSvgNumber(value);
  if (parsed < 0 || parsed > 1) throwMalformedSvgError(`SVG opacity must be within 0..1: ${value}`);

  return parsed;
};

const checkUnsupportedVisualAttribute = (node: SvgNode, name: string): void => {
  if (!UNSUPPORTED_VISUAL_ATTRIBUTE_SET.has(name)) return;
  if (name === 'display' && node.name === 'mjx-container' && node.attributes.get(name) === 'true') return;
  throwUnsupportedSvgError(`SVG ${name} is not supported`);
};

/** 抛出不支持的 SVG 结构错误 */
export const throwUnsupportedSvgError: (message: string) => never = message => {
  throw new RetikzTexError(RetikzTexErrorCode.SvgUnsupported, message);
};

/** 抛出畸形 SVG 结构错误 */
export const throwMalformedSvgError: (message: string) => never = message => {
  throw new RetikzTexError(RetikzTexErrorCode.SvgMalformed, message);
};

/** 读取 SVG 节点属性值 */
export const readSvgAttribute = (node: SvgNode, name: string): string | undefined => node.attributes.get(name);

/** 校验派生 SVG 数值仍保持有限，溢出时按畸形 SVG 拒绝 */
export const requireFiniteSvgNumber = (value: number, label: string): number => {
  if (!Number.isFinite(value)) throwMalformedSvgError(`SVG ${label} overflowed to a non-finite number`);
  return value;
};

/** 解析 SVG 数字属性，并在属性缺省时使用默认值；拒绝空串与纯空白 */
export const parseFiniteSvgNumber = (value: string | undefined, fallback?: number): number => {
  if (value === undefined && fallback !== undefined) return fallback;
  if (value === undefined) throwMalformedSvgError('Invalid SVG number: undefined');

  const trimmed = value.trim();
  if (trimmed.length === 0) throwMalformedSvgError(`Invalid SVG number: ${JSON.stringify(value)}`);

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) throwMalformedSvgError(`Invalid SVG number: ${value}`);

  return parsed;
};

/** 把 MathJax SVG 字符串解析为供 lowering 使用的轻量节点树，同时收集 `<defs>` 路径定义与首个 `merror` 错误信息 */
export const parseXml = (
  source: string,
): { root: SvgNode; definitions: Map<string, SvgNode>; mathJaxError?: string } => {
  const root: SvgNode = { name: '#root', attributes: new Map(), children: [] };
  const definitions = new Map<string, SvgNode>();
  const stack = [root];
  const tagPattern = /<!--[\s\S]*?-->|<\/?([a-zA-Z][\w:-]*)([^<>]*?)\/?>/g;
  const attributePattern = /([:\w-]+)\s*=\s*(["'])(.*?)\2/g;
  let defsDepth = 0;
  let merrorState: 'none' | 'inside' | 'done' = 'none';
  let merrorDepth = 0;
  let mathJaxError: string | undefined;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tagPattern.exec(source)) !== null) {
    const between = source.slice(lastIndex, match.index);
    if (between.includes('<') || between.includes('>')) {
      throwMalformedSvgError(`Malformed or truncated SVG tag near: ${between.trim()}`);
    }
    lastIndex = tagPattern.lastIndex;

    if (match[0].startsWith('<!--')) continue;

    const closing = match[0].startsWith('</');
    const name = match[1];
    const rawAttributes = match[2];
    if (closing) {
      if (rawAttributes.trim().length > 0 || match[0].endsWith('/>')) {
        throwMalformedSvgError(`Malformed closing SVG element: ${match[0]}`);
      }
      const current = stack.pop();
      if (!current || current.name !== name) throwMalformedSvgError(`Mismatched closing element: ${name}`);
      if (name === 'defs') defsDepth -= 1;
      if (merrorState === 'inside') {
        merrorDepth -= 1;
        if (merrorDepth === 0) merrorState = 'done';
      }
      continue;
    }

    const attributes = new Map<string, string>();
    if (rawAttributes.length > 0) {
      attributePattern.lastIndex = 0;
      let attributeCursor = 0;
      let attributeMatch: RegExpExecArray | null;

      while ((attributeMatch = attributePattern.exec(rawAttributes)) !== null) {
        if (rawAttributes.slice(attributeCursor, attributeMatch.index).trim().length > 0) {
          throwMalformedSvgError(`Malformed SVG attribute syntax on <${name}>`);
        }
        attributes.set(attributeMatch[1], attributeMatch[3]);
        attributeCursor = attributePattern.lastIndex;
      }

      if (rawAttributes.slice(attributeCursor).trim().length > 0) {
        throwMalformedSvgError(`Malformed SVG attribute syntax on <${name}>`);
      }
    }

    const startsFirstMerror = merrorState === 'none' && attributes.get('data-mml-node') === 'merror';
    if (startsFirstMerror) merrorState = 'inside';
    if (merrorState === 'inside' && mathJaxError === undefined) {
      const detail = attributes.get('data-mjx-error');
      if (detail !== undefined) mathJaxError = detail;
    }

    const node: SvgNode = { name, attributes, children: [] };
    stack.at(-1)?.children.push(node);
    const selfClosing = match[0].endsWith('/>');
    if (defsDepth > 0 && name === 'path') {
      const id = attributes.get('id');
      if (id) definitions.set(id, node);
    }
    if (!selfClosing) {
      stack.push(node);
      if (name === 'defs') defsDepth += 1;
      if (merrorState === 'inside') merrorDepth += 1;
    } else if (startsFirstMerror) {
      merrorState = 'done';
    }
  }

  const trailing = source.slice(lastIndex);
  if (trailing.includes('<') || trailing.includes('>')) {
    throwMalformedSvgError(`Truncated SVG markup near: ${trailing.trim()}`);
  }

  if (stack.length !== 1) throwMalformedSvgError(`Unclosed SVG element: ${stack.at(-1)?.name ?? 'unknown'}`);

  return {
    root,
    definitions,
    mathJaxError: merrorState === 'none' ? undefined : (mathJaxError ?? 'MathJax returned an error node'),
  };
};

/** 从解析后的节点树中查找 SVG 根节点及其祖先链（从外层容器到直接父节点） */
export const findRootSvg = (root: SvgNode): { rootSvg: SvgNode; ancestors: Array<SvgNode> } | undefined => {
  const queue: Array<{ node: SvgNode; ancestors: Array<SvgNode> }> = root.children.map(node => ({
    node,
    ancestors: [],
  }));

  while (queue.length > 0) {
    const entry = queue.shift();
    if (!entry) continue;
    if (entry.node.name === 'svg') return { rootSvg: entry.node, ancestors: entry.ancestors };

    const nextAncestors = [...entry.ancestors, entry.node];
    for (const child of entry.node.children) {
      queue.push({ node: child, ancestors: nextAncestors });
    }
  }

  return undefined;
};

/** 将节点自身的 paint、透明度和填充规则与父级上下文合并 */
export const resolvePaintContext = (parent: PaintContext, node: SvgNode): { paint: PaintContext; opacity?: number } => {
  if (node.attributes.size === 0) {
    return { paint: parent, opacity: undefined };
  }

  if (node.attributes.size < UNSUPPORTED_VISUAL_ATTRIBUTE_SET.size) {
    for (const name of node.attributes.keys()) checkUnsupportedVisualAttribute(node, name);
  } else {
    for (const name of UNSUPPORTED_VISUAL_ATTRIBUTES) {
      if (node.attributes.has(name)) checkUnsupportedVisualAttribute(node, name);
    }
  }

  if (!hasOwnPaintOrOpacity(node)) {
    return { paint: parent, opacity: undefined };
  }

  const rawStyle = readSvgAttribute(node, 'style');
  const style: ParsedStyle = rawStyle ? parseStyle(rawStyle) : {};
  const colorValue = readPresentationValue(node, style, 'color');
  let color = parent.color;
  if (colorValue !== undefined && colorValue !== 'currentColor') color = colorValue;
  const fill = readPresentationValue(node, style, 'fill') ?? parent.fill;
  const stroke = readPresentationValue(node, style, 'stroke') ?? parent.stroke;
  const fillOpacity = parseSvgUnitInterval(readPresentationValue(node, style, 'fill-opacity')) ?? parent.fillOpacity;
  const strokeOpacity =
    parseSvgUnitInterval(readPresentationValue(node, style, 'stroke-opacity')) ?? parent.strokeOpacity;
  const strokeWidthValue = readPresentationValue(node, style, 'stroke-width');
  let strokeWidth = parent.strokeWidth;
  if (strokeWidthValue !== undefined) {
    strokeWidth = parseFiniteSvgNumber(strokeWidthValue);
    if (strokeWidth < 0) throwMalformedSvgError(`SVG stroke-width must be non-negative: ${strokeWidth}`);
  }
  const fillRuleValue = readPresentationValue(node, style, 'fill-rule');
  let fillRule = parent.fillRule;
  if (fillRuleValue !== undefined) {
    if (fillRuleValue !== 'nonzero' && fillRuleValue !== 'evenodd') {
      throwUnsupportedSvgError(`Unsupported SVG fill-rule: ${fillRuleValue}`);
    }
    fillRule = fillRuleValue;
  }

  const capValue = readPresentationValue(node, style, 'stroke-linecap');
  let cap = parent.strokeLinecap;
  if (capValue !== undefined) {
    if (!isPathLineCap(capValue)) throwUnsupportedSvgError('Unsupported stroke-linecap: ' + capValue);
    cap = capValue;
  }
  const joinValue = readPresentationValue(node, style, 'stroke-linejoin');
  let join = parent.strokeLinejoin;
  if (joinValue !== undefined) {
    if (!isPathLineJoin(joinValue)) throwUnsupportedSvgError('Unsupported stroke-linejoin: ' + joinValue);
    join = joinValue;
  }
  const dash = readPresentationValue(node, style, 'stroke-dasharray');
  let dashPattern = parent.dashPattern;
  if (dash !== undefined) {
    const trimmedDash = dash.trim();
    if (trimmedDash === 'none') {
      dashPattern = undefined;
    } else if (trimmedDash.length === 0) {
      throwMalformedSvgError('Empty SVG stroke-dasharray');
    } else {
      dashPattern = trimmedDash.split(/[\s,]+/).map(part => {
        const length = parseFiniteSvgNumber(part);
        if (length < 0) throwMalformedSvgError('Negative stroke dash length');
        return length;
      });
    }
  }
  const offset = readPresentationValue(node, style, 'stroke-dashoffset');
  const dashOffset = offset === undefined ? parent.dashOffset : parseFiniteSvgNumber(offset);
  const opacity = parseSvgUnitInterval(readPresentationValue(node, style, 'opacity'));

  return {
    paint: {
      color,
      fill,
      stroke,
      fillOpacity,
      strokeOpacity,
      strokeWidth,
      fillRule,
      dashPattern,
      dashOffset,
      strokeLinecap: cap,
      strokeLinejoin: join,
    },
    opacity,
  };
};

/** 把 SVG paint 值转换为 Core 可消费的填充或描边对象 */
export const materializePaint = (value: string, color: SvgColorValue): LoweredTexPaint => {
  if (value === 'none') return { kind: 'none' };
  if (value !== 'currentColor') return { kind: 'color', value };
  return color === HOST_COLOR ? { kind: 'currentColor' } : { kind: 'color', value: color };
};

/** 统计节点树中的可绘制节点，用于判断容器透明度是否可安全表达 */
export const countDrawableNodes = (node: SvgNode): number => {
  if (node.name === 'defs') return 0;
  if (DRAWABLE_SVG_ELEMENTS.has(node.name)) return 1;
  return node.children.reduce((count, child) => count + countDrawableNodes(child), 0);
};

/** 合并父级与当前节点的透明度，保持缺省值语义 */
export const multiplyOpacity = (parent: number | undefined, own: number | undefined): number | undefined => {
  if (own === undefined) return parent;
  return parent === undefined ? own : parent * own;
};
