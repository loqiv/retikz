import { pathClipProvider } from '@retikz/extension';
import {
  createGrid,
  createSurface,
  gridDefinition,
  gridProvider,
  surfaceProvider,
} from '@retikz/standard/presentation';
import type { InputEmbedAdapter } from '@retikz/vanilla';
import { embed, normalizeScene, compileToScene, scene } from '@retikz/vanilla';
import { describe, expect, it } from 'vitest';

import { grid, surface, surfaceChild } from '../src/presentation';

describe('表面（）', () => {
  it('通过 Surface 探测转发任意嵌套复合组件的准备输入', () => {
    let executions = 0;
    const definition = {
      ...gridDefinition,
      compose: (_structure: unknown, _layout: unknown, context: { runtimeInput?: unknown }) => ({
        children: [
          {
            type: 'node' as const,
            position: [0, 0] as [number, number],
            layout: { textWrap: 'nowrap' as const },
            text: String(context.runtimeInput),
          },
        ],
      }),
    };
    const adapter: InputEmbedAdapter<unknown> = {
      kind: 'prepared',
      lower: () => {
        executions++;
        return {
          node: createGrid({ bounds: { start: [0, 0], end: [10, 10] }, line: { spacing: 10 } }),
          runtimeInputs: [{ path: [], input: 'surface-ready' }],
          providerDependencies: { roots: [], providers: [] },
        };
      },
    };
    const result = compileToScene(
      scene({ children: [surface({ padding: 4, child: embed({ adapter, props: {} }) })] }),
      {
        compile: { composites: [definition] },
      },
    );

    expect(JSON.stringify(result.scene)).toContain('surface-ready');
    expect(executions).toBe(1);
  });

  it('包装原始 Core 子项，而不创建子项依赖项', () => {
    const child = surfaceChild({ type: 'node', position: [0, 0], text: 'A' });
    const normalized = normalizeScene(scene({ children: [surface({ padding: 4, child })] }));

    expect(normalized.ir.children[0]).toEqual(
      createSurface({
        namespace: 'standard',
        type: 'surface',
        padding: 4,
        child: { type: 'node', position: [0, 0], text: 'A' },
      }),
    );
    expect(normalized.contributions[0]).toEqual({
      roots: [surfaceProvider.key],
      providers: [surfaceProvider, pathClipProvider],
    });
    expect(normalized.ir.children[0]).not.toHaveProperty('id');

    const explicit = normalizeScene(scene({ children: [surface({ id: 'surface-model', padding: 4, child })] }));

    expect(explicit.ir.children[0]).toHaveProperty('id', 'surface-model');
  });

  it('按编写顺序保留 Surface 之后的显式嵌套第 2 层依赖项', () => {
    const childEmbed = grid({ bounds: { start: [0, 0], end: [20, 20] }, line: { spacing: 10 } });
    const normalized = normalizeScene(scene({ children: [surface({ child: surfaceChild(childEmbed) })] }));

    expect(normalized.contributions[0]?.roots).toEqual([surfaceProvider.key, gridProvider.key]);
    expect(normalized.contributions[0]?.providers).toEqual([surfaceProvider, pathClipProvider, gridProvider]);
  });

  it('通过公共 Vanilla 嵌入进行规范化，而不会将运行时子元数据泄漏到 IR 中', () => {
    const result = normalizeScene(
      scene({
        children: [surface({ child: surfaceChild({ type: 'node', position: [0, 0] }) })],
      }),
    );

    expect(result.ir.children[0]).toEqual(
      createSurface({
        namespace: 'standard',
        type: 'surface',
        child: { type: 'node', position: [0, 0] },
      }),
    );
    expect(result.ir.children[0]).not.toHaveProperty('id');
    expect(JSON.stringify(result.ir)).not.toContain('providerDependencies');
  });
});
