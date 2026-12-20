import { describe, expect, it } from 'vitest';

import type { DataRecord } from '../../src';
import {
  attachSourceIndex,
  attachSourceIndices,
  copyRowWithoutSourceIndices,
  readSourceIndex,
  readSourceIndices,
  RetikzDataError,
  tagSourceIndex,
} from '../../src';
import { SOURCE_INDICES, withGroupProvenance } from '../../src/provenance';

describe('行级与组级来源标记', () => {
  it('attachSourceIndex / attachSourceIndices 受控写入溯源标记且不修改原行', () => {
    const raw: DataRecord = { value: 1 };
    const indexed = attachSourceIndex(raw, 3);
    expect(readSourceIndex(raw)).toBeUndefined();
    expect(readSourceIndex(indexed)).toBe(3);
    expect(readSourceIndices(indexed)).toBeUndefined();

    const grouped = attachSourceIndices(indexed, [1, 4]);
    expect(readSourceIndices(grouped)).toEqual([1, 4]);
    expect(readSourceIndex(grouped)).toBeUndefined();

    const reverted = attachSourceIndex(grouped, 0);
    expect(readSourceIndex(reverted)).toBe(0);
    expect(readSourceIndices(reverted)).toBeUndefined();

    expect(() => attachSourceIndex(raw, -1)).toThrow(RetikzDataError);
    expect(() => attachSourceIndex(raw, 1.5)).toThrow(RetikzDataError);
    expect(() => attachSourceIndices(raw, [0, -2])).toThrow(RetikzDataError);
  });

  it('copyRowWithoutSourceIndices 同时清除单行与组级标记且不修改原行', () => {
    const single = attachSourceIndex({ value: 10 }, 2);
    const group = attachSourceIndices({ value: 20 }, [0, 1]);

    const cleanSingle = copyRowWithoutSourceIndices(single);
    const cleanGroup = copyRowWithoutSourceIndices(group);

    expect(cleanSingle).toEqual({ value: 10 });
    expect(readSourceIndex(cleanSingle)).toBeUndefined();
    expect(readSourceIndex(single)).toBe(2);

    expect(cleanGroup).toEqual({ value: 20 });
    expect(readSourceIndices(cleanGroup)).toBeUndefined();
    expect(readSourceIndices(group)).toEqual([0, 1]);
  });

  it('tagSourceIndex 保留已有单行或组级标记，仅为未标记行分配当前下标', () => {
    const existingSingle = attachSourceIndex({ value: 'a' }, 7);
    const existingGroup = attachSourceIndices({ value: 'b' }, [3, 5]);
    const untagged: DataRecord = { value: 'c' };

    const tagged = tagSourceIndex([existingSingle, existingGroup, untagged]);

    expect(readSourceIndex(tagged[0])).toBe(7);
    expect(readSourceIndex(tagged[1])).toBeUndefined();
    expect(readSourceIndices(tagged[1])).toEqual([3, 5]);
    expect(readSourceIndex(tagged[2])).toBe(2);
    expect(readSourceIndex(untagged)).toBeUndefined();
  });

  it('withGroupProvenance 展平超大规模嵌套来源组而不触发参数展开栈溢出', () => {
    const sourceIndices = Array.from({ length: 1_000_000 }, (_, index) => index);
    const grouped = withGroupProvenance({}, [{ [SOURCE_INDICES]: sourceIndices }]);
    const flattened = readSourceIndices(grouped);

    expect(flattened).toHaveLength(1_000_000);
    expect(flattened?.[0]).toBe(0);
    expect(flattened?.at(-1)).toBe(999_999);
  });
});
