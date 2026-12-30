import type { IRChild, IRScene } from '@retikz/core';
import { CompositeBaseSchema, createCompositeInputBindings, defineComposite } from '@retikz/core';
import { pathClipDefinition } from '@retikz/extension';
import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import { composeSingleChild, layoutSingleChild } from '../../src/_shared/child';
import {
  arrayDefinition,
  chainDefinition,
  mapDefinition,
  matrixDefinition,
  queueDefinition,
  stackDefinition,
  treeDefinition,
} from '../../src/collection';
import { createDataCell } from '../../src/collection/_cell/data';
import { createOperationArrow } from '../../src/collection/_cell/operation-arrow';
import { resolveCell } from '../../src/collection/_cell/resolve';
import { resolveStack } from '../../src/collection/stack/resolve';
import { compileTestResult } from '../helpers/compilation';
import { compileMeasured } from '../helpers/compile-measured';
import { sceneNodeBounds } from '../helpers/scene-geometry';
import { leafPrimitives, textsOf } from '../helpers/scene-primitives';

const nested: Array<IRChild> = [
  { namespace: 'standard', type: 'array', items: ['A'] },
  { namespace: 'standard', type: 'map', entries: [{ key: 'K', value: 'V' }] },
  { namespace: 'standard', type: 'matrix', items: [['A']] },
  { namespace: 'standard', type: 'chain', items: ['A'] },
  { namespace: 'standard', type: 'tree', root: 'A' },
];

describe('集合共享单元格、操作箭头与 runtimeInput 透传契约', () => {
  it('嵌套集合默认没有外层填充与内边距，保留原始内容与源对象不可变', () => {
    for (const content of nested) {
      const source = { content };
      const before = JSON.stringify(source);
      const cell = resolveCell(source, {});
      expect(cell.style.fill).toBe('none');
      expect(cell.layout.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(cell.content).toBe(content);
      expect(JSON.stringify(source)).toBe(before);
    }
  });

  it('文本、空格与非集合绘图内容保留原默认样式，整体/角色/单格配置依次覆盖', () => {
    for (const content of [
      'A',
      undefined,
      { type: 'node', position: [0, 0], text: 'A' } satisfies IRChild,
      { namespace: 'other', type: 'array' } satisfies IRChild,
    ]) {
      const cell = resolveCell({ content }, {});
      expect(cell.style.fill).toBe('currentColor');
      expect(cell.layout.padding).toEqual({ top: 8, right: 8, bottom: 8, left: 8 });
    }

    const content = nested[nested.length - 1];
    const overall = { overallStyle: { fill: 'red' as const }, overallLayout: { padding: 6 } };
    const role = { ...overall, roleStyle: { fill: 'blue' as const }, roleLayout: { padding: 4 } };
    expect(resolveCell({ content }, overall)).toMatchObject({
      style: { fill: 'red' },
      layout: { padding: { left: 6 } },
    });
    expect(resolveCell({ content }, role)).toMatchObject({ style: { fill: 'blue' }, layout: { padding: { left: 4 } } });
    expect(resolveCell({ content, style: { fill: 'green' }, layout: { padding: 2 } }, role)).toMatchObject({
      style: { fill: 'green' },
      layout: { padding: { left: 2 } },
    });
    expect(resolveCell({ content, layout: { padding: 3 } }, {}).style.fill).toBe('none');
    expect(resolveCell({ content, style: { fill: 'red' } }, {}).layout.padding.left).toBe(0);
  });

  it('JSON 展开与手动嵌套采用同一默认值，未展开数据仍作为普通文本', () => {
    for (const value of [[1, 2], { key: 2 }]) {
      const expanded = createDataCell(value, true);
      expect(resolveCell(expanded, {}).style.fill).toBe('none');
      expect(resolveCell(expanded, {}).layout.padding.left).toBe(0);
      const collapsed = resolveCell(createDataCell(value, false), {});
      expect(collapsed.style.fill).toBe('currentColor');
      expect(collapsed.layout.padding.left).toBe(8);
    }
  });

  it('嵌套集合的外层 Cell 保留身份，默认尺寸与子集合一致，显式 padding 扩大外层', () => {
    const compile = (content: IRChild, padding?: number) =>
      compileTestResult(
        {
          type: 'scene',
          version: 1,
          children: [
            {
              namespace: 'standard',
              type: 'chain',
              items: [
                { kind: 'cell', id: 'outer', content, ...(padding === undefined ? {} : { layout: { padding } }) },
              ],
            },
          ],
        },
        {
          composites: [arrayDefinition, mapDefinition, matrixDefinition, chainDefinition, treeDefinition],
          clips: [pathClipDefinition],
          padding: 0,
        },
      );

    for (const content of nested) {
      const child = { ...content, id: 'inner' };
      const result = compile(child);
      const outer = sceneNodeBounds(result.scene, 'outer');
      const standalone = compileMeasured(child, {
        composites: [arrayDefinition, mapDefinition, matrixDefinition, chainDefinition, treeDefinition],
        clips: [pathClipDefinition],
        padding: 0,
      });
      expect(outer.width).toBeCloseTo(standalone.allocationBounds.width);
      expect(outer.height).toBeCloseTo(standalone.allocationBounds.height);
      const padded = sceneNodeBounds(compile(child, 5).scene, 'outer');
      expect(padded.width).toBeCloseTo(outer.width + 10);
      expect(padded.height).toBeCloseTo(outer.height + 10);
    }
  });

  it('Stack 与操作箭头共享描边默认且保留零描边宽度与零间距', () => {
    const stack = resolveStack({
      namespace: 'standard',
      type: 'stack',
      items: [],
      border: { style: { strokeWidth: 0 } },
      layout: { gap: 0 },
    });
    expect(stack.border?.style).toMatchObject({ stroke: 'currentColor', strokeWidth: 0, fill: 'none' });
    expect(stack.layout).toEqual({ direction: 'up', reverseArrows: false, gap: 0 });
    expect(
      createOperationArrow({ style: { strokeWidth: 0 } }, [
        [0, 0],
        [1, 0],
      ]).style,
    ).toMatchObject({ stroke: 'currentColor', strokeWidth: 0, fill: 'none' });
  });

  it.each(['queue', 'stack'] as const)('%s 共享操作箭头的空集合抑制、默认关闭、独立禁用与布尔简写语义', type => {
    const options = { composites: [queueDefinition, stackDefinition], clips: [pathClipDefinition], padding: 0 };
    const compile = (child: IRChild) => compileMeasured(child, options);
    const source = { namespace: 'standard', type, items: ['A', 'B'] } as const;

    const plain = compile(source);
    expect(plain.scene).toEqual(compile({ ...source, arrow: { input: false, output: false } }).scene);
    expect(plain.scene).toEqual(compile({ ...source, arrow: false }).scene);
    expect(plain.scene).toEqual(compile({ ...source, arrow: {} }).scene);
    expect(leafPrimitives(plain.scene.primitives).some(p => p.type === 'path' && p.arrowEnd !== undefined)).toBe(false);

    expect(compile({ ...source, arrow: true }).scene).toEqual(
      compile({ ...source, arrow: { input: true, output: true } }).scene,
    );
    for (const arrow of [{ input: true }, { output: true }] as const) {
      const result = compile({ ...source, arrow });
      expect(
        leafPrimitives(result.scene.primitives).filter(p => p.type === 'path' && p.arrowEnd !== undefined),
      ).toHaveLength(1);
      expect(result.allocationBounds).toEqual(plain.allocationBounds);
    }

    // 空集合抑制全部箭头
    expect(compile({ namespace: 'standard', type, items: [], arrow: true }).scene).toEqual(
      compile({ namespace: 'standard', type, items: [], arrow: false }).scene,
    );

    const styled = {
      namespace: 'standard',
      type,
      items: [{}],
      arrow: {
        input: { style: { stroke: 'blue', dashPattern: [3, 2] }, arrowDetail: { shape: 'openStealth' } },
        output: { style: { stroke: 'red' }, arrowDetail: { shape: 'normal' } },
      },
    } as const;
    for (const [incoming, outgoing] of [
      [false, styled.arrow.output],
      [styled.arrow.input, false],
      [styled.arrow.input, styled.arrow.output],
    ] as const) {
      const paths = leafPrimitives(
        compile({ ...styled, arrow: { input: incoming, output: outgoing } }).scene.primitives,
      ).filter(p => p.type === 'path');
      expect(paths.some(p => p.stroke === 'blue')).toBe(incoming !== false);
      expect(paths.some(p => p.stroke === 'red')).toBe(outgoing !== false);
    }
  });

  it('六类显式单元格集合按作者路径传递 runtimeInput 并在测量与回放中继承文字样式', () => {
    const leaf = defineComposite({
      namespace: 'fixture',
      type: 'leaf',
      schema: CompositeBaseSchema.extend({ namespace: literal('fixture'), type: literal('leaf') }),
      prepare: (_, ctx) => ctx.getOrCreateChild('content', () => ({ type: 'node', text: String(ctx.runtimeInput) })),
      layout: layoutSingleChild,
      compose: composeSingleChild,
    });
    const cell = { content: { namespace: 'fixture', type: 'leaf' } };
    const common = { namespace: 'standard', defaultCell: { style: { textColor: 'red' } } };
    const rowSlots = [
      ['items', 0],
      ['items', 1],
    ];
    const cases = [
      ...['array', 'stack', 'queue'].map(type => ({ node: { ...common, type, items: [cell, cell] }, slots: rowSlots })),
      {
        node: { ...common, type: 'map', entries: [{ key: cell, value: cell }] },
        slots: [
          ['entries', 0, 'key'],
          ['entries', 0, 'value'],
        ],
      },
      {
        node: { ...common, type: 'matrix', items: [[cell, cell]] },
        slots: [
          ['items', 0, 0],
          ['items', 0, 1],
        ],
      },
      {
        node: {
          ...common,
          type: 'chain',
          items: [
            'start',
            {
              kind: 'parallel',
              branches: [{ items: [{ kind: 'cell', ...cell }] }, { items: [{ kind: 'cell', ...cell }] }],
            },
            'end',
          ],
        },
        slots: [0, 1].map(branch => ['items', 1, 'branches', branch, 'items', 0]),
      },
    ];

    const source: IRScene = {
      version: 1,
      type: 'scene',
      children: cases.map(entry => entry.node),
    };
    const bindings = cases.flatMap(({ slots }, index) =>
      slots.map((slot, column) => ({
        path: ['children', index, ...slot, 'content'],
        input: `prepared-${index}-${column}`,
      })),
    );
    const result = compileTestResult(source, {
      composites: [
        leaf,
        arrayDefinition,
        stackDefinition,
        queueDefinition,
        mapDefinition,
        matrixDefinition,
        chainDefinition,
      ],
      clips: [pathClipDefinition],
      compositeInputs: createCompositeInputBindings(source, bindings),
    });
    const renderedTexts = textsOf(result.scene.primitives);
    const lines = renderedTexts.flatMap(item => item.lines.map(line => line.text));
    for (const binding of bindings) expect(lines).toContain(binding.input);
    expect(renderedTexts.some(item => item.fill === 'red')).toBe(true);
  });
});
