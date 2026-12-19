import { describe, expect, it } from 'vitest';

import type { DataRecord } from '../../src';
import { groupRowsByFields, linearSamplesOf } from '../../src/transform';

describe('变换共享助手', () => {
  it('按字段顺序分层分组并保留每层首次出现的键顺序，不修改输入行数组', () => {
    const rows: Array<DataRecord> = [
      { region: 'north', series: 'A', value: 1 },
      { region: 'south', series: 'A', value: 2 },
      { region: 'north', series: 'A', value: 3 },
      { region: 'north', series: 'B', value: 4 },
    ];

    const groups = groupRowsByFields(rows, ['region', 'series']);

    expect(groups.map(group => group.values)).toEqual([
      { region: 'north', series: 'A' },
      { region: 'north', series: 'B' },
      { region: 'south', series: 'A' },
    ]);
    expect(groups.map(group => group.rows.map(row => row.value))).toEqual([[1, 3], [4], [2]]);
    expect(groupRowsByFields(rows, ['series', 'region']).map(group => group.rows.map(row => row.value))).toEqual([
      [1, 3],
      [2],
      [4],
    ]);
    expect(rows.map(row => row.value)).toEqual([1, 2, 3, 4]);
    expect(groups[0].rows[0]).toBe(rows[0]);
  });

  it('在每层合并嵌套缺失键且区分数字与字符串键，省略字段时返回单个全局组', () => {
    const rows: Array<DataRecord> = [
      { team: { name: 'Z' }, item: null, category: 1, value: 1 },
      { team: { name: 'A' }, item: 'x', category: 1, value: 2 },
      { team: { name: 'Z' }, item: 'x', category: 1, value: 3 },
      { team: { name: 'Z' }, category: '1', value: 4 },
      { team: { name: 'Z' }, category: 1, value: 5 },
    ];
    const groups = groupRowsByFields(rows, ['team.name', 'item', 'category']);

    expect(groups.map(group => group.rows.map(row => row.value))).toEqual([[1, 5], [4], [3], [2]]);
    expect(groups[0].values).toEqual({ 'team.name': 'Z', item: null, category: 1 });
    expect(groups[1].values).toEqual({ 'team.name': 'Z', item: undefined, category: '1' });
    expect(groupRowsByFields([], ['team.name', 'item'])).toEqual([]);
    expect(groupRowsByFields(rows)).toEqual([{ rows, values: {} }]);
  });

  it('生成包含精确两端点的等距采样点', () => {
    expect(linearSamplesOf([0, 8], 5)).toEqual([0, 2, 4, 6, 8]);
    expect(linearSamplesOf([2, 10], 2)).toEqual([2, 10]);
  });
});
