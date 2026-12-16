// @vitest-environment jsdom

import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';

const loadedSpy = vi.fn();

vi.mock('../../src/modules/docs/components/component-preview/LoadedComponentPreviewThumbnail', () => ({
  default: (props: { name: string }) => {
    loadedSpy(props.name);
    return <svg aria-label={`thumbnail:${props.name}`} />;
  },
}));

import { ComponentPreviewThumbnail } from '../../src/modules/docs/components/component-preview/ComponentPreviewThumbnail';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  loadedSpy.mockClear();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it('缩略图在进入视口前只保留轻量占位与 demo 标识，进入视口后才懒加载实际渲染宿主', async () => {
  let notify: (visible: boolean) => void = () => undefined;

  class ViewportObserver {
    constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
      notify = visible => callback([{ isIntersecting: visible }]);
    }

    observe() {}

    disconnect() {}
  }

  vi.stubGlobal('IntersectionObserver', ViewportObserver);

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  act(() => {
    root.render(
      <MemoryRouter initialEntries={['/viz/chart/lines']}>
        <ComponentPreviewThumbnail files="/viz/chart/lines/line/line-minimal" />
      </MemoryRouter>,
    );
  });

  const host = container.querySelector('[data-slot="component-preview-thumbnail"]');
  expect(host?.getAttribute('data-demo-name')).toBe('/viz/chart/lines/line/line-minimal');
  expect(host?.getAttribute('data-thumbnail-viewport')).toBe('pending');
  expect(loadedSpy).not.toHaveBeenCalled();

  await act(async () => {
    notify(true);
    await Promise.resolve();
  });

  expect(host?.getAttribute('data-thumbnail-viewport')).toBe('ready');
  expect(loadedSpy).toHaveBeenCalledWith('/viz/chart/lines/line/line-minimal');
  expect(container.querySelector('svg')?.getAttribute('aria-label')).toBe(
    'thumbnail:/viz/chart/lines/line/line-minimal',
  );

  act(() => {
    root.unmount();
  });
});
