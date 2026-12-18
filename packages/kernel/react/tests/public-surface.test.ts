import { describe, expect, it } from 'vitest';

import * as react from '../src';
import { KernelDisplayName } from '../src/shared';

describe('React 公开入口', () => {
  it('组件声明与内部 Kernel 标记使用相同的分域名称', () => {
    for (const key of [
      'Coordinate',
      'Draw',
      'StepLabel',
      'Layout',
      'Node',
      'NodeLabel',
      'Path',
      'PathLabel',
      'Scope',
      'Step',
      'Text',
    ] as const) {
      expect(KernelDisplayName[key]).toBe(`RetikzKernel${key}`);
      expect(react[key].displayName).toBe(KernelDisplayName[key]);
    }
  });

  it('提供组件与作者协议，内部执行助手与原始 Context 留在模块内', () => {
    for (const name of ['Layout', 'Node', 'convertReactToInputScene', 'EVENT_PROP_TO_NAME'])
      expect(react).toHaveProperty(name);
    for (const name of [
      'getDisplayName',
      'collectHydrationHandlers',
      'KernelDisplayName',
      'isEmbeddableMarked',
      'readInputEmbedAdapter',
      'createInputEmbedProps',
      'AnimationModeContext',
      'RendererModeContext',
      'ThemeContext',
    ])
      expect(react).not.toHaveProperty(name);
  });
});
