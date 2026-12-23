import { describe, expect, it } from 'vitest';

import { LinkMarkSchema } from '../../src/schemas';

const coordinate = { x: { value: 0 }, y: { value: 1 } };
const reference = { mark: 'nodes', key: { field: 'source' } };

describe('标记目标端点', () => {
  it.each([coordinate, reference])('往返完整端点输入', from => {
    const mark = LinkMarkSchema.parse({ type: 'link', encodings: { from, to: reference }, properties: {} });
    expect(mark.properties?.connection).toBeUndefined();
    expect(LinkMarkSchema.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
  });

  it.each([
    { mark: 'nodes' },
    { key: { value: 'a' } },
    { ...reference, ...coordinate },
    { mark: 'nodes', key: { field: 'source', value: 'a' } },
    { mark: 'nodes', key: { edge: 'start' } },
    { ...reference, boundary: true },
  ])('拒绝不完整或不明确的外部目标', from => {
    expect(LinkMarkSchema.safeParse({ type: 'link', encodings: { from, to: coordinate } }).success).toBe(false);
  });
});
