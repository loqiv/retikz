import type { InputPath } from '@retikz/vanilla';
import { normalizeScene, RetikzVanillaErrorCode } from '@retikz/vanilla';
import { describe, expect, it } from 'vitest';

describe('K32：Vanilla 无步骤自定义 Path 作者输入归一化', () => {
  it('自定义 kind 无步骤路径支持 authoring 元数据记录与方向箭头简写并省略 children', () => {
    const result = normalizeScene({
      type: 'scene',
      children: [
        {
          type: 'path',
          kind: 'custom-curve',
          kindOptions: { span: 12 },
          arrow: '->',
          authoring: { line: 42 },
        },
      ],
    });

    expect(result.ir.children[0]).toEqual({
      type: 'path',
      kind: 'custom-curve',
      kindOptions: { span: 12 },
      arrow: { end: {} },
    });
    expect('children' in result.ir.children[0]).toBe(false);
    expect('authoring' in result.ir.children[0]).toBe(false);
    expect(result.authoringSites).toEqual([
      { kind: 'path', type: 'path', sourcePath: 'children[0].path', authoring: { line: 42 } },
    ]);
  });

  it('内置 stroke 路径同时省略 children 与 way 时在归一化阶段快速失败', () => {
    expect(() => normalizeScene({ type: 'scene', children: [{ type: 'path' } as unknown as InputPath] })).toThrow(
      expect.objectContaining({ code: RetikzVanillaErrorCode.Normalize }),
    );
    expect(() =>
      normalizeScene({ type: 'scene', children: [{ type: 'path', kind: 'stroke' } as unknown as InputPath] }),
    ).toThrow(expect.objectContaining({ code: RetikzVanillaErrorCode.Normalize }));
  });
});
