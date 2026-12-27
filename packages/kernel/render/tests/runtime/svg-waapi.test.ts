// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RetikzRenderError, RetikzRenderErrorCode } from '../../src/error';
import { SVG_NAMESPACE, bindWaapiDescriptors } from '../helpers/runtime-session';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});
import { bindWaapiDescriptorHandle } from '../../src/runtime/svg/waapi';

describe('内置 SVG 渲染器：WAAPI 绑定与样式所有权', () => {
  it('SVG WAAPI binding dispose 恢复接管前的 inline transform styles', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.style.transformOrigin = '3px 4px';
    target.style.transformBox = 'fill-box';
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'rotate',
          keyframes: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(90deg)' }],
          timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: 'manual',
          transformOrigin: '10px 20px',
        },
      ]),
    );
    Object.defineProperty(target, 'animate', {
      value: () => ({
        pause: vi.fn(),
        play: vi.fn(),
        cancel: vi.fn(),
        currentTime: 0,
        playState: 'paused',
      }),
    });
    host.appendChild(target);

    const controls = bindWaapiDescriptors(host);

    expect(target.style.transformOrigin).toBe('10px 20px');
    expect(target.style.transformBox).toBe('view-box');

    target.setAttribute('data-retikz-anim', target.getAttribute('data-retikz-anim')!.replace('10px 20px', '30px 40px'));
    const replacementControls = bindWaapiDescriptors(host);

    expect(target.style.transformOrigin).toBe('30px 40px');

    controls.dispose();

    expect(target.style.transformOrigin).toBe('30px 40px');

    replacementControls.dispose();

    expect(target.style.transformOrigin).toBe('3px 4px');
    expect(target.style.transformBox).toBe('fill-box');

    const rollbackBase = bindWaapiDescriptors(host);
    target.setAttribute('data-retikz-anim', target.getAttribute('data-retikz-anim')!.replace('30px 40px', '50px 60px'));
    const rollbackCandidate = bindWaapiDescriptors(host);
    rollbackCandidate.dispose();

    expect(target.style.transformOrigin).toBe('30px 40px');

    rollbackBase.dispose();

    expect(target.style.transformOrigin).toBe('3px 4px');
  });

  it('SVG WAAPI binding 的 cancel 失败时仍清理 listener/style 并只重试失败 animation', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const target = document.createElementNS(SVG_NAMESPACE, 'g');
    target.style.transformOrigin = '3px 4px';
    target.style.transformBox = 'fill-box';
    target.setAttribute(
      'data-retikz-anim',
      JSON.stringify([
        {
          property: 'rotate',
          keyframes: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(90deg)' }],
          timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
          trigger: { onEvent: 'click' },
          transformOrigin: '10px 20px',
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
    expect(target.style.transformOrigin).toBe('3px 4px');
    expect(target.style.transformBox).toBe('fill-box');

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
    const controls = bindWaapiDescriptorHandle([target], () => {
      if (reenterOnGateRead) {
        reenterOnGateRead = false;
        controlsRef.current?.dispose();
      }

      return true;
    }).controls;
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

    let failure: unknown;

    try {
      bindWaapiDescriptors(host);
    } catch (cause) {
      failure = cause;
    }

    expect(failure).toMatchObject({
      name: 'RetikzRenderError',
      code: RetikzRenderErrorCode.AnimationWaapiBindingSetupFailed,
      cause: expect.objectContaining({ message: 'binding setup rejected' }),
      details: expect.objectContaining({
        cleanupCause: expect.objectContaining({ message: 'setup cleanup rejected' }),
      }),
    });

    if (!(failure instanceof RetikzRenderError)) throw new Error('expected WAAPI setup error');

    const controls = failure.details.controls as Readonly<{ dispose: () => void }>;

    expect(() => controls.dispose()).not.toThrow();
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

    let failure: unknown;

    try {
      bindWaapiDescriptors(host);
    } catch (cause) {
      failure = cause;
    }

    expect(failure).toMatchObject({
      name: 'RetikzRenderError',
      code: RetikzRenderErrorCode.AnimationWaapiBindingSetupFailed,
      cause: expect.objectContaining({ message: 'manual pause rejected' }),
      details: expect.objectContaining({
        cleanupCause: expect.objectContaining({ message: 'pause cleanup rejected' }),
      }),
    });

    if (!(failure instanceof RetikzRenderError)) throw new Error('expected WAAPI setup error');

    const controls = failure.details.controls as Readonly<{ dispose: () => void }>;

    expect(() => controls.dispose()).not.toThrow();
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

  it('SVG WAAPI binding 中途失败会清理已创建 animation 与 style ownership', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const descriptor = JSON.stringify([
      {
        property: 'rotate',
        keyframes: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(90deg)' }],
        timing: { duration: 100, delay: 0, easing: 'linear', iterations: 1, fill: 'both' },
        trigger: 'manual',
        transformOrigin: '10px 20px',
      },
    ]);
    const first = document.createElementNS(SVG_NAMESPACE, 'g');
    const second = document.createElementNS(SVG_NAMESPACE, 'g');
    first.style.transformOrigin = '1px 2px';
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
    expect(first.style.transformOrigin).toBe('1px 2px');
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
