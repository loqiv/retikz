import { describe, expect, it } from 'vitest';

import { IdClockStore } from '../../src/_animation';

describe('IdClockStore（逐 ID 虚拟时钟状态存储）', () => {
  it('restart 归零、pause 定格、play 续播、stop 标记', () => {
    const store = new IdClockStore();
    store.restart('a', 1000);

    expect(store.timeFor('a', 1000)).toBe(0);
    expect(store.timeFor('a', 1200)).toBe(200);

    store.pause('a', 1200);

    expect(store.timeFor('a', 9999)).toBe(200);
    expect(store.isPaused('a')).toBe(true);

    store.play('a', 1300);

    expect(store.timeFor('a', 1300)).toBe(200);
    expect(store.isPaused('a')).toBe(false);

    store.stop('a');

    expect(store.isStopped('a')).toBe(true);
  });

  it('isActive 与 hasActive：默认 false，pause 时不视为运行中 active，stop 后清除', () => {
    const store = new IdClockStore();

    expect(store.isActive('a')).toBe(false);
    expect(store.hasActive()).toBe(false);
    expect(store.timeFor('b', 500)).toBe(500);

    store.play('a', 0);

    expect(store.isActive('a')).toBe(true);
    expect(store.hasActive()).toBe(true);

    store.pause('a', 100);

    expect(store.isActive('a')).toBe(true);
    expect(store.hasActive()).toBe(false);

    store.play('a', 200);

    expect(store.hasActive()).toBe(true);

    store.stop('a');

    expect(store.isActive('a')).toBe(false);
    expect(store.hasActive()).toBe(false);
  });

  it('restartTimeline 保留激活与暂停态并重置有效时间为 0', () => {
    const store = new IdClockStore();
    store.restart('token-1', 100);
    store.pause('token-1', 150);

    expect(store.timeFor('token-1', 999)).toBe(50);
    expect(store.isActive('token-1')).toBe(true);

    store.restartTimeline('token-1', 200);

    expect(store.timeFor('token-1', 999)).toBe(0);
    expect(store.isActive('token-1')).toBe(true);
  });

  it('remove 清除旧状态，capture / restore 可回滚完整状态存储', () => {
    const store = new IdClockStore();
    store.restart('stable', 10);
    store.stop('removed');
    const snapshot = store.capture();
    store.remove('removed');

    expect(store.isStopped('removed')).toBe(false);

    store.restartTimeline('stable', 40);
    store.restore(snapshot);

    expect(store.timeFor('stable', 50)).toBe(40);
    expect(store.isStopped('removed')).toBe(true);
  });

  it('pause 保持已停止 ID 的静止态，并按触发器保留局部暂停时间', () => {
    const store = new IdClockStore();
    store.stop('stopped');
    store.pause('stopped', 500);
    expect(store.isStopped('stopped')).toBe(true);

    store.activateTrigger('evt', 'event:click', 500);
    expect(store.timeForTrigger('evt', 'event:click', 620)).toBe(120);

    store.pause('evt', 620);
    expect(store.timeForTrigger('evt', 'event:click', 900)).toBe(120);

    store.play('evt', 900);
    expect(store.timeForTrigger('evt', 'event:click', 950)).toBe(170);
  });
});
