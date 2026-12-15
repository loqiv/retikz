// @vitest-environment jsdom
import type { IRScene } from '@retikz/core';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Layout, Node } from '../../../src';

beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('<Layout onArtifacts>', () => {
  it('渲染期间不调用用户回调', () => {
    const onArtifacts = vi.fn();

    renderToStaticMarkup(
      <Layout onArtifacts={onArtifacts}>
        <Node id="a" position={[0, 0]} text="A" />
      </Layout>,
    );

    expect(onArtifacts).not.toHaveBeenCalled();
  });

  it('未显式开启 shouldCaptureArtifacts 时始终不触发 onArtifacts', async () => {
    const onArtifacts = vi.fn();
    const onCompileResult = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(() => {
      root.render(
        <Layout onArtifacts={onArtifacts} onCompileResult={onCompileResult}>
          <Node id="a" position={[0, 0]} text="A" />
        </Layout>,
      );
    });

    expect(onArtifacts).not.toHaveBeenCalled();
    expect(onCompileResult).toHaveBeenCalledTimes(1);
    expect('artifacts' in onCompileResult.mock.calls[0][0]).toBe(false);
    expect(onCompileResult.mock.calls[0][0].artifacts).toBeUndefined();

    root.unmount();
    container.remove();
  });

  it('显式开启 shouldCaptureArtifacts 后，普通 Node 编译通知空的不可变产物数组', async () => {
    const onArtifacts = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(() => {
      root.render(
        <Layout reconciler={{ shouldCaptureArtifacts: true }} onArtifacts={onArtifacts}>
          <Node id="a" position={[0, 0]} text="A" />
        </Layout>,
      );
    });

    expect(onArtifacts).toHaveBeenCalledTimes(1);
    expect(onArtifacts.mock.calls[0][0]).toEqual([]);
    expect(Object.isFrozen(onArtifacts.mock.calls[0][0])).toBe(true);

    root.unmount();
    container.remove();
  });

  it('动态将 reconciler 切换为 shouldCaptureArtifacts: true 后重建会话并触发 onArtifacts', async () => {
    const onArtifacts = vi.fn();
    const ir: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ type: 'node', id: 'a', position: [0, 0], text: 'A' }],
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(() => {
      root.render(<Layout ir={ir} onArtifacts={onArtifacts} />);
    });

    expect(onArtifacts).not.toHaveBeenCalled();

    await act(() => {
      root.render(<Layout ir={ir} reconciler={{ shouldCaptureArtifacts: true }} onArtifacts={onArtifacts} />);
    });

    expect(onArtifacts).toHaveBeenCalledTimes(1);
    expect(onArtifacts.mock.calls[0][0]).toEqual([]);
    expect(Object.isFrozen(onArtifacts.mock.calls[0][0])).toBe(true);

    root.unmount();
    container.remove();
  });

  it('父组件更新不重复通知相同输入的产物', async () => {
    const onArtifacts = vi.fn();
    const reconciler = { shouldCaptureArtifacts: true } as const;
    const ir: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ type: 'node', id: 'a', position: [0, 0], text: 'A' }],
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const renderLayout = (tick: number) => (
      <div data-tick={tick}>
        <Layout ir={ir} reconciler={reconciler} onArtifacts={onArtifacts} />
      </div>
    );

    await act(() => {
      root.render(renderLayout(0));
    });

    expect(onArtifacts).toHaveBeenCalledTimes(1);

    await act(() => {
      root.render(renderLayout(1));
    });

    expect(onArtifacts).toHaveBeenCalledTimes(1);

    root.unmount();
    container.remove();
  });

  it('内联回调变化时，新回调收到当前产物', async () => {
    let notificationCount = 0;
    const ir: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ type: 'node', id: 'a', position: [0, 0], text: 'A' }],
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const reconciler = { shouldCaptureArtifacts: true } as const;
    const renderLayout = (tick: number) => (
      <div data-tick={tick}>
        <Layout
          ir={ir}
          reconciler={reconciler}
          onArtifacts={() => {
            notificationCount += 1;
          }}
        />
      </div>
    );

    await act(() => {
      root.render(renderLayout(0));
    });

    expect(notificationCount).toBe(1);

    await act(() => {
      root.render(renderLayout(1));
    });

    expect(notificationCount).toBe(2);

    root.unmount();
    container.remove();
  });

  it('从 shouldCaptureArtifacts: true 切换为 false 且更换回调时，不向新回调泄露上一帧产物', async () => {
    const firstCallback = vi.fn();
    const secondCallback = vi.fn();
    const ir: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ type: 'node', id: 'a', position: [0, 0], text: 'A' }],
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(() => {
      root.render(<Layout ir={ir} reconciler={{ shouldCaptureArtifacts: true }} onArtifacts={firstCallback} />);
    });

    expect(firstCallback).toHaveBeenCalledTimes(1);

    await act(() => {
      root.render(<Layout ir={ir} reconciler={{ shouldCaptureArtifacts: false }} onArtifacts={secondCallback} />);
    });

    expect(secondCallback).not.toHaveBeenCalled();

    root.unmount();
    container.remove();
  });

  it('reconciler 在省略与 shouldCaptureArtifacts: false 之间切换时不重复发布或触发 onArtifacts', async () => {
    const onArtifacts = vi.fn();
    const onCompileResult = vi.fn();
    const ir: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ type: 'node', id: 'a', position: [0, 0], text: 'A' }],
    };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(() => {
      root.render(<Layout ir={ir} onArtifacts={onArtifacts} onCompileResult={onCompileResult} />);
    });

    expect(onArtifacts).not.toHaveBeenCalled();
    expect(onCompileResult).toHaveBeenCalledTimes(1);

    await act(() => {
      root.render(
        <Layout
          ir={ir}
          reconciler={{ shouldCaptureArtifacts: false }}
          onArtifacts={onArtifacts}
          onCompileResult={onCompileResult}
        />,
      );
    });

    expect(onArtifacts).not.toHaveBeenCalled();
    expect(onCompileResult).toHaveBeenCalledTimes(1);

    root.unmount();
    container.remove();
  });
});
