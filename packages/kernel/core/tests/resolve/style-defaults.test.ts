import { describe, expect, it } from 'vitest';

import { getDefaultCoreThemeTokens } from '../../src/providers/theme';
import {
  mergeGraphicStyle,
  mergeNodeStyle,
  mergePathStyle,
  resolveDashPattern,
  resolveDropShadow,
  mergeScopeDefaults,
} from '../../src/resolve/style';
import type { IRPathBase, IRScopeDefaults } from '../../src/schemas';
import { NodeSchema, PathLabelSchema, PathSchema } from '../../src/schemas';

const pathOf = (properties: Partial<IRPathBase> = {}): IRPathBase =>
  PathSchema.parse({
    type: 'path',
    children: [
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'line', to: [20, 0] },
    ],
    ...properties,
  });

describe('Scope 有效默认值', () => {
  it('按层合并共同样式与通道样式，节点主色不再覆写显式/默认通道字段', () => {
    const parent = mergeScopeDefaults({
      style: { color: 'red' },
      node: { style: { stroke: 'blue', opacity: 0.8 } },
      path: { style: { stroke: 'blue' } },
    });
    const child = mergeScopeDefaults(
      {
        style: { stroke: 'green', opacity: 0 },
        node: { style: { stroke: undefined } },
      },
      parent,
    );
    const node = mergeNodeStyle({ type: 'node', position: [0, 0], style: { color: 'gold' } }, child);
    expect(node.style).toMatchObject({ color: 'gold', stroke: 'green', opacity: { overall: 0 } });
    expect(node.style?.fill).toBeUndefined();
    expect(node.style?.textColor).toBeUndefined();
    expect(mergePathStyle(pathOf(), child).style?.stroke).toBe('green');
    expect(mergeNodeStyle({ type: 'node', position: [0, 0] }, parent).style).toMatchObject({
      color: 'red',
      stroke: 'blue',
      opacity: { overall: 0.8 },
    });
  });

  it('子层 reset 和元素箭头主色不污染兄弟使用的配置，显式箭头默认色不被路径主色覆盖', () => {
    const parent = mergeScopeDefaults({
      style: { color: 'red' },
      node: { style: { fill: 'blue' }, label: { textColor: 'orange' } },
      path: { label: { textColor: 'orange' }, arrow: { color: 'purple', end: { color: 'green', scale: 2 } } },
    });
    const child = mergeScopeDefaults({ reset: ['node', 'path'], path: { arrow: {} } }, parent);
    expect(mergeNodeStyle({ type: 'node', position: [0, 0] }, child).style).toEqual({});
    expect(child.node?.label).toBeUndefined();
    expect(child.path?.label).toBeUndefined();
    expect(child.path?.arrow).toEqual({});
    const arrow = { end: {} };
    expect(mergePathStyle(pathOf({ style: { color: 'gold' }, arrow }), parent).arrow?.end).toMatchObject({
      color: 'green',
      scale: 2,
    });
    expect(mergePathStyle(pathOf({ arrow }), parent).arrow?.end).toMatchObject({ color: 'green', scale: 2 });
    const uncoloredArrowParent = mergeScopeDefaults({
      style: { color: 'red' },
      path: { arrow: { end: { scale: 2 } } },
    });
    expect(mergePathStyle(pathOf({ style: { color: 'gold' }, arrow }), uncoloredArrowParent).arrow?.end).toEqual({
      scale: 2,
    });
    expect(parent.path?.arrow).toEqual({ color: 'purple', end: { color: 'green', scale: 2 } });
    expect(mergeNodeStyle({ type: 'node', position: [0, 0] }, parent).style?.fill).toBe('blue');
  });

  it.each<{ reset: IRScopeDefaults['reset']; keepNode: boolean; keepPath: boolean }>([
    { reset: ['node'], keepNode: false, keepPath: true },
    { reset: ['path'], keepNode: true, keepPath: false },
    { reset: true, keepNode: false, keepPath: false },
    { reset: [], keepNode: true, keepPath: true },
    { reset: false, keepNode: true, keepPath: true },
    { reset: undefined, keepNode: true, keepPath: true },
  ])('按 reset=$reset 决定节点和路径是否继承父级默认值', ({ reset, keepNode, keepPath }) => {
    const parent = mergeScopeDefaults({ style: { color: 'red' } });
    const child = mergeScopeDefaults({ reset }, parent);

    expect(child.node).toEqual(keepNode ? parent.node : undefined);
    expect(child.path).toEqual(keepPath ? parent.path : undefined);
  });

  it('将范围主颜色作为独立 color 字段传播到节点和路径通道', () => {
    const frame = mergeScopeDefaults({ style: { color: 'red' } });
    const node = NodeSchema.parse({ type: 'node', position: [0, 0] });

    const mergedNode = mergeNodeStyle(node, frame);
    expect(mergedNode).toMatchObject({
      style: { color: 'red' },
    });
    expect(mergedNode.style?.fill).toBeUndefined();
    expect(mergedNode.style?.stroke).toBeUndefined();
    expect(mergedNode.style?.textColor).toBeUndefined();
    expect(mergePathStyle(pathOf(), frame)).toMatchObject({
      style: { color: 'red' },
    });
  });

  it('按每个字段优先级应用标签字体字段', () => {
    const frame = mergeScopeDefaults({
      node: { label: { font: { family: 'default', size: 20, weight: 'bold' } } },
      path: { label: { font: { family: 'default', size: 20, weight: 'bold' } } },
    });
    const label = PathLabelSchema.parse({ text: 'x', font: { family: 'label', size: 10 } });
    const resolved = mergePathStyle(pathOf({ label }), frame);

    expect(resolved.label).toMatchObject({
      font: { family: 'label', size: 10, weight: 'bold' },
    });
  });

  it('在共享默认值后应用箭头开始和结束覆盖', () => {
    const frame = mergeScopeDefaults({
      path: {
        arrow: {
          shape: 'stealth',
          scale: 2,
          start: { shape: 'triangle' },
          end: { shape: 'circle' },
        },
      },
    });
    const resolved = mergePathStyle(
      pathOf({
        arrow: { start: {}, end: { scale: 3 } },
      }),
      frame,
    );

    expect(resolved.arrow?.start).toMatchObject({ shape: 'triangle', scale: 2 });
    expect(resolved.arrow?.end).toMatchObject({ shape: 'circle', scale: 3 });
  });
});

describe('resolveDashPattern', () => {
  it('在虚线和点线预设之前使用显式虚线图案', () => {
    expect(resolveDashPattern([0, 2], true, true)).toEqual([0, 2]);
  });

  it('在点之前使用破折号，并保留显式的错误选择器', () => {
    expect(resolveDashPattern(undefined, true, true)).toEqual([4, 2]);
    expect(resolveDashPattern(undefined, false, true)).toEqual([1, 2]);
    expect(resolveDashPattern(undefined, false, false)).toBeUndefined();
  });
});

describe('resolveDropShadow', () => {
  const defaultShadows = getDefaultCoreThemeTokens('light').shadow;

  it('将预设字符串和预设对象扩展为相同的规范阴影', () => {
    expect(resolveDropShadow('$shadow.md')).toEqual(defaultShadows.md);
    expect(resolveDropShadow({ preset: '$shadow.md' })).toEqual(defaultShadows.md);
  });

  it('在预设后应用显式字段，同时保留虚假值', () => {
    const sm = defaultShadows.sm!;
    expect(resolveDropShadow({ preset: '$shadow.sm', offsetY: 0, blur: 0, opacity: 0 })).toEqual({
      offsetX: sm.offsetX,
      offsetY: 0,
      blur: 0,
      color: sm.color,
      opacity: 0,
    });
  });

  it('为显式偏移提供默认颜色，并保持省略或不缺失', () => {
    expect(resolveDropShadow({ offsetX: 0, offsetY: 0 })).toEqual({
      offsetX: 0,
      offsetY: 0,
      color: 'rgba(0,0,0,0.5)',
    });
    expect(resolveDropShadow(undefined)).toBeUndefined();
    expect(resolveDropShadow('none')).toBeUndefined();
  });
});

describe('路径主色的延迟消费', () => {
  it.each([
    ['cascade-only', undefined, { style: { color: 'gold' } }, 'gold'],
    ['pathDefault-only', undefined, { path: { style: { color: 'purple' } } }, 'purple'],
    [
      'instance override',
      { color: 'teal' },
      { style: { color: 'gold' }, path: { style: { color: 'purple' } } },
      'teal',
    ],
  ] as const)('保持 %s 颜色有效，直到所选路径消费它', (_, style, defaults, color) => {
    const resolved = mergePathStyle(
      { type: 'path', kind: 'custom', children: [], style },
      mergeScopeDefaults(defaults),
    );
    expect(resolved.style?.color).toBe(color);
    expect(resolved.style?.stroke).toBeUndefined();
  });

  it('mergeGraphicStyle 返回类型将 opacity 收窄为分通道对象，同时保留其他字段泛型', () => {
    const scalar = mergeGraphicStyle({ opacity: 0.5, stroke: 'red' });
    expect(scalar).toEqual({ opacity: { overall: 0.5 }, stroke: 'red' });
    expect(scalar.opacity?.overall).toBe(0.5);
    expect(scalar.stroke).toBe('red');

    const zero = mergeGraphicStyle({ opacity: 0 });
    expect(zero).toEqual({ opacity: { overall: 0 } });

    const channels = mergeGraphicStyle({ opacity: { fill: 0.4 } }, { opacity: { stroke: 0.8 } });
    expect(channels).toEqual({ opacity: { fill: 0.4, stroke: 0.8 } });

    const empty = mergeGraphicStyle(undefined, {});
    expect(empty).toEqual({});
    expect(empty.opacity).toBeUndefined();

    const indexed = mergeGraphicStyle<Record<string, number>>({ opacity: 0.5, weight: 2 });
    expect(indexed.opacity).toEqual({ overall: 0.5 });
  });
});
