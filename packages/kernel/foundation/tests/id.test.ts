import { describe, expect, it } from 'vitest';

import { createIdAllocator, resolveUniqueId } from '../src';

describe('ID 分配器', () => {
  it('连续分配不重复编号，前缀原样保留', () => {
    const ids = createIdAllocator('tree/scope');
    expect([ids.next(), ids.next(), ids.next()]).toEqual(['tree/scope-0', 'tree/scope-1', 'tree/scope-2']);
  });

  it('实例独立计数，不隐式保证跨实例唯一性', () => {
    const first = createIdAllocator('');
    const second = createIdAllocator('');
    expect(first.next()).toBe('-0');
    expect(first.next()).toBe('-1');
    expect(second.next()).toBe('-0');
    expect(createIdAllocator('other').next()).toBe('other-0');
  });
});

describe('ID 冲突避让', () => {
  it('原样保留未占用的候选值，不解析已有后缀', () => {
    const occupied = new Set(['foo', 'foo:1']);
    expect(resolveUniqueId('', occupied)).toBe('');
    expect(resolveUniqueId(' foo ', occupied)).toBe(' foo ');
    expect(resolveUniqueId('foo:1', occupied)).toBe('foo:1:1');
  });

  it('选取首个空闲编号，只有调用方登记后才会跳过该编号', () => {
    const occupied = new Set(['foo', 'foo:1', 'foo:3']);
    const id = resolveUniqueId('foo', occupied);
    expect(id).toBe('foo:2');
    expect(resolveUniqueId('foo', occupied)).toBe(id);
    expect([...occupied]).toEqual(['foo', 'foo:1', 'foo:3']);
    occupied.add(id);
    expect(resolveUniqueId('foo', occupied)).toBe('foo:4');
  });
});
