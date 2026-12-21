import path from 'node:path';

import { API } from 'typescript/sync';
import type { LibraryOptions, PluginOption, UserConfig } from 'vite';
import { defineConfig } from 'vitest/config';

import { createRetikzDevPlugin } from './dev-plugin.ts';

/** 可发布包中用于 external 判定的 manifest 字段。 */
export type PublishablePackageManifest = {
  name: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};

/** retikz library preset 的包级差异输入。 */
export type RetikzLibraryConfigOptions = {
  /** package.json 所在目录。 */
  packageRoot: string;
  /** 用于派生 runtime externals 的 package manifest。 */
  manifest: PublishablePackageManifest;
  /** Vite library 的公开源码入口。 */
  entry: LibraryOptions['entry'];
  /** React 等仅部分包需要的额外插件。 */
  plugins?: Array<PluginOption>;
  /** 原包保留的 Vitest 配置。 */
  test: NonNullable<UserConfig['test']>;
};

/**
 * 创建统一的 ESM-only library build 配置。
 *
 * @description runtime 直接输出到 dist，声明只输出到 dist/types；依赖包及其 subpath 全部 external。
 */
export const defineRetikzLibraryConfig = ({
  packageRoot,
  manifest,
  entry,
  plugins = [],
  test,
}: RetikzLibraryConfigOptions) => {
  const runtimeDependencies = new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {}),
    ...Object.keys(manifest.optionalDependencies ?? {}),
  ]);
  const external = (id: string) =>
    Array.from(runtimeDependencies).some(dependency => id === dependency || id.startsWith(`${dependency}/`));

  return defineConfig({
    plugins: [
      createRetikzDevPlugin(),
      ...plugins,
      {
        name: 'retikz:declarations',
        apply: 'build',
        generateBundle() {
          const api = new API();
          try {
            const config = api.parseConfigFile(path.join(packageRoot, 'tsconfig.json'));
            if (config.errors.length) throw new Error(config.errors.map(e => e.text).join('\n'));
            const rootDir = path.resolve(packageRoot, 'src');
            const outDir = path.resolve(packageRoot, 'dist/types');
            const files = config.fileNames.filter(
              file => path.relative(rootDir, file).split(path.sep)[0] !== '..' || file.endsWith('/config/dev.d.ts'),
            );
            // 类型检查由 tsc --noEmit 负责；这里只生成当前包的声明和映射，交给 Vite 统一写出。
            const program = api.createProgram(files, {
              ...config.options,
              rootDir,
              outDir,
              types: ['node'],
              emitDeclarationOnly: true,
              noCheck: true,
            });
            const result = program.emitToString();
            if (result.emitSkipped || result.diagnostics.length || !result.outputFiles.size)
              throw new Error('Declaration emit failed: ' + result.diagnostics.map(e => e.text).join('\n'));
            for (const [file, source] of result.outputFiles) {
              const fileName = path.relative(outDir, file).split(path.sep).join('/');
              if (fileName.startsWith('../')) throw new Error('Unexpected declaration outside package: ' + file);
              this.emitFile({ type: 'asset', fileName: 'types/' + fileName, source: source.text });
            }
          } finally {
            api.close();
          }
        },
      },
    ],
    resolve: {
      tsconfigPaths: true,
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      minify: false,
      lib: {
        entry,
        fileName: '[name]',
        formats: ['es'],
      },
      rolldownOptions: {
        external,
        output: {
          format: 'es',
          dir: 'dist',
          exports: 'named',
          preserveModules: true,
          preserveModulesRoot: 'src',
        },
      },
    },
    test,
  });
};
