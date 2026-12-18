import type { PathDefinition, AnyPathDefinition, PathLayoutPart } from '../contract';
import { definePath } from '../contract';
import type { IRPathBase } from '../schemas';
import { BuiltinPath, StrokePathSchema } from '../schemas';
import { buildProviderRegistry } from './registry';

/** 内置描边与外部定义使用同一组布局及绘制能力 */
export const strokePath: PathDefinition<IRPathBase, PathLayoutPart<'stroke'>> = definePath<
  IRPathBase,
  PathLayoutPart<'stroke'>
>({
  name: BuiltinPath.Stroke,
  schema: StrokePathSchema,
  layout: ({ layoutStroke }) => {
    const part = layoutStroke();
    return part === null ? null : { boundsPoints: part.boundsPoints, outputInput: part };
  },
  emit: ({ emitPart }, part) => emitPart(part),
});

/** 内置 path provider 注册项 */
export const BUILTIN_PATHS: ReadonlyMap<string, AnyPathDefinition> = new Map([[strokePath.name, strokePath]]);

const keyOfPath = (definition: AnyPathDefinition): string => definition.name;

/**
 * 构建路径（path）定义注册表（内置描边路径先注册，自定义路径后注册）
 * @param paths 可选的自定义路径定义列表
 * @returns 按名称索引的只读路径注册表
 * @throws 存在重复名称时抛出 `RetikzCoreError`
 */
export const resolvePathRegistry = (paths?: ReadonlyArray<AnyPathDefinition>): ReadonlyMap<string, AnyPathDefinition> =>
  buildProviderRegistry({
    capability: 'path',
    builtins: BUILTIN_PATHS,
    custom: paths,
    keyOf: keyOfPath,
  });
