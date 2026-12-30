import { describe, expect, it } from 'vitest';
import { literal, strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import {
  PathStyleSchema,
  compileNode,
  compilePath,
  compileScope,
  composeScopeTransform,
  createBoundaryStore,
  createClipRegistry,
  createPaintRegistry,
  createPathTargetResolver,
  createPositionEvaluateContext,
  createRootScopeInheritance,
  definePath,
  fallbackMeasurer,
  resolveArrowRegistry,
  resolveBoundaryRegistry,
  resolveClipRegistry,
  resolveMarkRegistry,
  resolveNode,
  resolvePath,
  resolvePathRegistry,
  resolvePatternRegistry,
  resolveScope,
  resolveScopeInheritance,
  resolveShapeRegistry,
  resolveTheme,
} from '../../src';
import type {
  CanonicalScopeInheritance,
  IRNode,
  IRPathBase,
  IRPathStyle,
  PathCompileContext,
  PathLayoutPart,
  ScenePrimitive,
} from '../../src';

const BadgeSchema = strictObject({ type: literal('path'), kind: literal('badge'), style: PathStyleSchema });

const customPath = definePath<
  ZodInfer<typeof BadgeSchema>,
  { host: PathLayoutPart<'labels'>; boundary: PathLayoutPart<'labels'> }
>({
  name: 'badge',
  schema: BadgeSchema,
  layout: context => {
    const label = context.resolveHostLabel({ text: 'host' });
    const host = context.layoutHostLabels({
      labels: [label],
      samples: [{ point: [30, 0], tangent: [1, 0] }],
      sourcePath: ['caption'],
    });
    const boundary = context.layoutBoundaryLabels([
      { label: { text: 'edge' }, point: [0, 0], outward: [0, -1], sourcePath: ['edge'] },
    ]);
    return { boundsPoints: [...host.boundsPoints, ...boundary.boundsPoints], outputInput: { host, boundary } };
  },
  emit: (context, input) => [
    { type: 'rect', x: 0, y: 0, width: 60, height: 20 },
    ...context.emitPart(input.host),
    ...context.emitPart(input.boundary),
  ],
});

const arrowRegistry = resolveArrowRegistry();
const registries = {
  arrowRegistry,
  markRegistry: resolveMarkRegistry(undefined, arrowRegistry),
  patternRegistry: resolvePatternRegistry(),
  pathRegistry: resolvePathRegistry([customPath]),
};
const shapeRegistry = resolveShapeRegistry();
const boundaryRegistry = resolveBoundaryRegistry();
const round = Math.round;
const irPath = ['children', 0];
const positionContext = createPositionEvaluateContext({ positionDistance: 20, lookupReference: () => undefined });
const theme = resolveTheme({
  mode: 'dark',
  dark: { color: { status: { error: '#ff9876' } } },
  defaults: { style: { stroke: '#111111' } },
  classes: {
    contrast: { node: { style: { textColor: 'contrast' } } },
    b: { style: { stroke: '#333333' } },
    a: {
      style: { stroke: '$color.status.error' },
      node: { label: { distance: 18 } },
      path: {
        label: { font: { size: 22 }, textColor: '#123456' },
        arrow: { shape: 'open' },
        mark: { shape: 'circle' },
      },
    },
    zone: { style: { stroke: '#222222' } },
  },
});
const parent = createRootScopeInheritance(theme);
const scope = resolveScope(
  {
    type: 'scope',
    class: ['zone', 'tag', 'zone'],
    defaults: { style: { stroke: '#444444' } },
  },
  { parent, shapeRegistry, clipRegistry: resolveClipRegistry(), irPath },
);

const resolveStyledNode = (node: IRNode, inheritance = scope.inheritance) =>
  resolveNode(node, {
    theme: inheritance.theme,
    scopeDefaults: inheritance.defaults,
    shapeRegistry,
    boundaryRegistry,
    patternRegistry: registries.patternRegistry,
    round,
    irPath,
    isInlineMathEnabled: false,
    warn: () => {},
  });

const resolveStyledPath = (path: IRPathBase, inheritance: CanonicalScopeInheritance = scope.inheritance) =>
  resolvePath(path, {
    ...registries,
    theme: inheritance.theme,
    scopeDefaults: inheritance.defaults,
    round,
    irPath,
    isInlineMathEnabled: false,
    warn: () => {},
  });

const line: IRPathBase = {
  type: 'path',
  id: 'line',
  children: [
    { type: 'step', kind: 'move', to: [0, 0] },
    { type: 'step', kind: 'line', to: [200, 0] },
  ],
};

const drawPath = (path: IRPathBase) => {
  const paints = createPaintRegistry(round);
  const context: PathCompileContext = {
    theme,
    scopeDefaults: scope.inheritance.defaults,
    scopeChain: [],
    irPath,
    registries,
    round,
    measureText: fallbackMeasurer,
    boundaryStore: createBoundaryStore(),
    targetResolver: createPathTargetResolver(() => positionContext),
    resolveTransform: composeScopeTransform,
    registerPaint: paints.register,
    resources: () => ({ paints: paints.getResources(), clips: [] }),
    onWarn: () => {},
  };
  const output = compilePath(resolveStyledPath(path), context);
  return output.emit!.primitives;
};

const flatten = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
  primitives.flatMap(primitive =>
    primitive.type === 'group' ? [primitive, ...flatten(primitive.children)] : [primitive],
  );

describe('类样式与场景标签', () => {
  it('先按声明顺序叠加含重复项的类，再应用行内样式，暗色 Token 在实例侧物化', () => {
    for (const [value, stroke] of [
      [[], '#444444'],
      [['a', 'b'], '#333333'],
      [['a', 'b', 'a'], '#ff9876'],
    ] as Array<[Array<string>, string]>) {
      const node = resolveStyledNode({ type: 'node', class: value });
      const path = resolveStyledPath({ ...line, class: value }).canonicalPath;
      expect(node.style.stroke).toBe(stroke);
      expect(path.stroke).toBe(stroke);
      expect(node.labels).toEqual([]);
      expect(path.label).toBeUndefined();
      expect(path.arrow).toBeUndefined();
      expect(path.marks).toBeUndefined();
    }
    expect(resolveStyledNode({ type: 'node', class: 'a', style: { stroke: 'red' } }).style.stroke).toBe('red');
    expect(resolveStyledPath({ ...line, class: 'a', style: { stroke: 'red' } }).canonicalPath.stroke).toBe('red');
    const inherited = resolveScopeInheritance({ class: 'zone' }, parent);
    expect(resolveStyledNode({ type: 'node' }, inherited).style.stroke).toBe('#222222');
    expect(resolveStyledNode({ type: 'node', class: 'a' }, inherited).style.stroke).toBe('#ff9876');
    const reset = resolveScopeInheritance({ class: 'b', defaults: { reset: true } }, inherited);
    expect(resolveStyledNode({ type: 'node' }, reset).style.stroke).toBe('#333333');
  });

  it.each([
    ['#000000', '#ffffff'],
    ['#ffffff', '#000000'],
  ] as const)('类指定自动对比色时，正文与标签都读取行内填充 %s', (fill, expected) => {
    const node = resolveStyledNode({
      type: 'node',
      class: 'contrast',
      style: { fill },
      text: 'body',
      label: { text: 'note' },
    });
    expect(node.text?.color).toBe(expected);
    expect(node.labels[0].text.color).toBe(expected);
  });

  it.each([true, false])('Scope 产生自己的分组属性，后代只继承样式，空组为 %s', empty => {
    const clips = createClipRegistry(round);
    const output = compileScope(scope, {
      positionContext,
      layouts: empty ? [] : [{ position: [10, 20] }],
      irPath,
      onWarn: () => {},
      registerClip: clips.register,
      registerClipPath: clips.registerPath,
    });
    expect(output.emit.overall).toMatchObject({ type: 'group', classes: ['zone', 'tag'] });
    expect(resolveStyledNode({ type: 'node' }).classes).toBeUndefined();
    expect(resolveStyledPath(line).canonicalPath.classes).toBeUndefined();
  });

  it.each([0, 30])('旋转 %i 度时节点只有主图元或根组携带类，独立标签消费类默认值', rotate => {
    const node = resolveStyledNode({
      type: 'node',
      id: 'n',
      class: ['a', 'pure-tag', 'a'],
      label: { text: 'note' },
      rotate,
    });
    expect(node.labels[0].distance).toBe(18);
    const result = compileNode(node, {
      positionContext,
      measureText: fallbackMeasurer,
      round,
      registerPaint: createPaintRegistry(round).register,
    });
    const primitives = result.emit.overall.primitives;
    expect(primitives[0]).toMatchObject({ id: 'n', classes: ['a', 'pure-tag'] });
    expect(primitives[0].type === 'group').toBe(rotate !== 0);
    expect(flatten(primitives).some(item => item.type === 'text')).toBe(true);
    expect(flatten(primitives).filter(item => Object.hasOwn(item, 'classes'))).toEqual([primitives[0]]);
  });

  it('路径标签、箭头、标记独立，变换或标记存在时身份落到宿主组', () => {
    const path: IRPathBase = {
      ...line,
      class: ['a', 'pure-tag', 'a'],
      label: { text: 'link', interrupt: false },
      arrow: { end: {} },
    };
    const decorated = resolveStyledPath({ ...path, marks: [{ position: 0.25 }] }).canonicalPath;
    expect(decorated.arrow?.end?.shape).toBe('open');
    expect(decorated.marks?.[0].shape).toBe('circle');
    expect(decorated.label?.[0].text.font.size).toBe(22);
    for (const input of [path, { ...path, rotate: 20 }, { ...path, marks: [{ position: 0.25 }] }]) {
      const primitives = drawPath(input);
      expect(primitives[0]).toMatchObject({ id: 'line', classes: ['a', 'pure-tag'] });
      expect(primitives[0].type === 'group').toBe(input !== path);
      const all = flatten(primitives);
      expect(all.some(item => item.type === 'text')).toBe(true);
      expect(all.filter(item => Object.hasOwn(item, 'classes'))).toEqual([primitives[0]]);
    }
    for (const value of [[], undefined]) expect(drawPath({ ...line, class: value })[0]).not.toHaveProperty('classes');
  });

  it('严格路径定义看不到 class，宿主与边界标签在布局和发射阶段都使用实例类', () => {
    const primitives = drawPath({ type: 'path', kind: 'badge', class: ['a', 'tag', 'a'] });
    expect(primitives[0]).toMatchObject({ type: 'rect', classes: ['a', 'tag'] });
    const labels = flatten(primitives).filter(primitive => primitive.type === 'text');
    expect(labels).toHaveLength(2);
    for (const label of labels) {
      expect(label).toMatchObject({ fontSize: 22, fill: '#123456' });
      expect(label).not.toHaveProperty('classes');
    }
  });
});

describe('自定义路径描边来源', () => {
  it.each<{
    source: string;
    global?: IRPathStyle;
    local?: IRPathStyle;
    zone?: IRPathStyle;
    own?: IRPathStyle;
    inline?: IRPathStyle;
    enabled: boolean;
  }>([
    { source: '内置', enabled: false },
    { source: '主题线宽', global: { strokeWidth: 4 }, enabled: false },
    { source: '作用域线宽', local: { strokeWidth: 4 }, enabled: false },
    { source: '作用域类线宽', zone: { strokeWidth: 4 }, enabled: false },
    { source: '路径类线宽', own: { strokeWidth: '$stroke.thick' }, enabled: true },
    { source: '行内线宽', inline: { strokeWidth: 4 }, enabled: true },
    { source: '主题描边', global: { stroke: 'red' }, enabled: true },
    { source: '作用域描边', local: { stroke: 'red' }, enabled: true },
    { source: '作用域类描边', zone: { stroke: 'red' }, enabled: true },
    { source: '路径类描边', own: { stroke: 'red' }, enabled: true },
    { source: '行内描边', inline: { stroke: 'red' }, enabled: true },
    { source: '路径类禁用', own: { stroke: 'none' }, inline: { strokeWidth: 5 }, enabled: false },
    { source: '继承禁用', zone: { stroke: 'none' }, own: { strokeWidth: 5 }, enabled: false },
    { source: '行内禁用', own: { stroke: 'red' }, inline: { stroke: 'none' }, enabled: false },
  ])('$source 决定描边意图', ({ global, local, zone, own, inline, enabled }) => {
    const current = resolveTheme({
      defaults: { path: { style: global } },
      classes: {
        zone: { path: { style: zone } },
        own: { path: { style: own } },
      },
    });
    const inherited = resolveScopeInheritance(
      { class: 'zone', defaults: { path: { style: local } } },
      createRootScopeInheritance(current),
    );
    const result = resolveStyledPath({ type: 'path', kind: 'badge', class: ['own', 'tag'], style: inline }, inherited);
    expect(result.canonicalPath.isStrokeEnabled).toBe(enabled);
    expect(result.definitionPath).not.toHaveProperty('class');
  });
});
