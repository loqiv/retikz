import { safeThrownDetail } from '@retikz/core';
import type { LoweredTex, LoweredTexPath } from '@retikz/core';
import { assertPositiveNumber } from '@retikz/foundation';
import type { AffineMatrix, Position } from '@retikz/math';
import { AFFINE_IDENTITY, getAffineSimilarityScale, isFiniteNonSingularAffine, multiplyAffine } from '@retikz/math';

import { RetikzTexError, RetikzTexErrorCode } from '../error';
import { parseSvgTransform } from './matrix';
import type { PointMapper, SvgPathCommand } from './path-d';
import { parsePathD, transformSvgPathCommands } from './path-d';
import {
  DRAWABLE_SVG_ELEMENTS,
  HOST_COLOR,
  countDrawableNodes,
  findRootSvg,
  materializePaint,
  multiplyOpacity,
  parseFiniteSvgNumber,
  parseXml,
  readSvgAttribute,
  requireFiniteSvgNumber,
  resolvePaintContext,
  throwMalformedSvgError,
  throwUnsupportedSvgError,
} from './svg-xml';
import type { PaintContext, SvgNode } from './svg-xml';

/**
 * TeX 公式转换诊断信息
 * @description 描述引擎执行、MathJax 解析或 SVG 路径展开失败的原因；调用方可通过 `TexLoweringOptions.onDiagnostic` 记录或提示用户
 */
export type TexLoweringDiagnostic = {
  /** 失败分类：引擎异常、MathJax 解析错误、不支持的 SVG 结构或无效 SVG 结构 */
  kind: 'engine-error' | 'mathjax-error' | 'unsupported-svg' | 'malformed-svg';
  /** 失败的 TeX 源文本；引擎初始化失败时为空字符串 */
  source: string;
  /** 可供记录或展示的失败原因 */
  message: string;
};

/** 内部 SVG lowering 判别结果 */
export type SvgLoweringResult =
  | {
      /** 标识已成功产出转换结果 */
      ok: true;
      /** 当前转换阶段产出的有效载荷 */
      value: LoweredTex;
    }
  | {
      /** 标识转换失败，应读取诊断而非产物 */
      ok: false;
      /** 可向调用方报告的失败类别、源码与原因 */
      diagnostic: TexLoweringDiagnostic;
      /** 标识该确定性失败结果允许缓存 */
      isCacheable: true;
    };

type SvgLoweringEnv = Readonly<{
  pointMapper: PointMapper;
  fontScale: number;
  definitions: ReadonlyMap<string, SvgNode>;
  rootSvg: SvgNode;
}>;

type SvgLoweringStore = Readonly<{
  parsedPathCache: Map<string, Array<SvgPathCommand>>;
}>;

type SvgLoweringState = Readonly<{
  paths: Array<LoweredTexPath>;
}>;

type SvgLoweringRuntime = Readonly<{
  env: SvgLoweringEnv;
  store: SvgLoweringStore;
  state: SvgLoweringState;
}>;

type SvgLoweringContext = Readonly<{
  paint: PaintContext;
  opacity?: number;
  matrix: AffineMatrix;
}>;

/** 校验走字形快路径的路径命令经仿射平移与缩放后仍全部保持有限 */
const assertFiniteGlyphCommands = (
  commands: ReadonlyArray<SvgPathCommand>,
  tx: number,
  ty: number,
  scaleX: number,
  scaleY: number,
): void => {
  const checkPoint = (point: Readonly<Position>): void => {
    requireFiniteSvgNumber(tx + point[0] * scaleX, 'glyph x coordinate');
    requireFiniteSvgNumber(ty + point[1] * scaleY, 'glyph y coordinate');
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

/** 把 SVG `rect` 元素转换为闭合矩形路径命令 */
const convertRectToPathCommands = (node: SvgNode): Array<SvgPathCommand> => {
  const x = parseFiniteSvgNumber(readSvgAttribute(node, 'x'), 0);
  const y = parseFiniteSvgNumber(readSvgAttribute(node, 'y'), 0);
  const width = parseFiniteSvgNumber(readSvgAttribute(node, 'width'), 0);
  const height = parseFiniteSvgNumber(readSvgAttribute(node, 'height'), 0);
  if (width < 0 || height < 0) throwMalformedSvgError('SVG rect dimensions must be non-negative');

  const x2 = requireFiniteSvgNumber(x + width, 'rect right edge');
  const y2 = requireFiniteSvgNumber(y + height, 'rect bottom edge');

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

/** 将单个可绘制 SVG 节点降解为一条带几何与 paint 的 Core 路径 */
const lowerSvgDrawable = (node: SvgNode, runtime: SvgLoweringRuntime, context: SvgLoweringContext): void => {
  const { env, store, state } = runtime;
  let { matrix, opacity: effectiveOpacity } = context;
  const { paint } = context;
  let commands: Array<SvgPathCommand>;
  let effectiveNode = node;
  if (node.name === 'use') {
    const href = readSvgAttribute(node, 'href') ?? readSvgAttribute(node, 'xlink:href');
    const definition = href ? env.definitions.get(href.replace(/^#/, '')) : undefined;
    if (definition === undefined)
      throw new RetikzTexError(RetikzTexErrorCode.SvgMalformed, `Unknown SVG use reference: ${String(href)}`);
    effectiveNode = definition;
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
      const cached = store.parsedPathCache.get(pathData);
      if (cached !== undefined) {
        commands = cached;
      } else {
        commands = parsePathD(pathData);
        store.parsedPathCache.set(pathData, commands);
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
    const [x, y] = env.pointMapper(matrix[4], matrix[5]);
    const scaleX = requireFiniteSvgNumber(matrix[0] * env.fontScale, 'glyph scaleX');
    const scaleY = requireFiniteSvgNumber(matrix[3] * env.fontScale, 'glyph scaleY');
    assertFiniteGlyphCommands(commands, x, y, scaleX, scaleY);
    path.transforms = [
      { kind: 'translate', x, y },
      { kind: 'scale', x: scaleX, y: scaleY },
    ];
  } else {
    path.commands = transformSvgPathCommands(commands, matrix, env.pointMapper);
  }
  if (fill.kind !== 'none' && definitionPaint.fillOpacity !== undefined) path.fillOpacity = definitionPaint.fillOpacity;
  if (stroke.kind !== 'none') {
    const scale = getAffineSimilarityScale(matrix);
    if (scale === undefined)
      throw new RetikzTexError(RetikzTexErrorCode.SvgUnsupported, 'Visible SVG stroke requires a similarity transform');

    path.strokeWidth = requireFiniteSvgNumber(
      (definitionPaint.strokeWidth ?? 1) * scale * env.fontScale,
      'strokeWidth',
    );
    if (definitionPaint.strokeLinecap !== undefined) path.strokeLinecap = definitionPaint.strokeLinecap;
    if (definitionPaint.strokeLinejoin !== undefined) path.strokeLinejoin = definitionPaint.strokeLinejoin;
    if (definitionPaint.dashPattern !== undefined)
      path.dashPattern = definitionPaint.dashPattern.map(length =>
        requireFiniteSvgNumber(length * scale * env.fontScale, 'stroke-dasharray'),
      );
    if (definitionPaint.dashOffset !== undefined)
      path.dashOffset = requireFiniteSvgNumber(definitionPaint.dashOffset * scale * env.fontScale, 'stroke-dashoffset');
    if (definitionPaint.strokeOpacity !== undefined) path.strokeOpacity = definitionPaint.strokeOpacity;
  }

  if (effectiveOpacity !== undefined) path.opacity = effectiveOpacity;
  if (definitionPaint.fillRule !== undefined) path.fillRule = definitionPaint.fillRule;
  state.paths.push(path);
};

/** 遍历受支持的 SVG 容器并向子节点传递矩阵、paint 与透明度上下文 */
const lowerSvgNode = (node: SvgNode, runtime: SvgLoweringRuntime, context: SvgLoweringContext): void => {
  if (node.name === 'defs') return;
  if (node.name === 'svg' && node !== runtime.env.rootSvg) {
    throwUnsupportedSvgError('Nested SVG viewport is not supported');
  }
  const supportedContainer = node.name === 'svg' || node.name === 'g' || node.name === 'mjx-container';
  const supportedDrawable = DRAWABLE_SVG_ELEMENTS.has(node.name);
  if (!supportedContainer && !supportedDrawable) throwUnsupportedSvgError(`Unsupported SVG element: ${node.name}`);

  const resolvedPaintContext = resolvePaintContext(context.paint, node);
  if (resolvedPaintContext.opacity !== undefined && countDrawableNodes(node) > 1) {
    throwUnsupportedSvgError('Container opacity with multiple drawables is not supported');
  }

  const opacity = multiplyOpacity(context.opacity, resolvedPaintContext.opacity);
  const rawTransform = readSvgAttribute(node, 'transform');
  const matrix =
    rawTransform === undefined ? context.matrix : multiplyAffine(context.matrix, parseSvgTransform(rawTransform));
  const nextContext =
    resolvedPaintContext.paint === context.paint && opacity === context.opacity && matrix === context.matrix
      ? context
      : { paint: resolvedPaintContext.paint, opacity, matrix };

  if (supportedDrawable) {
    lowerSvgDrawable(node, runtime, nextContext);
    return;
  }

  for (const child of node.children) lowerSvgNode(child, runtime, nextContext);
};

/** 将 MathJax SVG 降解为 LoweredTex，并保留失败分类 */
export const lowerMathJaxSvg = (svg: string, fontSize: number, texSource = ''): SvgLoweringResult => {
  try {
    assertPositiveNumber(
      fontSize,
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

    const rawViewBox = (readSvgAttribute(rootSvg, 'viewBox') ?? '').trim();
    const viewBoxParts = rawViewBox.length === 0 ? [] : rawViewBox.split(/[\s,]+/);
    const viewBox = viewBoxParts.map(part => parseFiniteSvgNumber(part));
    if (viewBox.length !== 4 || viewBox[2] <= 0 || viewBox[3] <= 0) {
      throwMalformedSvgError('MathJax SVG requires a positive finite viewBox');
    }

    const [viewBoxX, viewBoxY, viewBoxWidth, viewBoxHeight] = viewBox;
    const fontScale = fontSize / 1000;
    const width = requireFiniteSvgNumber(viewBoxWidth * fontScale, 'width');
    const height = requireFiniteSvgNumber(viewBoxHeight * fontScale, 'height');
    const depth = requireFiniteSvgNumber((viewBoxY + viewBoxHeight) * fontScale, 'depth');
    if (width <= 0 || height <= 0 || depth < 0 || depth > height) {
      throwMalformedSvgError(
        `MathJax SVG produced out-of-range baseline metrics (width=${width}, height=${height}, depth=${depth})`,
      );
    }

    const pointMapper: PointMapper = (x, y) => [
      requireFiniteSvgNumber((x - viewBoxX) * fontScale, 'x coordinate'),
      requireFiniteSvgNumber((y - viewBoxY) * fontScale, 'y coordinate'),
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
        env: { pointMapper, fontScale, definitions, rootSvg },
        store: { parsedPathCache: new Map() },
        state: { paths },
      },
      { paint: initialPaint, opacity: initialOpacity, matrix: initialMatrix },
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
