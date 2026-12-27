import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import { dirname, extname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** 工作区单个包入口到构建产物 dist 的映射项 */
export type WorkspaceDistEntry = Readonly<{
  packageName: string;
  directory: string;
  filePath: string;
}>;

const REPOSITORY_ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '../..');
const SOURCE_SEGMENT_PATTERN = /^(.*[\\/]packages[\\/][^\\/]+[\\/][^\\/]+)[\\/]src(?:[\\/](.*))?$/u;

const extractExportTarget = (target: unknown): string | undefined => {
  if (typeof target === 'string') return target;
  if (target === null || typeof target !== 'object') return undefined;
  const record = target as Record<string, unknown>;
  return typeof record.import === 'string'
    ? record.import
    : typeof record.default === 'string'
      ? record.default
      : undefined;
};

/** 扫描 workspace 包的 publishConfig.exports，建立包入口与子路径到构建产物 dist 的映射 */
export const collectWorkspaceDistEntries = (repositoryRoot = REPOSITORY_ROOT): Map<string, WorkspaceDistEntry> => {
  const entries = new Map<string, WorkspaceDistEntry>();
  const packagesRoot = join(repositoryRoot, 'packages');
  if (!existsSync(packagesRoot)) return entries;

  for (const group of readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!group.isDirectory()) continue;
    const groupDirectory = join(packagesRoot, group.name);
    for (const pkg of readdirSync(groupDirectory, { withFileTypes: true })) {
      if (!pkg.isDirectory()) continue;
      const packageDirectory = join(groupDirectory, pkg.name);
      const manifestPath = join(packageDirectory, 'package.json');
      if (!existsSync(manifestPath)) continue;

      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        name?: unknown;
        publishConfig?: { exports?: unknown; module?: unknown; main?: unknown };
      };
      const packageName = manifest.name;
      if (typeof packageName !== 'string' || !packageName.startsWith('@retikz/')) continue;

      const publishExports = manifest.publishConfig?.exports;
      if (publishExports && typeof publishExports === 'object') {
        for (const [subpath, target] of Object.entries(publishExports as Record<string, unknown>)) {
          const relativeTarget = extractExportTarget(target);
          if (!relativeTarget) continue;
          const specifier = subpath === '.' ? packageName : `${packageName}/${subpath.replace(/^\.\//u, '')}`;
          entries.set(specifier, {
            packageName,
            directory: packageDirectory,
            filePath: resolvePath(packageDirectory, relativeTarget),
          });
        }
        continue;
      }

      const fallbackTarget = manifest.publishConfig?.module ?? manifest.publishConfig?.main;
      if (typeof fallbackTarget === 'string') {
        entries.set(packageName, {
          packageName,
          directory: packageDirectory,
          filePath: resolvePath(packageDirectory, fallbackTarget),
        });
      }
    }
  }

  return entries;
};

/** 解析并校验目标工作区包入口的 dist 产物存在；缺失时显式报错而不是回退到源码 */
export const resolveDistArtifactPath = (
  specifier: string,
  entries: ReadonlyMap<string, WorkspaceDistEntry>,
): string | undefined => {
  const entry = entries.get(specifier);
  if (!entry) return undefined;
  if (!existsSync(entry.filePath)) {
    throw new Error(
      `Missing built ESM dist artifact for '${specifier}' (${entry.filePath}). ` +
        `Run 'pnpm --filter ${entry.packageName} run build' (or 'pnpm build') before running benchmarks.`,
    );
  }
  return entry.filePath;
};

/** 将包内 src 路径映射到 preserveModules 构建出的同路径 dist/*.js；找不到时返回 undefined */
export const resolvePackageSrcToDistPath = (absoluteSourcePath: string): string | undefined => {
  const match = SOURCE_SEGMENT_PATTERN.exec(absoluteSourcePath);
  if (!match) return undefined;

  const [, packageDirectory, rawRelative = ''] = match;
  const relativePath = rawRelative.replace(/\.(?:[cm]?ts|tsx|[cm]?js|jsx)$/u, '');
  const candidates =
    relativePath.length === 0
      ? [join(packageDirectory, 'dist', 'index.js')]
      : [
          join(packageDirectory, 'dist', `${relativePath}.js`),
          join(packageDirectory, 'dist', relativePath, 'index.js'),
        ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
};

/** 判断路径是否落在某个 workspace 包的 src 目录下 */
export const isWorkspaceSourcePath = (absolutePath: string): boolean =>
  SOURCE_SEGMENT_PATTERN.test(absolutePath) && !['.d.ts', '.json'].includes(extname(absolutePath));

const hookEntries = import.meta.url.endsWith('?hook') ? collectWorkspaceDistEntries() : undefined;

/** Node 原生 ESM resolve 钩子：将工作区 @retikz/* 依赖直接解析到已构建的 dist/*.js 产物 */
export const resolve = async (
  specifier: string,
  context: Record<string, unknown>,
  nextResolve: (specifier: string, context: Record<string, unknown>) => Promise<unknown>,
) => {
  if (hookEntries?.has(specifier)) {
    const filePath = resolveDistArtifactPath(specifier, hookEntries);
    return {
      url: pathToFileURL(filePath!).href,
      shortCircuit: true,
    };
  }
  return nextResolve(specifier, context);
};

// 仅当经由 --import 作为加载入口导入时向 Node 注册钩子；作为工具模块导入时不产生副作用
if (import.meta.url.endsWith('?register')) {
  register(`${import.meta.url.slice(0, -'?register'.length)}?hook`);
}
