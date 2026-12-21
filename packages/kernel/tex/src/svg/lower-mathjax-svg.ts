import { safeThrownDetail } from '@retikz/core';
import type { LoweredTex, LoweredTexPaint, LoweredTexPath } from '@retikz/core';
import { assertPositiveNumber } from '@retikz/foundation';
import type { AffineMatrix, Position } from '@retikz/math';
import { AFFINE_IDENTITY, getAffineSimilarityScale, isFiniteNonSingularAffine, multiplyAffine } from '@retikz/math';

import { RetikzTexError, RetikzTexErrorCode } from '../error';
import type { TexLoweringResult } from '../lower';
import { parseSvgTransform } from './matrix';
import type { PointMapper, SvgPathCommand } from './path-d';
import { parsePathD, transformSvgPathCommands } from './path-d';

type SvgNode = {
  name: string;
  attributes: Map<string, string>;
  children: Array<SvgNode>;
};

const HOST_COLOR = Symbol('host-color');

type SvgColorValue = string | typeof HOST_COLOR;

type PaintContext = Pick<LoweredTexPath, 'dashPattern' | 'dashOffset' | 'strokeLinecap' | 'strokeLinejoin'> & {
  color: SvgColorValue;
  fill: string;
  stroke: string;
  fillOpacity?: number;
  strokeOpacity?: number;
  strokeWidth?: number;
  fillRule?: 'nonzero' | 'evenodd';
};

type ParsedStyle = Partial<Record<string, string>>;

type SvgLoweringContext = {
  paint: PaintContext;
  opacity?: number;
  pointMapper: PointMapper;
  fontScale: number;
  definitions: Map<string, SvgNode>;
  parsedPathCache: Map<string, Array<SvgPathCommand>>;
  rootSvg: SvgNode;
  paths: Array<LoweredTexPath>;
};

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

const throwUnsupportedSvgError: (message: string) => never = message => {
  throw new RetikzTexError(RetikzTexErrorCode.SvgUnsupported, message);
};

const throwMalformedSvgError: (message: string) => never = message => {
  throw new RetikzTexError(RetikzTexErrorCode.SvgMalformed, message);
};

const readSvgAttribute = (node: SvgNode, name: string): string | undefined => node.attributes.get(name);

/** 把 MathJax SVG 字符串解析为供 lowering 使用的轻量节点树，同时收集 `<defs>` 路径定义与首个 `merror` 错误信息 */
const parseXml = (source: string): { root: SvgNode; definitions: Map<string, SvgNode>; mathJaxError?: string } => {
  const root: SvgNode = { name: '#root', attributes: new Map(), children: [] };
  const definitions = new Map<string, SvgNode>();
  const stack = [root];
  const tagPattern = /<!--[\s\S]*?-->|<\/?([a-zA-Z][\w:-]*)([^<>]*?)\/?>/g;
  const attributePattern = /([:\w-]+)\s*=\s*(["'])(.*?)\2/g;
  let defsDepth = 0;
  let merrorState: 'none' | 'inside' | 'done' = 'none';
  let merrorDepth = 0;
  let mathJaxError: string | undefined;
  let match: RegExpExecArray | null;

  while ((match = tagPattern.exec(source)) !== null) {
    if (match[0].startsWith('<!--')) continue;

    const closing = match[0].startsWith('</');
    const name = match[1];
    if (closing) {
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
    const rawAttributes = match[2];
    if (rawAttributes.length > 0) {
      attributePattern.lastIndex = 0;
      let attributeMatch: RegExpExecArray | null;

      while ((attributeMatch = attributePattern.exec(rawAttributes)) !== null) {
        attributes.set(attributeMatch[1], attributeMatch[3]);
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

  if (stack.length !== 1) throwMalformedSvgError(`Unclosed SVG element: ${stack.at(-1)?.name ?? 'unknown'}`);

  return {
    root,
    definitions,
    mathJaxError: merrorState === 'none' ? undefined : (mathJaxError ?? 'MathJax returned an error node'),
  };
};

/** 校验派生 SVG 数值仍保持有限，溢出时按畸形 SVG 拒绝 */
const ensureFiniteSvgNumber = (value: number, label: string): number => {
  if (!Number.isFinite(value)) throwMalformedSvgError(`SVG ${label} overflowed to a non-finite number`);
  return value;
};

/** 校验走字形快路径的路径命令经仿射平移与缩放后仍全部保持有限 */
const ensureFiniteGlyphCommands = (
  commands: ReadonlyArray<SvgPathCommand>,
  tx: number,
  ty: number,
  scaleX: number,
  scaleY: number,
): void => {
  const checkPoint = (point: Readonly<Position>): void => {
    ensureFiniteSvgNumber(tx + point[0] * scaleX, 'glyph x coordinate');
    ensureFiniteSvgNumber(ty + point[1] * scaleY, 'glyph y coordinate');
  };

  for (const command of commands) {
    switch (command.kind) {
      case 'move':
      case 'line':
        checkPoint(command.to);
        break;
      case 'quad':
        checkPoint(command.control);
        checkPoint(command.to);
        break;
      case 'cubic':
        checkPoint(command.control1);
        checkPoint(command.control2);
        checkPoint(command.to);
        break;
      case 'close':
        break;
    }
  }
};

/** 从解析后的节点树中查找 SVG 根节点及其祖先链（从外层容器到直接父节点） */
const findRootSvg = (root: SvgNode): { rootSvg: SvgNode; ancestors: Array<SvgNode> } | undefined => {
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

/** 解析 SVG 数字属性，并在属性缺省时使用默认值 */
const parseFiniteSvgNumber = (value: string | undefined, fallback?: number): number => {
  if (value === undefined && fallback !== undefined) return fallback;

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throwMalformedSvgError(`Invalid SVG number: ${String(value)}`);

  return parsed;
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
    if (
      property !== 'color' &&
      property !== 'fill' &&
      property !== 'stroke' &&
      property !== 'fill-opacity' &&
      property !== 'stroke-opacity' &&
      property !== 'stroke-width' &&
      property !== 'stroke-dasharray' &&
      property !== 'stroke-dashoffset' &&
      property !== 'stroke-linecap' &&
      property !== 'stroke-linejoin' &&
      property !== 'fill-rule' &&
      property !== 'opacity'
    ) {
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
  // MathJax 块级公式在外层 <mjx-container> 输出 display="true" 布局标记，而非 SVG display 视觉隐藏属性
  if (name === 'display' && node.name === 'mjx-container' && node.attributes.get(name) === 'true') return;
  throwUnsupportedSvgError(`SVG ${name} is not supported`);
};

/** 将节点自身的 paint、透明度和填充规则与父级上下文合并 */
const resolvePaintContext = (parent: PaintContext, node: SvgNode): { paint: PaintContext; opacity?: number } => {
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
    if (capValue !== 'butt' && capValue !== 'round' && capValue !== 'square')
      throwUnsupportedSvgError('Unsupported stroke-linecap: ' + capValue);
    cap = capValue;
  }
  const joinValue = readPresentationValue(node, style, 'stroke-linejoin');
  let join = parent.strokeLinejoin;
  if (joinValue !== undefined) {
    if (joinValue !== 'round' && joinValue !== 'miter' && joinValue !== 'bevel')
      throwUnsupportedSvgError('Unsupported stroke-linejoin: ' + joinValue);
    join = joinValue;
  }
  const dash = readPresentationValue(node, style, 'stroke-dasharray');
  let dashPattern = parent.dashPattern;
  if (dash !== undefined) {
    dashPattern =
      dash === 'none'
        ? undefined
        : dash
            .trim()
            .split(/[\s,]+/)
            .map(part => {
              const length = parseFiniteSvgNumber(part);
              if (length < 0) throwMalformedSvgError('Negative stroke dash length');
              return length;
            });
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
const materializePaint = (value: string, color: SvgColorValue): LoweredTexPaint => {
  if (value === 'none') return { kind: 'none' };
  if (value !== 'currentColor') return { kind: 'color', value };
  return color === HOST_COLOR ? { kind: 'currentColor' } : { kind: 'color', value: color };
};

/** 统计节点树中的可绘制节点，用于判断容器透明度是否可安全表达 */
const countDrawableNodes = (node: SvgNode): number => {
  if (node.name === 'defs') return 0;
  if (
    node.name === 'path' ||
    node.name === 'use' ||
    node.name === 'rect' ||
    node.name === 'line' ||
    node.name === 'polygon'
  ) {
    return 1;
  }

  return node.children.reduce((count, child) => count + countDrawableNodes(child), 0);
};

/** 根据 `<use>` 引用解析对应的路径定义 */
const requireUseTarget = (node: SvgNode, definitions: Map<string, SvgNode>): SvgNode => {
  const href = readSvgAttribute(node, 'href') ?? readSvgAttribute(node, 'xlink:href');
  const definition = href ? definitions.get(href.replace(/^#/, '')) : undefined;
  if (definition === undefined)
    throw new RetikzTexError(RetikzTexErrorCode.SvgMalformed, `Unknown SVG use reference: ${String(href)}`);

  return definition;
};

/** 把 SVG `rect` 元素转换为闭合矩形路径命令 */
const convertRectToPathCommands = (node: SvgNode): Array<SvgPathCommand> => {
  const x = parseFiniteSvgNumber(readSvgAttribute(node, 'x'), 0);
  const y = parseFiniteSvgNumber(readSvgAttribute(node, 'y'), 0);
  const width = parseFiniteSvgNumber(readSvgAttribute(node, 'width'), 0);
  const height = parseFiniteSvgNumber(readSvgAttribute(node, 'height'), 0);
  if (width < 0 || height < 0) throwMalformedSvgError('SVG rect dimensions must be non-negative');

  const x2 = ensureFiniteSvgNumber(x + width, 'rect right edge');
  const y2 = ensureFiniteSvgNumber(y + height, 'rect bottom edge');

  return [
    { kind: 'move', to: [x, y] },
    { kind: 'line', to: [x2, y] },
    { kind: 'line', to: [x2, y2] },
    { kind: 'line', to: [x, y2] },
    { kind: 'close' },
  ];
};

/** 把 SVG `line` 元素转换为线段路径命令 */
const convertLineToPathCommands = (node: SvgNode): Array<SvgPathCommand> => [
  {
    kind: 'move',
    to: [parseFiniteSvgNumber(readSvgAttribute(node, 'x1'), 0), parseFiniteSvgNumber(readSvgAttribute(node, 'y1'), 0)],
  },
  {
    kind: 'line',
    to: [parseFiniteSvgNumber(readSvgAttribute(node, 'x2'), 0), parseFiniteSvgNumber(readSvgAttribute(node, 'y2'), 0)],
  },
];

/** 把 SVG `polygon` 元素转换为闭合折线路径命令 */
const convertPolygonToPathCommands = (node: SvgNode): Array<SvgPathCommand> => {
  const numbers = (readSvgAttribute(node, 'points') ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  if (numbers.length < 4 || numbers.length % 2 !== 0 || numbers.some(value => !Number.isFinite(value))) {
    throwMalformedSvgError('Invalid SVG polygon points');
  }

  const commands: Array<SvgPathCommand> = [{ kind: 'move', to: [numbers[0], numbers[1]] }];

  for (let index = 2; index < numbers.length; index += 2) {
    commands.push({ kind: 'line', to: [numbers[index], numbers[index + 1]] });
  }

  commands.push({ kind: 'close' });

  return commands;
};

/** 合并父级与当前节点的透明度，保持缺省值语义 */
const multiplyOpacity = (parent: number | undefined, own: number | undefined): number | undefined => {
  if (own === undefined) return parent;
  return parent === undefined ? own : parent * own;
};

/** 将单个可绘制 SVG 节点降解为一条带几何与 paint 的 Core 路径 */
const lowerSvgDrawable = (
  node: SvgNode,
  context: SvgLoweringContext,
  matrix: AffineMatrix,
  paint: PaintContext,
  opacity: number | undefined,
): void => {
  let commands: Array<SvgPathCommand>;
  let effectiveNode = node;
  let effectiveOpacity = opacity;
  if (node.name === 'use') {
    effectiveNode = requireUseTarget(node, context.definitions);
    const x = parseFiniteSvgNumber(readSvgAttribute(node, 'x'), 0);
    const y = parseFiniteSvgNumber(readSvgAttribute(node, 'y'), 0);
    if (x !== 0 || y !== 0) matrix = multiplyAffine(matrix, [1, 0, 0, 1, x, y]);
    const targetTransform = readSvgAttribute(effectiveNode, 'transform');
    if (targetTransform !== undefined) matrix = multiplyAffine(matrix, parseSvgTransform(targetTransform));
  }

  if (!isFiniteNonSingularAffine(matrix))
    throwUnsupportedSvgError('SVG drawable transform must be finite and non-singular');

  switch (effectiveNode.name) {
    case 'path': {
      const pathData = readSvgAttribute(effectiveNode, 'd');
      if (pathData === undefined) throw new RetikzTexError(RetikzTexErrorCode.SvgMalformed, 'SVG path is missing d');
      const cached = context.parsedPathCache.get(pathData);
      if (cached !== undefined) {
        commands = cached;
      } else {
        commands = parsePathD(pathData);
        context.parsedPathCache.set(pathData, commands);
      }
      break;
    }
    case 'rect': {
      commands = convertRectToPathCommands(effectiveNode);
      break;
    }
    case 'line': {
      commands = convertLineToPathCommands(effectiveNode);
      break;
    }
    case 'polygon': {
      commands = convertPolygonToPathCommands(effectiveNode);
      break;
    }
    default: {
      throwUnsupportedSvgError(`Unsupported SVG drawable: ${effectiveNode.name}`);
    }
  }

  let definitionPaint = paint;
  if (effectiveNode !== node) {
    const resolvedPaintContext = resolvePaintContext(paint, effectiveNode);
    definitionPaint = resolvedPaintContext.paint;
    effectiveOpacity = multiplyOpacity(effectiveOpacity, resolvedPaintContext.opacity);
  }

  const fill =
    effectiveNode.name === 'line'
      ? { kind: 'none' as const }
      : materializePaint(definitionPaint.fill, definitionPaint.color);
  const stroke =
    definitionPaint.strokeWidth === 0
      ? ({ kind: 'none' } as const)
      : materializePaint(definitionPaint.stroke, definitionPaint.color);
  const isGlyph =
    effectiveNode.name === 'path' && (effectiveNode.attributes.has('data-c') || node.attributes.has('data-c'));
  const path: LoweredTexPath = { commands, fill, stroke };
  if (isGlyph && stroke.kind === 'none' && matrix[1] === 0 && matrix[2] === 0) {
    const [x, y] = context.pointMapper(matrix[4], matrix[5]);
    const scaleX = ensureFiniteSvgNumber(matrix[0] * context.fontScale, 'glyph scaleX');
    const scaleY = ensureFiniteSvgNumber(matrix[3] * context.fontScale, 'glyph scaleY');
    ensureFiniteGlyphCommands(commands, x, y, scaleX, scaleY);
    path.transforms = [
      { kind: 'translate', x, y },
      { kind: 'scale', x: scaleX, y: scaleY },
    ];
  } else {
    path.commands = transformSvgPathCommands(commands, matrix, context.pointMapper);
  }
  if (fill.kind !== 'none' && definitionPaint.fillOpacity !== undefined) path.fillOpacity = definitionPaint.fillOpacity;
  if (stroke.kind !== 'none') {
    const scale = getAffineSimilarityScale(matrix);
    if (scale === undefined)
      throw new RetikzTexError(RetikzTexErrorCode.SvgUnsupported, 'Visible SVG stroke requires a similarity transform');

    path.strokeWidth = ensureFiniteSvgNumber(
      (definitionPaint.strokeWidth ?? 1) * scale * context.fontScale,
      'strokeWidth',
    );
    if (definitionPaint.strokeLinecap !== undefined) path.strokeLinecap = definitionPaint.strokeLinecap;
    if (definitionPaint.strokeLinejoin !== undefined) path.strokeLinejoin = definitionPaint.strokeLinejoin;
    if (definitionPaint.dashPattern !== undefined)
      path.dashPattern = definitionPaint.dashPattern.map(length =>
        ensureFiniteSvgNumber(length * scale * context.fontScale, 'stroke-dasharray'),
      );
    if (definitionPaint.dashOffset !== undefined)
      path.dashOffset = ensureFiniteSvgNumber(
        definitionPaint.dashOffset * scale * context.fontScale,
        'stroke-dashoffset',
      );
    if (definitionPaint.strokeOpacity !== undefined) path.strokeOpacity = definitionPaint.strokeOpacity;
  }

  if (effectiveOpacity !== undefined) path.opacity = effectiveOpacity;
  if (definitionPaint.fillRule !== undefined) path.fillRule = definitionPaint.fillRule;
  context.paths.push(path);
};

/** 遍历受支持的 SVG 容器并向子节点传递矩阵、paint 与透明度上下文 */
const lowerSvgNode = (node: SvgNode, context: SvgLoweringContext, matrix: AffineMatrix = AFFINE_IDENTITY): void => {
  if (node.name === 'defs') return;
  if (node.name === 'svg' && node !== context.rootSvg) throwUnsupportedSvgError('Nested SVG viewport is not supported');
  const supportedContainer = node.name === 'svg' || node.name === 'g' || node.name === 'mjx-container';
  const supportedDrawable =
    node.name === 'path' ||
    node.name === 'use' ||
    node.name === 'rect' ||
    node.name === 'line' ||
    node.name === 'polygon';
  if (!supportedContainer && !supportedDrawable) throwUnsupportedSvgError(`Unsupported SVG element: ${node.name}`);

  const resolvedPaintContext = resolvePaintContext(context.paint, node);
  if (resolvedPaintContext.opacity !== undefined && countDrawableNodes(node) > 1) {
    throwUnsupportedSvgError('Container opacity with multiple drawables is not supported');
  }

  const opacity = multiplyOpacity(context.opacity, resolvedPaintContext.opacity);
  const rawTransform = readSvgAttribute(node, 'transform');
  const currentMatrix = rawTransform === undefined ? matrix : multiplyAffine(matrix, parseSvgTransform(rawTransform));
  if (supportedDrawable) {
    lowerSvgDrawable(node, context, currentMatrix, resolvedPaintContext.paint, opacity);
    return;
  }

  const childContext =
    resolvedPaintContext.paint === context.paint && opacity === context.opacity
      ? context
      : { ...context, paint: resolvedPaintContext.paint, opacity };

  for (const child of node.children) lowerSvgNode(child, childContext, currentMatrix);
};

/** 将 MathJax SVG 降解为 LoweredTex，并保留失败分类 */
export const lowerMathJaxSvg = (svg: string, fontSize: number, texSource = ''): TexLoweringResult<LoweredTex> => {
  try {
    assertPositiveNumber(
      fontSize,
      'SVG font size',
      () => new RetikzTexError(RetikzTexErrorCode.SvgMalformed, 'SVG font size must be a positive finite number.'),
    );
    const { root: document, definitions, mathJaxError } = parseXml(svg);
    if (mathJaxError !== undefined) {
      return {
        ok: false,
        diagnostic: { kind: 'mathjax-error', source: texSource, message: mathJaxError },
        isCacheable: true,
      };
    }

    const found = findRootSvg(document);
    if (!found) throw new RetikzTexError(RetikzTexErrorCode.SvgMalformed, 'MathJax SVG root is missing');
    const { rootSvg, ancestors } = found;

    const viewBox = (readSvgAttribute(rootSvg, 'viewBox') ?? '')
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (viewBox.length !== 4 || viewBox.some(value => !Number.isFinite(value)) || viewBox[2] <= 0 || viewBox[3] <= 0) {
      throwMalformedSvgError('MathJax SVG requires a positive finite viewBox');
    }

    const [viewBoxX, viewBoxY, viewBoxWidth, viewBoxHeight] = viewBox;
    const fontScale = fontSize / 1000;
    const width = ensureFiniteSvgNumber(viewBoxWidth * fontScale, 'width');
    const height = ensureFiniteSvgNumber(viewBoxHeight * fontScale, 'height');
    const depth = ensureFiniteSvgNumber((viewBoxY + viewBoxHeight) * fontScale, 'depth');
    if (width <= 0 || height <= 0 || depth < 0 || depth > height) {
      throwMalformedSvgError(
        `MathJax SVG produced out-of-range baseline metrics (width=${width}, height=${height}, depth=${depth})`,
      );
    }

    const pointMapper: PointMapper = (x, y) => [
      ensureFiniteSvgNumber((x - viewBoxX) * fontScale, 'x coordinate'),
      ensureFiniteSvgNumber((y - viewBoxY) * fontScale, 'y coordinate'),
    ];
    const paths: Array<LoweredTexPath> = [];
    let initialPaint: PaintContext = {
      color: HOST_COLOR,
      fill: 'currentColor',
      stroke: 'none',
    };
    let initialOpacity: number | undefined;
    let initialMatrix: AffineMatrix = AFFINE_IDENTITY;
    for (const ancestor of ancestors) {
      if (ancestor.name !== 'mjx-container' && ancestor.name !== 'g') {
        throwUnsupportedSvgError(`Unsupported SVG element: ${ancestor.name}`);
      }
      const resolvedAncestorPaint = resolvePaintContext(initialPaint, ancestor);
      if (resolvedAncestorPaint.opacity !== undefined && countDrawableNodes(ancestor) > 1) {
        throwUnsupportedSvgError('Container opacity with multiple drawables is not supported');
      }
      initialPaint = resolvedAncestorPaint.paint;
      initialOpacity = multiplyOpacity(initialOpacity, resolvedAncestorPaint.opacity);
      const rawTransform = readSvgAttribute(ancestor, 'transform');
      if (rawTransform !== undefined) {
        initialMatrix = multiplyAffine(initialMatrix, parseSvgTransform(rawTransform));
      }
    }
    lowerSvgNode(
      rootSvg,
      {
        paint: initialPaint,
        opacity: initialOpacity,
        pointMapper,
        fontScale,
        definitions,
        parsedPathCache: new Map(),
        rootSvg,
        paths,
      },
      initialMatrix,
    );

    return {
      ok: true,
      value: {
        paths,
        width,
        height,
        depth,
      },
    };
  } catch (error) {
    const kind =
      error instanceof RetikzTexError && error.code === RetikzTexErrorCode.SvgUnsupported
        ? 'unsupported-svg'
        : 'malformed-svg';
    return {
      ok: false,
      diagnostic: {
        kind,
        source: texSource,
        message: safeThrownDetail(error),
      },
      isCacheable: true,
    };
  }
};
