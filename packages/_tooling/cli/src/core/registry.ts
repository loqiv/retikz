import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { SceneSchema } from '@retikz/core';

import { isRetikzCliError, RetikzCliError, RetikzCliErrorCode } from './error.js';
import { selectSchema } from './schema-query.js';

/** CLI 查询目录中的单个包摘要 */
export interface SchemaPackageSummary {
  /** 命令行查询使用的包短名 */
  name: string;
  /** 对应的 npm 包名 */
  packageName: string;
  /** 包的能力简介 */
  description: string;
}

/** `retikz schema` 的返回结构 */
export interface SchemaPackagesResult {
  /** 当前 CLI 支持查询的包列表 */
  packages: Array<SchemaPackageSummary>;
}

/** 功能包清单中的单个组件摘要 */
export interface SchemaCatalogEntry {
  /** 组件查询名 */
  name: string;
  /** 组件用途简介 */
  description: string;
}

/** `retikz schema <package>` 的返回结构 */
export interface SchemaCatalogResult {
  /** 已解析的 npm 包名 */
  packageName: string;
  /** 实际解析到的包版本 */
  version: string;
  /** 按名称排序的可查询组件列表 */
  schemas: Array<SchemaCatalogEntry>;
}

/** `retikz schema <package> <name>` 的返回结构 */
export interface SchemaDetailResult {
  /** 已解析的 npm 包名 */
  packageName: string;
  /** 实际解析到的包版本 */
  version: string;
  /** 查询命中的组件名 */
  name: string;
  /** 组件用途简介 */
  description: string;
  /** 输入侧属性视图；depth 为 0 时提供完整契约 */
  schema: Record<string, unknown>;
}

/** `retikz schema <package> <name> --path <p1,p2>` 批量路径查询的返回结构 */
export interface SchemaPathsDetailResult {
  /** 已解析的 npm 包名 */
  packageName: string;
  /** 实际解析到的包版本 */
  version: string;
  /** 查询命中的组件名 */
  name: string;
  /** 组件用途简介 */
  description: string;
  /** 按请求路径映射的输入侧属性视图；depth 为 0 时提供完整契约 */
  paths: Record<string, Record<string, unknown>>;
}

/** 批量组件查询中的单个组件 Schema 详情 */
export interface SchemaBatchEntry {
  /** 查询命中的组件名 */
  name: string;
  /** 组件用途简介 */
  description: string;
  /** 输入侧属性视图；depth 为 0 时提供完整契约 */
  schema: Record<string, unknown>;
}

/** `retikz schema <package> <name1> <name2>` 批量组件查询的返回结构 */
export interface SchemaBatchDetailResult {
  /** 已解析的 npm 包名 */
  packageName: string;
  /** 实际解析到的包版本 */
  version: string;
  /** 按请求顺序返回的组件 Schema 详情列表 */
  schemas: Array<SchemaBatchEntry>;
}

/** `describeSchema` 查询的联合结果 */
export type SchemaDescriptionResult =
  | SchemaPackagesResult
  | SchemaCatalogResult
  | SchemaDetailResult
  | SchemaPathsDetailResult
  | SchemaBatchDetailResult;

interface CatalogEntry {
  description: string;
  schema: string;
}

const PACKAGES = [
  {
    name: 'core',
    packageName: '@retikz/core',
    description: 'Kernel scenes, nodes, paths, coordinates and scopes.',
    load: async (): Promise<Record<string, unknown>> => import('@retikz/core'),
  },
  {
    name: 'extension',
    packageName: '@retikz/extension',
    description: 'Shape, boundary, mark and clip parameters and ribbon paths. See Core for shared fields.',
    load: async (): Promise<Record<string, unknown>> => import('@retikz/extension'),
  },
  {
    name: 'layout',
    packageName: '@retikz/layout',
    description: 'Flex, grid, overlay and shared track layouts for scene children.',
    load: async (): Promise<Record<string, unknown>> => import('@retikz/layout'),
  },
  {
    name: 'standard',
    packageName: '@retikz/standard',
    description: 'Measured shapes, grids, axes, legends, surfaces, collections and structured cards.',
    load: async (): Promise<Record<string, unknown>> => {
      const [shape, presentation, collection, block] = await Promise.all([
        import('@retikz/standard/shape'),
        import('@retikz/standard/presentation'),
        import('@retikz/standard/collection'),
        import('@retikz/standard/block'),
      ]);
      return { ...shape, ...presentation, ...collection, ...block };
    },
  },
] as const;

/** CLI 当前注册的可查询包短名列表 */
export const supportedPackageNames = (): Array<string> => PACKAGES.map(pkg => pkg.name);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isStringList = (value: string | ReadonlyArray<string> | undefined): value is ReadonlyArray<string> =>
  Array.isArray(value);

const isNonBlankString = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

const requirePackageMetadata = (name: string, startDirectory: string): { directory: string; version: string } => {
  let directory = startDirectory;

  for (;;) {
    try {
      const pkg = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
      if (pkg.name === name && typeof pkg.version === 'string') return { directory, version: pkg.version };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }

    const parent = dirname(directory);
    if (parent === directory) {
      throw new RetikzCliError({
        code: RetikzCliErrorCode.Metadata,
        message: `Cannot locate metadata for ${name}.`,
      });
    }
    directory = parent;
  }
};

/** 由实际解析到的公开入口定位包元数据，不假设 node_modules 或 pnpm 布局 */
export const installedPackage = (name: string): { directory: string; version: string } => {
  if (name === '@retikz/cli') {
    return requirePackageMetadata(name, dirname(fileURLToPath(import.meta.url)));
  }

  const entry = name === '@retikz/render' ? '@retikz/render/svg' : name;
  return requirePackageMetadata(name, dirname(fileURLToPath(import.meta.resolve(entry))));
};

const throwCliRegistryError = (receiptCode: string, message: string, exitCode: number, cause?: unknown): never => {
  throw new RetikzCliError({
    code: exitCode === 2 ? RetikzCliErrorCode.Argument : RetikzCliErrorCode.Metadata,
    message,
    details: { exitCode, receiptCode },
    cause,
  });
};

const createCatalogInternalError = (
  packageName: string,
  version: string,
  target: string,
  reason: string,
  cause?: unknown,
): never =>
  throwCliRegistryError(
    'INTERNAL',
    `Invalid schema catalog or definition in ${packageName}@${version}: ${target}. ${reason}`,
    1,
    cause,
  );

const readCatalogComponents = (
  catalogPath: string,
  packageName: string,
  version: string,
  target: string,
): Record<string, CatalogEntry> => {
  const parsed: unknown = JSON.parse(readFileSync(catalogPath, 'utf8'));
  if (!isRecord(parsed) || !isRecord(parsed.components)) {
    return createCatalogInternalError(packageName, version, target, 'Schema catalog must define a components object.');
  }

  const components: Record<string, CatalogEntry> = Object.create(null);
  for (const [key, entry] of Object.entries(parsed.components)) {
    if (!isRecord(entry) || !isNonBlankString(entry.description) || !isNonBlankString(entry.schema)) {
      return createCatalogInternalError(packageName, version, target, `Invalid schema catalog entry '${key}'.`);
    }
    components[key] = { description: entry.description, schema: entry.schema };
  }

  return components;
};

/**
 * 查询当前 CLI 支持的功能包目录
 * @param packageId 省略或传 `undefined` 时返回受支持的包目录
 * @returns 包目录列表
 */
export function describeSchema(packageId?: undefined): Promise<SchemaPackagesResult>;
/**
 * 查询指定功能包的可查询组件目录
 * @param packageId 包短名
 * @param name 省略或传 `undefined` 时返回该包可查询组件目录
 * @returns 该包的可查询组件目录
 */
export function describeSchema(packageId: string, name?: undefined): Promise<SchemaCatalogResult>;
/**
 * 按已安装功能包的公开目录查询指定组件的输入侧 JSON Schema，不从用户输入推导导出名
 * @param packageId 包短名
 * @param name 组件查询名
 * @param options 作者属性路径与展开深度，默认一级，0 表示完整契约
 * @returns 指定组件的 JSON Schema 描述
 */
export function describeSchema(
  packageId: string,
  name: string,
  options?: Readonly<{ path?: string; depth?: number }>,
): Promise<SchemaDetailResult>;
/**
 * 一次加载同一组件的输入侧 JSON Schema，按多条作者属性路径返回独立视图
 * @param packageId 包短名
 * @param name 组件查询名
 * @param options 作者属性路径列表与展开深度，默认一级，0 表示完整契约
 * @returns 按路径映射的组件 JSON Schema 描述
 */
export function describeSchema(
  packageId: string,
  name: string,
  options: Readonly<{ paths: ReadonlyArray<string>; depth?: number }>,
): Promise<SchemaPathsDetailResult>;
/**
 * 批量查询同一功能包内多个组件的输入侧 JSON Schema
 * @param packageId 包短名
 * @param names 组件查询名列表
 * @param options 展开深度，默认一级，0 表示完整契约
 * @returns 按请求顺序返回的组件 JSON Schema 描述列表
 */
export function describeSchema(
  packageId: string,
  names: ReadonlyArray<string>,
  options?: Readonly<{ depth?: number }>,
): Promise<SchemaBatchDetailResult>;
export async function describeSchema(
  packageId?: string,
  name?: string | ReadonlyArray<string>,
  options: Readonly<{ path?: string; paths?: ReadonlyArray<string>; depth?: number }> = {},
): Promise<SchemaDescriptionResult> {
  const depth = options.depth ?? 1;
  if (!Number.isSafeInteger(depth) || depth < 0)
    return throwCliRegistryError('ARGUMENT', 'depth must be a non-negative integer.', 2);
  if (options.path !== undefined && options.paths !== undefined) {
    return throwCliRegistryError('ARGUMENT', 'Cannot specify both path and paths.', 2);
  }
  const hasQueryOption = options.path !== undefined || options.paths !== undefined || options.depth !== undefined;
  if ((!packageId || name === undefined) && hasQueryOption) {
    return throwCliRegistryError('ARGUMENT', 'Schema query options require a package and component name.', 2);
  }
  if (isStringList(name)) {
    if (name.length === 0) {
      return throwCliRegistryError('ARGUMENT', 'Batch schema query requires at least one component name.', 2);
    }
    if (options.path !== undefined || options.paths !== undefined) {
      return throwCliRegistryError('ARGUMENT', '--path cannot be combined with multiple schema names.', 2);
    }
    const seen = new Set<string>();
    for (const item of name) {
      if (seen.has(item)) {
        return throwCliRegistryError('ARGUMENT', `Duplicate schema name '${item}'.`, 2);
      }
      seen.add(item);
    }
  } else if (options.paths !== undefined) {
    if (options.paths.length === 0) {
      return throwCliRegistryError('ARGUMENT', 'Batch path query requires at least one property path.', 2);
    }
    const seen = new Set<string>();
    for (const item of options.paths) {
      if (seen.has(item)) {
        return throwCliRegistryError('ARGUMENT', `Duplicate property path '${item}'.`, 2);
      }
      seen.add(item);
    }
  }
  if (packageId === undefined) {
    return {
      packages: PACKAGES.map(({ name: id, packageName, description }) => ({ name: id, packageName, description })),
    };
  }

  const pkg = PACKAGES.find(item => item.name === packageId);
  if (!pkg) {
    return throwCliRegistryError(
      'UNKNOWN_PACKAGE',
      `Unknown package '${packageId}'. Run 'retikz schema' to list packages.`,
      2,
    );
  }

  const { packageName } = pkg;
  let catalogPath: string;
  let version: string;

  try {
    const installed = installedPackage(packageName);
    version = installed.version;
    catalogPath = join(installed.directory, 'skills', `retikz-${pkg.name}`, 'manifest.json');
  } catch (error) {
    return throwCliRegistryError(
      'PACKAGE_UNAVAILABLE',
      `Cannot resolve a compatible installation of ${packageName}.`,
      4,
      error,
    );
  }

  const target = isStringList(name) ? name.join(',') : (name ?? 'index');
  try {
    const components = readCatalogComponents(catalogPath, packageName, version, target);

    if (name === undefined) {
      return {
        packageName,
        version,
        schemas: Object.keys(components)
          .sort()
          .map(key => ({ name: key, description: components[key].description })),
      };
    }

    const loadComponentSchema = (
      componentName: string,
      module: Record<string, unknown>,
    ): { description: string; full: ReturnType<typeof SceneSchema.toJSONSchema> } => {
      if (!Object.hasOwn(components, componentName)) {
        return throwCliRegistryError(
          'UNKNOWN_SCHEMA',
          `Unknown schema '${componentName}' in ${packageName}. Run 'retikz schema ${packageId}' to list schemas.`,
          2,
        );
      }
      const component = components[componentName];
      // 形状与宽度函数的参数契约随公开 Definition 导出，不复制 Schema 或遍历任意对象路径。
      const params = component.schema.endsWith('.paramsSchema');
      const source = module[params ? component.schema.slice(0, -'.paramsSchema'.length) : component.schema];
      const schema = (params && isRecord(source) ? source.paramsSchema : source) as typeof SceneSchema | undefined;
      if (!schema || typeof schema.toJSONSchema !== 'function') {
        return createCatalogInternalError(
          packageName,
          version,
          componentName,
          `Missing Zod schema export '${component.schema}'.`,
        );
      }
      return {
        description: component.description,
        full: schema.toJSONSchema({ io: 'input', reused: 'ref', unrepresentable: 'any' }),
      };
    };

    if (isStringList(name)) {
      for (const componentName of name) {
        if (!Object.hasOwn(components, componentName)) {
          return throwCliRegistryError(
            'UNKNOWN_SCHEMA',
            `Unknown schema '${componentName}' in ${packageName}. Run 'retikz schema ${packageId}' to list schemas.`,
            2,
          );
        }
      }
      const module = await pkg.load();
      const schemas: Array<SchemaBatchEntry> = [];
      for (const componentName of name) {
        const { description, full } = loadComponentSchema(componentName, module);
        const selected = selectSchema(full, undefined, depth);
        if (!selected) {
          return createCatalogInternalError(packageName, version, componentName, 'Failed to build schema view.');
        }
        schemas.push({ name: componentName, description, schema: selected });
      }
      return { packageName, version, schemas };
    }

    if (!Object.hasOwn(components, name)) {
      return throwCliRegistryError(
        'UNKNOWN_SCHEMA',
        `Unknown schema '${name}' in ${packageName}. Run 'retikz schema ${packageId}' to list schemas.`,
        2,
      );
    }

    const module = await pkg.load();
    const { description, full } = loadComponentSchema(name, module);

    if (options.paths !== undefined) {
      const paths: Record<string, Record<string, unknown>> = {};
      for (const fieldPath of options.paths) {
        const selected = selectSchema(full, fieldPath, depth);
        if (!selected) {
          return throwCliRegistryError(
            'UNKNOWN_SCHEMA_PATH',
            `Unknown property path '${fieldPath}' in ${packageId}.${name}.`,
            2,
          );
        }
        paths[fieldPath] = selected;
      }
      return { packageName, version, name, description, paths };
    }

    const selected = selectSchema(full, options.path, depth);
    if (!selected)
      return throwCliRegistryError(
        'UNKNOWN_SCHEMA_PATH',
        `Unknown property path '${options.path}' in ${packageId}.${name}.`,
        2,
      );
    return {
      packageName,
      version,
      name,
      description,
      schema: selected,
    };
  } catch (error) {
    if (isRetikzCliError(error)) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    return createCatalogInternalError(packageName, version, target, reason, error);
  }
}
