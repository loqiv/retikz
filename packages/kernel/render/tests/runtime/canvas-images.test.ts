// @vitest-environment jsdom
import type { IRScene } from '@retikz/core';
import type { ReconcilerCommitTarget } from '@retikz/reconciler';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createBuiltinRenderer } from '../../src/runtime';
import { getRendererExecutor } from '../../src/runtime/renderer';
import { createCorePair, createSession, scene, snapshotMessage } from '../helpers/runtime-session';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('内置 Canvas 渲染器：图片资源缓存与事务生命周期', () => {
  it('Canvas image paint 在 resource ready 后使用 renderer-lifetime cache 重绘', () => {
    class TestImage {
      static latest: TestImage | undefined;
      onload: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      src = '';

      constructor() {
        TestImage.latest = this;
      }
    }

    vi.stubGlobal('Image', TestImage);
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage') return drawImage;
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    document.body.appendChild(host);
    const { session } = createSession('canvas', host, {
      ir: {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'node',
            id: 'image',
            position: [0, 0],
            style: { fill: { kind: 'image', href: 'pic.png' } },
          },
        ],
      },
    });
    const image = TestImage.latest;

    expect(image).toBeDefined();

    const lateLoad = image?.onload;
    lateLoad?.(new Event('load'));

    expect(drawImage.mock.calls.some(([source]) => source === image)).toBe(true);

    const committedDrawCount = drawImage.mock.calls.length;
    session.dispose();
    lateLoad?.(new Event('load'));

    expect(drawImage).toHaveBeenCalledTimes(committedDrawCount);
    expect(image?.onload).toBeNull();
  });

  it('Canvas image candidate 在 prepare 后 ready、commit 前完成时补绘 committed bitmap', () => {
    class TestImage {
      static latest: TestImage | undefined;
      onload: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      src = '';

      constructor() {
        TestImage.latest = this;
      }
    }

    vi.stubGlobal('Image', TestImage);
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage') return drawImage;
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const imageScene: IRScene = {
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'node',
          id: 'image',
          position: [0, 0],
          style: { fill: { kind: 'image', href: 'race.png' } },
        },
      ],
    };
    const { current, patch } = createCorePair(scene('#ef4444'), imageScene);
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'image-race-test', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    const mount = executor.prepare(snapshotMessage(current), {}, 'create');
    mount.commit();
    mount.dispose();

    const prepared = executor.prepare(patch, {});
    const image = TestImage.latest;

    expect(image).toBeDefined();

    image?.onload?.(new Event('load'));

    expect(drawImage.mock.calls.some(([source]) => source === image)).toBe(false);

    prepared.commit();
    prepared.dispose();

    expect(drawImage.mock.calls.some(([source]) => source === image)).toBe(true);

    executor.dispose();
  });

  it('Canvas image resource 在 candidate rollback 与 consumer remove 后释放 staging entry', () => {
    class TestImage {
      static instances: Array<TestImage> = [];
      onload: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      src = '';

      constructor() {
        TestImage.instances.push(this);
      }
    }

    vi.stubGlobal('Image', TestImage);
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return new Proxy({ canvas: this, globalAlpha: 1 } as unknown as CanvasRenderingContext2D, {
        get: (target, key) => {
          if (key === 'drawImage') return drawImage;
          if (key === 'measureText') return () => ({ width: 0 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') {
            return () => ({ addColorStop: vi.fn() });
          }

          if (key in target) return Reflect.get(target, key);

          return vi.fn();
        },
        set: (target, key, value) => Reflect.set(target, key, value),
      });
    });
    const imageScene: IRScene = {
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'node',
          id: 'image',
          position: [0, 0],
          style: { fill: { kind: 'image', href: 'candidate.png' } },
        },
      ],
    };
    const failure: ReconcilerCommitTarget = {
      prepare: candidate => ({
        commit: () => {
          if (candidate.revision !== 0) throw new Error('reject image candidate');
        },
        rollback: () => undefined,
        dispose: () => undefined,
      }),
      dispose: () => undefined,
    };
    const rollbackHost = document.createElement('canvas');
    rollbackHost.width = 200;
    rollbackHost.height = 100;
    document.body.appendChild(rollbackHost);
    const rollbackSession = createSession('canvas', rollbackHost, { probe: failure }).session;

    expect(() => rollbackSession.replace(imageScene)).toThrow();

    const rolledBackImage = TestImage.instances.at(-1);

    expect(rolledBackImage?.onload).toBeNull();

    rollbackSession.dispose();

    const removalHost = document.createElement('canvas');
    removalHost.width = 200;
    removalHost.height = 100;
    document.body.appendChild(removalHost);
    const removalSession = createSession('canvas', removalHost, { ir: imageScene }).session;
    const committedImage = TestImage.instances.at(-1);

    expect(committedImage?.onload).not.toBeNull();

    removalSession.replace(scene('#ef4444'));

    expect(committedImage?.onload).toBeNull();

    removalSession.dispose();
  });

  it('Canvas image resource 在 prepare 抛错时立即释放 candidate staging entry', () => {
    class TestImage {
      static latest: TestImage | undefined;
      onload: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      src = '';

      constructor() {
        TestImage.latest = this;
      }
    }

    vi.stubGlobal('Image', TestImage);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('bitmap prepare failed');
    });
    const imageScene: IRScene = {
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'node',
          id: 'image',
          position: [0, 0],
          style: { fill: { kind: 'image', href: 'prepare.png' } },
        },
      ],
    };
    const snapshot = createCorePair(scene('#ef4444'), imageScene).next;
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'image-prepare-test', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    expect(() => executor.prepare(snapshotMessage(snapshot), {}, 'create')).toThrow('bitmap prepare failed');
    expect(TestImage.latest?.onload).toBeNull();

    executor.dispose();
  });

  it('Canvas 多 image ensure 中途抛错时释放此前全部 candidate entries', () => {
    class TestImage {
      static instances: Array<TestImage> = [];

      onload: ((event: Event) => void) | null = null;

      onerror: ((event: Event) => void) | null = null;

      private value = '';

      set src(value: string) {
        this.value = value;
        if (value === 'second.png') throw new Error('second image rejected');
      }

      get src(): string {
        return this.value;
      }

      constructor() {
        TestImage.instances.push(this);
      }
    }

    vi.stubGlobal('Image', TestImage);
    const imageScene: IRScene = {
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'node',
          id: 'first',
          position: [0, 0],
          style: { fill: { kind: 'image', href: 'first.png' } },
        },
        {
          type: 'node',
          id: 'second',
          position: [80, 0],
          style: { fill: { kind: 'image', href: 'second.png' } },
        },
      ],
    };
    const snapshot = createCorePair(scene('#ef4444'), imageScene).next;
    const host = document.createElement('canvas');
    host.width = 200;
    host.height = 100;
    const renderer = createBuiltinRenderer({
      backend: 'canvas',
      host,
      immutableOptions: { backend: 'canvas', idPrefix: 'image-ensure-cleanup', devicePixelRatio: 1 },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin Canvas renderer executor');

    expect(() => executor.prepare(snapshotMessage(snapshot), {}, 'create')).toThrow('second image rejected');
    expect(TestImage.instances).toHaveLength(2);
    expect(TestImage.instances.every(image => image.onload === null && image.onerror === null)).toBe(true);

    executor.dispose();
  });
});
