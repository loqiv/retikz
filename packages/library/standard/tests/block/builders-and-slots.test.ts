import type { PropertyPath } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';

import { createBlockBuilders, mapBlockChildren } from '../../src/block';

describe('createBlockBuilders 与 mapBlockChildren', () => {
  it('createBlockBuilders 为全部基础部件与预设分区补齐 type、默认标题与字段方向，并允许显式覆盖标题', () => {
    const builders = createBlockBuilders<string, unknown>(part => ({ wrapped: true, part }));

    expect(builders.block({ id: 'b', children: ['c1'] })).toEqual({
      wrapped: true,
      part: { type: 'block', id: 'b', children: ['c1'] },
    });
    expect(builders.blockInputSection()).toEqual({
      wrapped: true,
      part: { type: 'blockSection', title: 'Input' },
    });
    expect(builders.blockOutputSection({ title: 'Custom' })).toEqual({
      wrapped: true,
      part: { type: 'blockSection', title: 'Custom' },
    });
    expect(builders.blockPropertySection()).toEqual({
      wrapped: true,
      part: { type: 'blockSection', title: 'Property' },
    });
    expect(builders.blockMethodSection()).toEqual({
      wrapped: true,
      part: { type: 'blockSection', title: 'Method', fieldDirection: 'column' },
    });
    expect(builders.blockConstructorSection({ fieldDirection: 'row' })).toEqual({
      wrapped: true,
      part: { type: 'blockSection', title: 'Constructor', fieldDirection: 'row' },
    });
  });

  it('mapBlockChildren 仅映射非字符串槽位并传递精确相对 PropertyPath，叶子部件原样返回', () => {
    const visited: Array<{ child: string; path: PropertyPath }> = [];
    const map = (child: string, path: PropertyPath): string => {
      visited.push({ child, path });
      return `mapped:${child}`;
    };

    const title = { type: 'blockTitle' as const, text: 'Title' };
    const description = { type: 'blockDescription' as const, text: 'Desc' };
    const field = { type: 'blockField' as const, value: 'Val' };
    expect(mapBlockChildren(title, map)).toBe(title);
    expect(mapBlockChildren(description, map)).toBe(description);
    expect(mapBlockChildren(field, map)).toBe(field);
    expect(visited).toEqual([]);

    const header = mapBlockChildren(
      { type: 'blockHeader', prefix: 'p', suffix: undefined, children: ['h1', 'h2'] },
      map,
    );
    expect(header).toEqual({
      type: 'blockHeader',
      prefix: 'mapped:p',
      children: ['mapped:h1', 'mapped:h2'],
    });

    const sectionWithStringSummary = mapBlockChildren(
      { type: 'blockSection', title: 'S', summary: 'plain text', children: ['s1'] },
      map,
    );
    expect(sectionWithStringSummary).toEqual({
      type: 'blockSection',
      title: 'S',
      summary: 'plain text',
      children: ['mapped:s1'],
    });

    const sectionWithChildSummary = mapBlockChildren(
      { type: 'blockSection', summary: 'badge-child', children: ['s2'] },
      map,
    );
    // 字符串 summary 保持字符串，只有非字符串对象才进入 map
    expect(sectionWithChildSummary).toEqual({
      type: 'blockSection',
      summary: 'badge-child',
      children: ['mapped:s2'],
    });

    const objectMapped = mapBlockChildren<{ kind: string }, { mapped: string }>(
      { type: 'blockSection', summary: { kind: 'chip' }, children: [{ kind: 'row' }] },
      (child, path) => {
        visited.push({ child: child.kind, path });
        return { mapped: child.kind };
      },
    );
    expect(objectMapped).toEqual({
      type: 'blockSection',
      summary: { mapped: 'chip' },
      children: [{ mapped: 'row' }],
    });
    expect(visited).toEqual([
      { child: 'p', path: ['prefix'] },
      { child: 'h1', path: ['children', 0] },
      { child: 'h2', path: ['children', 1] },
      { child: 's1', path: ['children', 0] },
      { child: 's2', path: ['children', 0] },
      { child: 'chip', path: ['summary'] },
      { child: 'row', path: ['children', 0] },
    ]);
  });
});
