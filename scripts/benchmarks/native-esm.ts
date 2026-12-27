import { dirname, resolve } from 'node:path';

import type { Alias, Plugin } from 'vite';
import type { ViteUserConfig } from 'vitest/config';

import {
  collectWorkspaceDistEntries,
  isWorkspaceSourcePath,
  resolveDistArtifactPath,
  resolvePackageSrcToDistPath,
} from './dist-loader.ts';

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** Node worker 通过 --import 注册工作区 ESM dist 解析钩子的模块 URL */
export const DIST_LOADER_REGISTER_URL = new URL('./dist-loader.ts?register', import.meta.url).href;

/** 传给 Node 子进程或 Vitest worker 的原生 ESM dist 加载参数 */
export const DIST_LOADER_NODE_ARGS = ['--experimental-strip-types', '--import', DIST_LOADER_REGISTER_URL] as const;

/** 匹配所有 workspace 包构建出的 dist/*.js 产物（供 Node server.deps.external 绕开 Vite getter 包装） */
export const WORKSPACE_DIST_EXTERNAL_PATTERN = /[\\/]packages[\\/][^\\/]+[\\/][^\\/]+[\\/]dist[\\/].*\.js$/u;

export type NativeEsmBenchConfigOptions = Readonly<{
  /** 浏览器基准模式：跳过 Node execArgv/external，并替换构建产物中的 NODE_ENV */
  browser?: boolean;
  /** 需保留给 Vite 插件插桩的少数 dist 产物（如 Vanilla 集成阶段计时） */
  inlineDist?: ReadonlyArray<string | RegExp>;
}>;

/** 生成所有 workspace 包公开入口与子路径到构建产物 dist/*.js 的精确 alias */
export const createWorkspaceDistAliases = (): Array<Alias> => {
  const entries = collectWorkspaceDistEntries();
  return [...entries.entries()].map(([specifier, entry]) => ({
    find: new RegExp(`^${escapeRegExp(specifier)}$`, 'u'),
    replacement: entry.filePath,
  }));
};

/** 强制基准在运行期仅加载已构建的 ESM dist/*.js，禁止静默回退到 packages/* /src/*.ts */
export const createNativeEsmDistPlugin = (): Plugin => {
  const entries = collectWorkspaceDistEntries();
  return {
    name: 'retikz:bench-native-esm-dist',
    enforce: 'pre',
    resolveId(source, importer) {
      if (entries.has(source)) {
        return resolveDistArtifactPath(source, entries);
      }

      if (!importer || !source.startsWith('.')) return undefined;
      const cleanImporter = importer.split('?')[0];
      const normalizedImporter = cleanImporter.replaceAll('\\', '/');
      if (!normalizedImporter.includes('/benchmarks/') && !normalizedImporter.includes('/_benchmarks/')) {
        return undefined;
      }

      const candidate = resolve(dirname(cleanImporter), source);
      if (!isWorkspaceSourcePath(candidate)) return undefined;

      const distPath = resolvePackageSrcToDistPath(candidate);
      if (distPath) return distPath;

      throw new Error(
        `Benchmark import '${source}' from '${cleanImporter}' resolved to source '${candidate}' with no matching built dist/*.js file. ` +
          `Import from the package root '@retikz/<pkg>' or a built leaf module, and run build before benchmarking.`,
      );
    },
  };
};

/** 为 Vitest 单元性能基准提供统一的原生 ESM dist 加载配置 */
export const createNativeEsmBenchConfig = (options: NativeEsmBenchConfigOptions = {}): ViteUserConfig => ({
  ...(options.browser ? { define: { 'process.env.NODE_ENV': JSON.stringify('production') } } : {}),
  plugins: [createNativeEsmDistPlugin()],
  resolve: {
    alias: createWorkspaceDistAliases(),
  },
  ...(options.browser
    ? {}
    : {
        test: {
          execArgv: [...DIST_LOADER_NODE_ARGS],
          server: {
            deps: {
              external: [WORKSPACE_DIST_EXTERNAL_PATTERN],
              ...(options.inlineDist?.length ? { inline: [...options.inlineDist] } : {}),
            },
          },
        },
      }),
});
