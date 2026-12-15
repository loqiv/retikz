import type {
  EntityPredicateDefinition,
  EntityRoleDefinition,
  GraphDefinitionOptions,
  GraphThemeDefinition,
  RelationKindDefinition,
  RelationPredicateDefinition,
  RelationRoleDefinition,
} from '../../contract';
import { RetikzGraphError, RetikzGraphErrorCode } from '../../errors';
import type { EntityKindRegistry } from '../entity';
import { resolveEntityKindRegistry, resolveEntityPredicateRegistry, resolveEntityRoleRegistry } from '../entity';
import {
  resolveRelationKindRegistry,
  resolveRelationPredicateRegistry,
  resolveRelationRoleRegistry,
} from '../relation';
import { resolveGraphThemeRegistry } from '../theme';

/** 单次 Graph 编译装配共享的全部已解析注册表 */
export type GraphDefinitionRegistries = Readonly<{
  /** 按角色标识索引的实体角色注册表 */
  entityRoles: ReadonlyMap<string, EntityRoleDefinition>;
  /** 按角色与子类型二级索引的实体子类型注册表 */
  entityKinds: EntityKindRegistry;
  /** 按名称索引的实体谓词注册表 */
  entityPredicates: ReadonlyMap<string, EntityPredicateDefinition>;
  /** 按角色标识索引的关系角色注册表 */
  relationRoles: ReadonlyMap<string, RelationRoleDefinition>;
  /** 按子类型标识索引的关系子类型注册表 */
  relationKinds: ReadonlyMap<string, RelationKindDefinition>;
  /** 按名称索引的关系谓词注册表 */
  relationPredicates: ReadonlyMap<string, RelationPredicateDefinition>;
  /** 按名称索引的 Graph 主题定义注册表 */
  graphThemeDefinitions: ReadonlyMap<string, GraphThemeDefinition>;
}>;

/**
 * 合并单类 Graph 扩展定义时的能力标识与键提取配置
 * @template TDefinition 待合并的扩展定义类型
 */
type MergeDefinitionOptions<TDefinition> = Readonly<{
  /** 当前合并的扩展能力字段名 */
  capability: keyof GraphDefinitionOptions;
  /** 报错信息中使用的能力显示名 */
  label: string;
  /** 提取定义稳定注册键的回调 */
  keyOf: (definition: TDefinition) => string;
}>;

let defaultGraphRegistries: GraphDefinitionRegistries | undefined;

const hasCustomGraphDefinitions = (options: GraphDefinitionOptions): boolean =>
  Boolean(
    options.entityRoles?.length ||
    options.entityKinds?.length ||
    options.entityPredicates?.length ||
    options.relationRoles?.length ||
    options.relationKinds?.length ||
    options.relationPredicates?.length ||
    options.graphThemeDefinitions?.length,
  );

/**
 * 按注册键合并多组定义，相同对象引用自动去重，不同引用视为冲突
 * @template TDefinition 待合并的扩展定义类型
 * @param optionSets 来自各层作用域或宿主的扩展定义集合
 * @param selectDefinitions 从单个配置对象中选取当前类别定义列表的回调
 * @param options 能力标识、报错显示名与注册键提取配置
 * @returns 冻结后的去重定义列表
 */
const mergeDefinitionCollection = <TDefinition>(
  optionSets: ReadonlyArray<GraphDefinitionOptions>,
  selectDefinitions: (options: GraphDefinitionOptions) => ReadonlyArray<TDefinition> | undefined,
  options: MergeDefinitionOptions<TDefinition>,
): ReadonlyArray<TDefinition> => {
  const definitions = new Map<string, TDefinition>();
  const { capability, label, keyOf } = options;

  for (const optionSet of optionSets) {
    for (const definition of selectDefinitions(optionSet) ?? []) {
      const key = keyOf(definition);
      const existing = definitions.get(key);
      if (existing === undefined) {
        definitions.set(key, definition);
        continue;
      }

      if (!Object.is(existing, definition)) {
        throw new RetikzGraphError({
          code: RetikzGraphErrorCode.ProviderDefinitionConflict,
          message: `${label} '${key}' received a different definition object in one provider assembly.`,
          details: { capability, key },
        });
      }
    }
  }

  return Object.freeze([...definitions.values()]);
};

/**
 * 合并多处来源贡献的 Graph 扩展定义，并按对象引用去重
 * @param optionSets 来自各层作用域或宿主的扩展定义集合
 * @returns 合并去重后的扩展定义配置
 * @throws {RetikzGraphError} 同一注册键收到两个不同定义对象时抛出 `GRAPH_PROVIDER_DEFINITION_CONFLICT`
 */
export const mergeGraphDefinitionOptions = (
  optionSets: ReadonlyArray<GraphDefinitionOptions>,
): GraphDefinitionOptions => ({
  entityRoles: mergeDefinitionCollection(optionSets, options => options.entityRoles, {
    capability: 'entityRoles',
    label: 'Entity role',
    keyOf: definition => definition.role,
  }),
  entityKinds: mergeDefinitionCollection(optionSets, options => options.entityKinds, {
    capability: 'entityKinds',
    label: 'Entity kind',
    keyOf: definition => JSON.stringify([definition.role, definition.kind]),
  }),
  entityPredicates: mergeDefinitionCollection(optionSets, options => options.entityPredicates, {
    capability: 'entityPredicates',
    label: 'Entity predicate',
    keyOf: definition => definition.name,
  }),
  relationRoles: mergeDefinitionCollection(optionSets, options => options.relationRoles, {
    capability: 'relationRoles',
    label: 'Relation role',
    keyOf: definition => definition.role,
  }),
  relationKinds: mergeDefinitionCollection(optionSets, options => options.relationKinds, {
    capability: 'relationKinds',
    label: 'Relation kind',
    keyOf: definition => definition.kind,
  }),
  relationPredicates: mergeDefinitionCollection(optionSets, options => options.relationPredicates, {
    capability: 'relationPredicates',
    label: 'Relation predicate',
    keyOf: definition => definition.name,
  }),
  graphThemeDefinitions: mergeDefinitionCollection(optionSets, options => options.graphThemeDefinitions, {
    capability: 'graphThemeDefinitions',
    label: 'Graph theme',
    keyOf: definition => definition.name,
  }),
});

/**
 * 一次性校验并构建全部 Graph 扩展定义注册表
 * @param options 待注册的自定义实体、关系与主题定义，默认为空对象
 * @returns 已校验并可供解析与下沉阶段共享的注册表集合
 * @throws {RetikzGraphError} 存在重复注册、缺失引用或冲突方向定义时抛出对应错误码
 */
export const resolveGraphDefinitionOptions = (options: GraphDefinitionOptions = {}): GraphDefinitionRegistries => {
  if (!hasCustomGraphDefinitions(options)) {
    if (defaultGraphRegistries !== undefined) return defaultGraphRegistries;
    const entityRoles = resolveEntityRoleRegistry();
    const entityKinds = resolveEntityKindRegistry(undefined, entityRoles);
    const entityPredicates = resolveEntityPredicateRegistry(undefined, entityRoles, entityKinds);
    const relationRoles = resolveRelationRoleRegistry();
    const relationKinds = resolveRelationKindRegistry(undefined, relationRoles);
    const relationPredicates = resolveRelationPredicateRegistry(undefined, relationRoles, relationKinds);
    defaultGraphRegistries = {
      entityRoles,
      entityKinds,
      entityPredicates,
      relationRoles,
      relationKinds,
      relationPredicates,
      graphThemeDefinitions: resolveGraphThemeRegistry(),
    };
    return defaultGraphRegistries;
  }

  const entityRoles = resolveEntityRoleRegistry(options.entityRoles);
  const entityKinds = resolveEntityKindRegistry(options.entityKinds, entityRoles);
  const entityPredicates = resolveEntityPredicateRegistry(options.entityPredicates, entityRoles, entityKinds);
  const relationRoles = resolveRelationRoleRegistry(options.relationRoles);
  const relationKinds = resolveRelationKindRegistry(options.relationKinds, relationRoles);
  const relationPredicates = resolveRelationPredicateRegistry(options.relationPredicates, relationRoles, relationKinds);

  return {
    entityRoles,
    entityKinds,
    entityPredicates,
    relationRoles,
    relationKinds,
    relationPredicates,
    graphThemeDefinitions: resolveGraphThemeRegistry(options.graphThemeDefinitions),
  };
};

/**
 * 合并全部 Graph 运行时提供者贡献并构建共享注册表
 * @param contributions 各宿主或嵌入节点提交的扩展定义集合
 * @returns 合并并校验完成的 Graph 注册表集合
 * @throws {RetikzGraphError} 存在定义冲突、重复注册或无效引用时抛出对应错误码
 */
export const resolveGraphRuntimeOptions = (
  contributions: ReadonlyArray<GraphDefinitionOptions>,
): GraphDefinitionRegistries => resolveGraphDefinitionOptions(mergeGraphDefinitionOptions(contributions));
