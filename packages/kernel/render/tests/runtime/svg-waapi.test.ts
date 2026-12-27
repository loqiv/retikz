// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AnimationControls } from '../../src/_animation';
import { DisposableCleanupQueue } from '../../src/_runtime';
import { bindWaapiDescriptorHandle } from '../../src/svg/runtime/animation/waapi';
import { MutationJournal } from '../../src/svg/runtime/dom';
import { SvgIdIndex } from '../../src/svg/runtime/state';
import { SVG_NAMESPACE, bindWaapiDescriptors } from '../helpers/runtime-session';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('内置 SVG 渲染器：WAAPI 绑定与清理生命周期', () => {
  it('SVG WAAPI binding 的 cancel 失败时仍清理 listener 并只重试失败 animation', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'rotate',
          keyframes: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(90deg)' }],
          timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: { onEvent: 'click' },
        },
      ]),
    );
    let rejectCancel = true;
    const play = vi.fn();
    const cancel = vi.fn(() => {
      if (rejectCancel) {
        rejectCancel = false;
        throw new Error('animation cancel rejected');
      }
    });
    Object.defineProperty(target, 'animate', {
      value: () => ({ pause: vi.fn(), play, cancel, currentTime: 0, playState: 'running' }),
    });
    host.appendChild(target);
    const remove = vi.spyOn(target, 'removeEventListener');
    const controls = bindWaapiDescriptors(host);
    target.dispatchEvent(new MouseEvent('click'));

    expect(() => controls.dispose()).toThrow('animation cancel rejected');

    target.dispatchEvent(new MouseEvent('click'));

    expect(play).not.toHaveBeenCalled();

    expect(() => controls.dispose()).not.toThrow();
    expect(() => controls.dispose()).not.toThrow();
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(remove.mock.calls.filter(([type]) => type === 'click')).toHaveLength(1);
  });

  it('SVG event animation cancel 同步触发 dispose 后不再重新 play', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'opacity',
          keyframes: [{ opacity: 0 }, { opacity: 1 }],
          timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: { onEvent: 'click' },
        },
      ]),
    );
    const controlsRef: { current?: Readonly<{ dispose: () => void }> } = {};
    const play = vi.fn();
    const cancel = vi.fn(() => controlsRef.current?.dispose());
    Object.defineProperty(target, 'animate', {
      value: () => ({ pause: vi.fn(), play, cancel, currentTime: 0, playState: 'running' }),
    });
    host.appendChild(target);
    const remove = vi.spyOn(target, 'removeEventListener');
    const controls = bindWaapiDescriptors(host);
    controlsRef.current = controls;
    target.dispatchEvent(new MouseEvent('click'));

    target.dispatchEvent(new MouseEvent('click'));

    expect(play).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(controls.isRunning).toBe(false);
    expect(remove.mock.calls.filter(([type]) => type === 'click')).toHaveLength(1);
    expect(() => controls.dispose()).not.toThrow();
  });

  it.each(['visible', 'event'] as const)('SVG %s 首次 animate 同步 dispose 后立即清理返回的 animation', triggerKind => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'opacity',
          keyframes: [{ opacity: 0 }, { opacity: 1 }],
          timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: triggerKind === 'visible' ? 'visible' : { onEvent: 'click' },
        },
      ]),
    );
    const controlsRef: { current?: Readonly<{ dispose: () => void }> } = {};
    const cancel = vi.fn();
    Object.defineProperty(target, 'animate', {
      value: () => {
        controlsRef.current?.dispose();
        return { pause: vi.fn(), play: vi.fn(), cancel, currentTime: 0, playState: 'running' };
      },
    });
    let observeVisibility: ((entries: Array<Readonly<{ isIntersecting: boolean }>>) => void) | undefined;

    class TestIntersectionObserver {
      observe = vi.fn();

      disconnect = vi.fn();

      constructor(callback: (entries: Array<Readonly<{ isIntersecting: boolean }>>) => void) {
        observeVisibility = callback;
      }
    }

    vi.stubGlobal('IntersectionObserver', TestIntersectionObserver);

    try {
      host.appendChild(target);
      const controls = bindWaapiDescriptors(host);
      controlsRef.current = controls;

      if (triggerKind === 'visible') observeVisibility?.([{ isIntersecting: true }]);
      else target.dispatchEvent(new MouseEvent('click'));

      expect(cancel).toHaveBeenCalledTimes(1);
      expect(controls.isRunning).toBe(false);
      expect(() => controls.dispose()).not.toThrow();
      expect(cancel).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(['visible', 'event'] as const)('SVG %s gate 读取同步 dispose 后不再调用外部 animation', triggerKind => {
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'opacity',
          keyframes: [{ opacity: 0 }, { opacity: 1 }],
          timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: triggerKind === 'visible' ? 'visible' : { onEvent: 'click' },
        },
      ]),
    );
    const animate = vi.fn(() => ({
      pause: vi.fn(),
      play: vi.fn(),
      cancel: vi.fn(),
      currentTime: 0,
      playState: 'running',
    }));
    Object.defineProperty(target, 'animate', { value: animate });
    let observeVisibility: ((entries: Array<Readonly<{ isIntersecting: boolean }>>) => void) | undefined;

    class TestIntersectionObserver {
      observe = vi.fn();

      disconnect = vi.fn();

      constructor(callback: (entries: Array<Readonly<{ isIntersecting: boolean }>>) => void) {
        observeVisibility = callback;
      }
    }

    vi.stubGlobal('IntersectionObserver', TestIntersectionObserver);
    let reenterOnGateRead = false;
    const controlsRef: { current?: Readonly<{ dispose: () => void }> } = {};
    const controls = bindWaapiDescriptorHandle(
      [target],
      () => {
        if (reenterOnGateRead) {
          reenterOnGateRead = false;
          controlsRef.current?.dispose();
        }

        return true;
      },
      { idIndex: new SvgIdIndex() },
    ).controls;
    controlsRef.current = controls;
    reenterOnGateRead = true;

    try {
      if (triggerKind === 'visible') observeVisibility?.([{ isIntersecting: true }]);
      else target.dispatchEvent(new MouseEvent('click'));

      expect(animate).not.toHaveBeenCalled();
      expect(controls.isRunning).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('SVG binding play 中首个 animation 同步 dispose 后不再播放后续 animation', () => {
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify(
        [100, 200].map(duration => ({
          property: 'opacity',
          keyframes: [{ opacity: 0 }, { opacity: 1 }],
          timing: { duration, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: 'manual',
        })),
      ),
    );
    const controlsRef: { current?: Readonly<{ dispose: () => void }> } = {};
    const secondPlay = vi.fn();
    let animationIndex = 0;
    Object.defineProperty(target, 'animate', {
      value: () => {
        const index = animationIndex++;
        return {
          pause: vi.fn(),
          play: index === 0 ? vi.fn(() => controlsRef.current?.dispose()) : secondPlay,
          cancel: vi.fn(),
          currentTime: 0,
          playState: 'paused',
        };
      },
    });
    const controls = bindWaapiDescriptors(target);
    controlsRef.current = controls;

    controls.play();

    expect(secondPlay).not.toHaveBeenCalled();
    expect(controls.isRunning).toBe(false);
  });

  it('SVG visible observer 注册中同步消费 trigger 后不遗留 observer', () => {
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'opacity',
          keyframes: [{ opacity: 0 }, { opacity: 1 }],
          timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: 'visible',
        },
      ]),
    );
    Object.defineProperty(target, 'animate', {
      value: () => ({ pause: vi.fn(), play: vi.fn(), cancel: vi.fn(), currentTime: 0, playState: 'running' }),
    });
    let observerRegistered = false;
    const disconnect = vi.fn(() => {
      observerRegistered = false;
    });

    class TestIntersectionObserver {
      private readonly callback: (entries: Array<Readonly<{ isIntersecting: boolean }>>) => void;

      observe = vi.fn(() => {
        this.callback([{ isIntersecting: true }]);
        observerRegistered = true;
      });

      disconnect = disconnect;

      constructor(callback: (entries: Array<Readonly<{ isIntersecting: boolean }>>) => void) {
        this.callback = callback;
      }
    }

    vi.stubGlobal('IntersectionObserver', TestIntersectionObserver);

    try {
      const controls = bindWaapiDescriptors(target);

      expect(observerRegistered).toBe(false);
      expect(disconnect).toHaveBeenCalledTimes(2);

      controls.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('SVG event listener 安装后注册抛错仍由 setup cleanup 移除', () => {
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'opacity',
          keyframes: [{ opacity: 0 }, { opacity: 1 }],
          timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: { onEvent: 'click' },
        },
      ]),
    );
    const animate = vi.fn(() => ({
      pause: vi.fn(),
      play: vi.fn(),
      cancel: vi.fn(),
      currentTime: 0,
      playState: 'running',
    }));
    Object.defineProperty(target, 'animate', { value: animate });
    const addEventListener = target.addEventListener.bind(target);
    const removeEventListener = target.removeEventListener.bind(target);
    const removeEventListenerSpy = vi
      .spyOn(target, 'removeEventListener')
      .mockImplementation((type, listener, options) => removeEventListener(type, listener, options));
    vi.spyOn(target, 'addEventListener').mockImplementation((type, listener, options) => {
      addEventListener(type, listener, options);
      throw new Error('listener registration rejected');
    });

    expect(() => bindWaapiDescriptors(target)).toThrow('listener registration rejected');

    target.dispatchEvent(new MouseEvent('click'));

    expect(animate).not.toHaveBeenCalled();
    expect(removeEventListenerSpy).toHaveBeenCalledTimes(1);
  });

  it('SVG visible observer 触发成功后 final dispose 不重复 disconnect', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'opacity',
          keyframes: [{ opacity: 0 }, { opacity: 1 }],
          timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: 'visible',
        },
      ]),
    );
    Object.defineProperty(target, 'animate', {
      value: () => ({ pause: vi.fn(), play: vi.fn(), cancel: vi.fn(), currentTime: 0, playState: 'running' }),
    });
    const disconnect = vi.fn();
    let observeVisibility: ((entries: Array<Readonly<{ isIntersecting: boolean }>>) => void) | undefined;

    class TestIntersectionObserver {
      observe = vi.fn();

      disconnect = disconnect;

      constructor(callback: (entries: Array<Readonly<{ isIntersecting: boolean }>>) => void) {
        observeVisibility = callback;
      }
    }

    vi.stubGlobal('IntersectionObserver', TestIntersectionObserver);

    try {
      host.appendChild(target);
      const controls = bindWaapiDescriptors(host);
      observeVisibility?.([{ isIntersecting: true }]);
      controls.dispose();
      controls.dispose();

      expect(disconnect).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('SVG visible observer disconnect 重入或失败时只消费一次 trigger', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'opacity',
          keyframes: [{ opacity: 0 }, { opacity: 1 }],
          timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: 'visible',
        },
      ]),
    );
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ pause: vi.fn(), play: vi.fn(), cancel, currentTime: 0, playState: 'running' }));
    Object.defineProperty(target, 'animate', { value: animate });
    let observeVisibility: ((entries: Array<Readonly<{ isIntersecting: boolean }>>) => void) | undefined;
    let reentered = false;
    const disconnect = vi.fn(() => {
      if (reentered) return;

      reentered = true;
      observeVisibility?.([{ isIntersecting: true }]);
      throw new Error('observer disconnect rejected');
    });

    class TestIntersectionObserver {
      observe = vi.fn();

      disconnect = disconnect;

      constructor(callback: (entries: Array<Readonly<{ isIntersecting: boolean }>>) => void) {
        observeVisibility = callback;
      }
    }

    vi.stubGlobal('IntersectionObserver', TestIntersectionObserver);

    try {
      host.appendChild(target);
      const controls = bindWaapiDescriptors(host);

      expect(() => observeVisibility?.([{ isIntersecting: true }])).toThrow('observer disconnect rejected');
      expect(() => observeVisibility?.([{ isIntersecting: true }])).not.toThrow();
      expect(animate).toHaveBeenCalledTimes(1);
      expect(() => controls.dispose()).not.toThrow();
      expect(disconnect).toHaveBeenCalledTimes(2);
      expect(cancel).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('SVG WAAPI binding 构建与 cleanup 同时失败时保留 setup primary 与重试 controls', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const descriptor = JSON.stringify([
      {
        property: 'rotate',
        keyframes: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(90deg)' }],
        timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
        trigger: 'manual',
      },
    ]);
    const first = document.createElementNS(SVG_NAMESPACE, 'g');
    const second = document.createElementNS(SVG_NAMESPACE, 'g');
    first.setAttribute('data-retikz-anim', descriptor);
    second.setAttribute('data-retikz-anim', descriptor);
    let rejectCancel = true;
    const cancel = vi.fn(() => {
      if (rejectCancel) {
        rejectCancel = false;
        throw new Error('setup cleanup rejected');
      }
    });
    Object.defineProperty(first, 'animate', {
      value: () => ({ pause: vi.fn(), play: vi.fn(), cancel, currentTime: 0, playState: 'paused' }),
    });
    Object.defineProperty(second, 'animate', {
      value: () => {
        throw new Error('binding setup rejected');
      },
    });
    host.append(first, second);

    const cleanupQueue = new DisposableCleanupQueue<AnimationControls>();

    expect(() => bindWaapiDescriptors(host, cleanupQueue)).toThrow('binding setup rejected');
    expect(cancel).toHaveBeenCalledTimes(1);

    expect(() => cleanupQueue.disposePending()).not.toThrow();
    expect(cancel).toHaveBeenCalledTimes(2);
  });

  it('SVG manual animation 在 pause 前进入 pending 并支持 setup cleanup 重试', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'opacity',
          keyframes: [{ opacity: 0 }, { opacity: 1 }],
          timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: 'manual',
        },
      ]),
    );
    let rejectCancel = true;
    const cancel = vi.fn(() => {
      if (rejectCancel) {
        rejectCancel = false;
        throw new Error('pause cleanup rejected');
      }
    });
    Object.defineProperty(target, 'animate', {
      value: () => ({
        pause: () => {
          throw new Error('manual pause rejected');
        },
        play: vi.fn(),
        cancel,
        currentTime: 0,
        playState: 'paused',
      }),
    });
    host.appendChild(target);

    const cleanupQueue = new DisposableCleanupQueue<AnimationControls>();

    expect(() => bindWaapiDescriptors(host, cleanupQueue)).toThrow('manual pause rejected');
    expect(cancel).toHaveBeenCalledTimes(1);

    expect(() => cleanupQueue.disposePending()).not.toThrow();
    expect(cancel).toHaveBeenCalledTimes(2);
  });

  it('SVG raw binding dispose 同步重入时不重复 cancel', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'opacity',
          keyframes: [{ opacity: 0 }, { opacity: 1 }],
          timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: 'manual',
        },
      ]),
    );
    const controlsRef: { current?: Readonly<{ dispose: () => void }> } = {};
    const cancel = vi.fn(() => controlsRef.current?.dispose());
    Object.defineProperty(target, 'animate', {
      value: () => ({ pause: vi.fn(), play: vi.fn(), cancel, currentTime: 0, playState: 'paused' }),
    });
    host.appendChild(target);
    const controls = bindWaapiDescriptors(host);
    controlsRef.current = controls;

    expect(() => controls.dispose()).not.toThrow();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('SVG WAAPI binding 中途失败会清理已创建 animation', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const descriptor = JSON.stringify([
      {
        property: 'rotate',
        keyframes: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(90deg)' }],
        timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
        trigger: 'manual',
      },
    ]);
    const first = document.createElementNS(SVG_NAMESPACE, 'g');
    const second = document.createElementNS(SVG_NAMESPACE, 'g');
    first.setAttribute('data-retikz-anim', descriptor);
    second.setAttribute('data-retikz-anim', descriptor);
    const cancel = vi.fn();
    Object.defineProperty(first, 'animate', {
      value: () => ({ pause: vi.fn(), play: vi.fn(), cancel, currentTime: 0, playState: 'paused' }),
    });
    Object.defineProperty(second, 'animate', {
      value: () => {
        throw new Error('second animate failed');
      },
    });
    host.append(first, second);

    expect(() => bindWaapiDescriptors(host)).toThrow('second animate failed');
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});

describe('SVG WAAPI 事件名映射守卫（L-18）', () => {
  it('L-18：doubleClick 等 RetikzEvent 触发器映射到对应原生 DOM 事件名 dblclick', () => {
    const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
    const rect = document.createElementNS(SVG_NAMESPACE, 'rect');
    const play = vi.fn();
    const cancel = vi.fn();
    Object.defineProperty(rect, 'animate', {
      configurable: true,
      value: vi.fn(() => ({ playState: 'running', currentTime: 0, play, pause: vi.fn(), cancel })),
    });
    rect.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'opacity',
          keyframes: [
            { offset: 0, opacity: '0' },
            { offset: 1, opacity: '1' },
          ],
          timing: { duration: 200, easing: 'linear', iterations: 1, fill: 'forwards' },
          trigger: { onEvent: 'doubleClick' },
        },
      ]),
    );
    svg.appendChild(rect);
    document.body.appendChild(svg);

    const controls = bindWaapiDescriptors(svg);
    rect.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect((rect as unknown as { animate: ReturnType<typeof vi.fn> }).animate).toHaveBeenCalledTimes(1);

    controls.dispose();
  });
});

describe('SVG 公共 data-retikz-id 索引（SvgIdIndex）', () => {
  it('唯一 id 直接 O(1) 返回宿主，重复 id 按局部子树、祖先包装与文档顺序解析且支持事务增量同步与回滚', () => {
    const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
    const wrapperA = document.createElementNS(SVG_NAMESPACE, 'g');
    const rectA = document.createElementNS(SVG_NAMESPACE, 'rect');
    rectA.setAttribute('data-retikz-id', 'dup');
    wrapperA.appendChild(rectA);

    const arrowHost = document.createElementNS(SVG_NAMESPACE, 'g');
    arrowHost.setAttribute('data-retikz-id', 'dup');
    const innerPath = document.createElementNS(SVG_NAMESPACE, 'path');
    arrowHost.appendChild(innerPath);

    const uniqueRect = document.createElementNS(SVG_NAMESPACE, 'rect');
    uniqueRect.setAttribute('data-retikz-id', 'solo');

    const detachedDefsTarget = document.createElementNS(SVG_NAMESPACE, 'rect');
    svg.append(wrapperA, arrowHost, uniqueRect, detachedDefsTarget);

    const index = SvgIdIndex.collect(svg);

    // 唯一 id：resolveOwner 跨树直接命中，resolveInScope 仅限当前 scope 内
    expect(index.resolveOwner(detachedDefsTarget, 'solo')).toBe(uniqueRect);
    expect(index.resolveInScope(detachedDefsTarget, 'solo')).toBeUndefined();
    expect(index.resolveInScope(uniqueRect, 'solo')).toBe(uniqueRect);

    // 重复 id：局部子树 > 祖先包装 > 文档顺序首个
    expect(index.resolveOwner(wrapperA, 'dup')).toBe(rectA);
    expect(index.resolveOwner(innerPath, 'dup')).toBe(arrowHost);
    expect(index.resolveOwner(detachedDefsTarget, 'dup')).toBe(rectA);

    // 增量 move + reorderSubtree + updateElement + insertEntries + removeEntries 及其原子回滚
    const journal = new MutationJournal();
    svg.insertBefore(arrowHost, wrapperA);
    index.reorderSubtree(arrowHost, journal);
    expect(index.getAll('dup')).toEqual([arrowHost, rectA]);
    expect(index.resolveOwner(detachedDefsTarget, 'dup')).toBe(arrowHost);

    const inserted = document.createElementNS(SVG_NAMESPACE, 'circle');
    inserted.setAttribute('data-retikz-id', 'dup');
    svg.insertBefore(inserted, arrowHost);
    index.insertEntries([['dup', inserted]], journal);
    expect(index.getAll('dup')).toEqual([inserted, arrowHost, rectA]);

    uniqueRect.setAttribute('data-retikz-id', 'renamed');
    index.updateElement(
      { previousElement: uniqueRect, previousId: 'solo', nextElement: uniqueRect, nextId: 'renamed' },
      journal,
    );
    expect(index.getAll('solo')).toEqual([]);
    expect(index.getAll('renamed')).toEqual([uniqueRect]);

    index.removeEntries([['dup', rectA]], journal);
    expect(index.getAll('dup')).toEqual([inserted, arrowHost]);

    // 事务回滚应按逆序精确还原全部索引项与文档顺序
    journal.rollback();
    expect(index.getAll('dup')).toEqual([rectA, arrowHost]);
    expect(index.getAll('solo')).toEqual([uniqueRect]);
    expect(index.getAll('renamed')).toEqual([]);
  });
});
