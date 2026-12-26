import { RetikzCoreError, RetikzCoreErrorCode } from '@retikz/core';
import { RetikzExtensionError, RetikzExtensionErrorCode } from '@retikz/extension';
import type { RetikzError } from '@retikz/foundation';
import { RetikzLayoutError, RetikzLayoutErrorCode } from '@retikz/layout';
import { RetikzReconcilerError, RetikzReconcilerErrorCode } from '@retikz/reconciler';
import { RetikzStandardError, RetikzStandardErrorCode } from '@retikz/standard';

/** 单个可查询 / 可编译领域包在 CLI 中的声明式接入描述 */
export interface CliPackageDescriptor {
  /** 命令行查询使用的包短名 */
  readonly name: string;
  /** 对应的 npm 包名 */
  readonly packageName: string;
  /** 包的能力简介 */
  readonly description: string;
  /** 若该包以复合组件命名空间进入 Scene IR，记录对应 `namespace` */
  readonly compositeNamespace?: string;
  /** 按需加载用于解析组件 Schema 的模块导出 */
  readonly loadSchemaModule: () => Promise<Record<string, unknown>>;
  /** 判断错误是否属于该包可归因的输入/作者错误（映射至 CLI 退出码 3） */
  readonly isInputError?: (error: unknown) => error is RetikzError<string, Record<string, unknown>>;
}

const coreInputErrorCodes = new Set<RetikzCoreErrorCode>([
  RetikzCoreErrorCode.Compile,
  RetikzCoreErrorCode.Resolve,
  RetikzCoreErrorCode.Color,
  RetikzCoreErrorCode.Geometry,
  RetikzCoreErrorCode.Json,
  RetikzCoreErrorCode.Parse,
  RetikzCoreErrorCode.Provider,
  RetikzCoreErrorCode.Schema,
]);

const extensionInputErrorCodes = new Set<RetikzExtensionErrorCode>([
  RetikzExtensionErrorCode.AuthoringInvalid,
  RetikzExtensionErrorCode.GeometryInvalid,
  RetikzExtensionErrorCode.ResolveInvalid,
]);

const layoutInputErrorCodes = new Set<RetikzLayoutErrorCode>([
  RetikzLayoutErrorCode.AuthoringInvalid,
  RetikzLayoutErrorCode.PlacementInvalid,
  RetikzLayoutErrorCode.GeometryInvalid,
]);

const standardInputErrorCodes = new Set<RetikzStandardErrorCode>([
  RetikzStandardErrorCode.AuthoringInvalid,
  RetikzStandardErrorCode.GeometryInvalid,
  RetikzStandardErrorCode.ResolveInvalid,
]);

const reconcilerInputErrorCodes = new Set<RetikzReconcilerErrorCode>([
  RetikzReconcilerErrorCode.Compile,
  RetikzReconcilerErrorCode.Json,
]);

/** CLI 默认接入的领域包清单（`doctor`、`schema` 目录、命名空间定位与错误分类共用单一真源） */
export const CLI_PACKAGES: ReadonlyArray<CliPackageDescriptor> = [
  {
    name: 'core',
    packageName: '@retikz/core',
    description: 'Kernel scenes, nodes, paths, coordinates and scopes.',
    loadSchemaModule: async () => import('@retikz/core'),
    isInputError: (error): error is RetikzCoreError =>
      error instanceof RetikzCoreError && coreInputErrorCodes.has(error.code),
  },
  {
    name: 'extension',
    packageName: '@retikz/extension',
    description: 'Shape, boundary, mark and clip parameters and ribbon paths. See Core for shared fields.',
    loadSchemaModule: async () => import('@retikz/extension'),
    isInputError: (error): error is RetikzExtensionError =>
      error instanceof RetikzExtensionError && extensionInputErrorCodes.has(error.code),
  },
  {
    name: 'layout',
    packageName: '@retikz/layout',
    description: 'Flex, grid, overlay and shared track layouts for scene children.',
    compositeNamespace: 'layout',
    loadSchemaModule: async () => import('@retikz/layout'),
    isInputError: (error): error is RetikzLayoutError =>
      error instanceof RetikzLayoutError && layoutInputErrorCodes.has(error.code),
  },
  {
    name: 'standard',
    packageName: '@retikz/standard',
    description: 'Measured shapes, grids, axes, legends, surfaces, collections and structured cards.',
    compositeNamespace: 'standard',
    loadSchemaModule: async () => {
      const [shape, presentation, collection, block] = await Promise.all([
        import('@retikz/standard/shape'),
        import('@retikz/standard/presentation'),
        import('@retikz/standard/collection'),
        import('@retikz/standard/block'),
      ]);
      return { ...shape, ...presentation, ...collection, ...block };
    },
    isInputError: (error): error is RetikzStandardError =>
      error instanceof RetikzStandardError && standardInputErrorCodes.has(error.code),
  },
];

/** `retikz doctor` 报告版本的完整运行时包名列表 */
export const CLI_RUNTIME_PACKAGE_NAMES: ReadonlyArray<string> = [
  '@retikz/cli',
  ...CLI_PACKAGES.map(pkg => pkg.packageName),
  '@retikz/reconciler',
  '@retikz/render',
];

/** 由包清单派生的复合组件命名空间集合 */
export const CLI_COMPOSITE_NAMESPACES: ReadonlySet<string> = new Set(
  CLI_PACKAGES.flatMap(pkg => (pkg.compositeNamespace === undefined ? [] : [pkg.compositeNamespace])),
);

/** 判断异常是否属于已注册包或 Reconciler 可归因的输入错误（映射至 CLI 退出码 3） */
export const isCliInputError = (error: unknown): error is RetikzError<string, Record<string, unknown>> => {
  if (error instanceof RetikzReconcilerError && reconcilerInputErrorCodes.has(error.code)) {
    return true;
  }
  return CLI_PACKAGES.some(pkg => pkg.isInputError?.(error) === true);
};
