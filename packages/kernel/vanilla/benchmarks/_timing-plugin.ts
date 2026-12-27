import { fileURLToPath } from 'node:url';

import { normalizePath } from 'vite';
import type { Plugin } from 'vite';

/** 只在集成阶段基准加载非压缩 dist 产物时注入边界；构建产物形状改变时显式失败，禁止静默漏计 */
export const integrationTimingPlugin = (): Plugin => {
  const timer = normalizePath(fileURLToPath(new URL('./integration/_timer.ts', import.meta.url)));
  const inject = (source: string, anchor: string, instrumented: string) => {
    if (source.split(anchor).length !== 2) throw new Error('Vanilla benchmark timing boundary changed: ' + anchor);
    return source.replace(anchor, instrumented);
  };
  return {
    name: 'vanilla-integration-timing',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'virtual:vanilla-integration-timer') return timer;
    },
    transform(source, id) {
      const normalizedId = normalizePath(id);
      if (normalizedId.endsWith('/reconciler/dist/reconcile/reconciler.js')) {
        const start = 'let weave;';
        const end = 'const candidate = {';
        const update = source.match(/prepared = this\.weave\.prepareUpdate\([^;]+\);/g);
        if (update?.length !== 1) throw new Error('Vanilla benchmark timing boundary changed: prepareUpdate');
        return (
          "import {startCompute,endCompute} from 'virtual:vanilla-integration-timer';\n" +
          inject(
            inject(inject(source, start, 'startCompute();' + start), end, 'endCompute();' + end),
            update[0],
            'startCompute();' + update[0] + 'endCompute();',
          )
        );
      }
      if (normalizedId.endsWith('/vanilla/dist/runtime/runtime.js')) {
        const prepareAnchor = 'target ??= createTarget();\n\t\t\t\treturn target.prepare(message);';
        const normalizedSource = source.replaceAll('\r\n', '\n');
        const instrumented = [
          'target ??= timeRender(() => createTarget());',
          'const token = timeRender(() => target.prepare(message));',
          'return {',
          '  commit: () => timeRender(() => token.commit()),',
          '  rollback: () => token.rollback(),',
          '  dispose: () => timeRender(() => token.dispose()),',
          '};',
        ].join('\n');
        return (
          "import {timeRender} from 'virtual:vanilla-integration-timer';\n" +
          inject(normalizedSource, prepareAnchor, instrumented)
        );
      }
    },
  };
};
