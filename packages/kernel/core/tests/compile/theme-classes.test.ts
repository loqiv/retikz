import { describe, expect, it } from 'vitest';

import {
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
  fallbackMeasurer,
  resolveArrowRegistry,
  resolveBoundaryRegistry,
  resolveClipRegistry,
  resolveMarkRegistry,
  resolveNode,
  resolvePath,
  resolvePatternRegistry,
  resolveScope,
  resolveScopeInheritance,
  resolveShapeRegistry,
  resolveTheme,
} from '../../src';
import type { CanonicalScopeInheritance, IRNode, IRPath, PathCompileContext, ScenePrimitive } from '../../src';

const arrowRegistry = resolveArrowRegistry();
const registries = {
  arrowRegistry,
  markRegistry: resolveMarkRegistry(undefined, arrowRegistry),
  patternRegistry: resolvePatternRegistry(),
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

const resolveStyledPath = (path: IRPath, inheritance: CanonicalScopeInheritance = scope.inheritance) =>
  resolvePath(path, {
    ...registries,
    theme: inheritance.theme,
    scopeDefaults: inheritance.defaults,
    round,
    irPath,
    isInlineMathEnabled: false,
    warn: () => {},
  });

const line: IRPath = {
  type: 'path',
  id: 'line',
  children: [
    { type: 'step', kind: 'move', to: [0, 0] },
    { type: 'step', kind: 'line', to: [200, 0] },
  ],
};

const drawPath = (path: IRPath) => {
  const paints = createPaintRegistry(round);
  const context: PathCompileContext = {
    scopeChain: [],
    round,
    measureText: fallbackMeasurer,
    boundaryStore: createBoundaryStore(),
    targetResolver: createPathTargetResolver(() => positionContext),
    resolveTransform: composeScopeTransform,
    registerPaint: paints.register,
    onWarn: () => {},
  };
  const output = compilePath(resolveStyledPath(path), context);
  return output.emit.overall!.primitives;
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
    const path: IRPath = {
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
      expect(all.find(item => item.type === 'text')).toMatchObject({ fontSize: 22, fill: '#123456' });
      expect(all.filter(item => Object.hasOwn(item, 'classes'))).toEqual([primitives[0]]);
    }
    for (const value of [[], undefined]) expect(drawPath({ ...line, class: value })[0]).not.toHaveProperty('classes');
  });
});
