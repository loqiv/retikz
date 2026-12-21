import { defineComposite } from '@retikz/core';
import type {
  CompositeChildHandle,
  CompositeDefinition,
  CompositeSlotTransfer,
  CoreDependencyProvider,
  CoreProviderContribution,
  IRChild,
  LayoutChildHandle,
} from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import type { PropertyPath } from '@retikz/foundation';
import type { ZodType } from 'zod';

import { STANDARD_NAMESPACE } from '../../_shared';
import { layoutSingleChild, composeSingleChild } from '../../_shared/child';
import { defineCodeBlock } from '../code';
import type { IRCodeBlock } from '../code';
import { createCodeBlockDefinition, wrapCodeBlockComposeError } from '../code/composite';
import {
  createBlock,
  createBlockContent,
  createBlockDescription,
  createBlockField,
  createBlockHeader,
  blockPresentationProviders,
  blockProviders,
  createBlockSection,
  createBlockTitle,
} from '../composite';
import { StandardBlockType } from '../constants';
import { pickBlockSurface } from '../surface';
import { CodeEntitySchema } from './schema';
import type {
  CodeEntityKind,
  CodeEntityOptions,
  FunctionBodyField,
  FunctionBodyItem,
  FunctionBodySection,
  IRCodeEntity,
} from './schema';

const ENTITY_THEMES = {
  objectBlock: ['Object', '#2563eb'],
  typeBlock: ['Type', '#2563eb'],
  classBlock: ['Class', '#15803d'],
  instanceBlock: ['Instance', '#15803d'],
  functionBlock: ['Function', '#c2410c'],
  logicBlock: ['Logic', '#7c3aed'],
  packageBlock: ['Package', '#7c3aed'],
  moduleBlock: ['Module', '#7c3aed'],
} as const;

const VISIBILITY_MARKER = { private: '- ', protected: '# ', public: '+ ' } as const;

type FunctionSource = Extract<IRCodeEntity, { type: 'functionBlock' }>;

type BodySource = Extract<IRCodeEntity, { type: 'functionBlock' | 'logicBlock' }>;

type PackageSource = Extract<IRCodeEntity, { type: 'packageBlock' }>;

type ModuleSource = Extract<IRCodeEntity, { type: 'moduleBlock' }>;

type ClassSource = Extract<IRCodeEntity, { type: 'classBlock' }>;

type ModuleEntry = NonNullable<PackageSource['entries']>[number];

type Parameter = NonNullable<FunctionSource['params']>[number];

type SectionKey = NonNullable<IRCodeEntity['sectionOrder']>[number];

type Member = NonNullable<
  ClassSource['attributes'] | Extract<IRCodeEntity, { type: 'instanceBlock' }>['constructors'] | ClassSource['methods']
>[number];

const parameterText = (parameter: Parameter): string => {
  if (typeof parameter === 'string') return parameter;
  const { name, optional, type, defaultValue } = parameter;

  return (
    name + (optional ? '?' : '') + (type ? `: ${type}` : '') + (defaultValue === undefined ? '' : ` = ${defaultValue}`)
  );
};

const signature = (params: Array<Parameter> = [], returns?: string): string =>
  `(${params.map(parameterText).join(', ')})` + (returns ? `: ${returns}` : '');

const callableTextRow = (text: string, prefix: string, fallbackName = ''): IRChild => {
  const start = text.search(/[<(]/u);
  const name = start < 0 ? text : text.slice(0, start).trimEnd();

  return createBlockField({ label: prefix + (name || fallbackName), value: start < 0 ? '' : text.slice(start) });
};

const parameterRow = (parameter: Parameter): IRChild => {
  if (typeof parameter === 'string') {
    const start = parameter.search(/[:=]/u);
    if (start < 0) return createBlockField({ label: parameter, value: '' });

    return createBlockField({
      label: parameter.slice(0, start).trimEnd(),
      value: parameter.slice(start + (parameter[start] === ':' ? 1 : 0)).trimStart(),
    });
  }

  const { id, name, optional, type, defaultValue } = parameter;
  const value = [type, defaultValue === undefined ? undefined : `= ${defaultValue}`]
    .filter(part => part !== undefined)
    .join(' ');

  return createBlockField({ id, label: name + (optional ? '?' : ''), value });
};

const textRow = (row: string | { id?: string; text: string }): IRChild =>
  typeof row === 'string' ? createBlockField({ value: row }) : createBlockField({ id: row.id, value: row.text });

const moduleEntryRow = (entry: ModuleEntry): IRChild => {
  if (typeof entry === 'string') return createBlockField({ value: entry });
  const { id, name, value, direction } = entry;

  return value === undefined
    ? createBlockField({ id, value: name, direction })
    : createBlockField({ id, label: name, value, direction });
};

/** 将包或模块实体的各分组条目转换为 `blockField` 行并写入分区映射 */
const addModuleSections = (source: PackageSource | ModuleSource, sections: Map<SectionKey, Array<IRChild>>): void => {
  const groups: ReadonlyArray<readonly [SectionKey, ReadonlyArray<ModuleEntry> | undefined]> =
    source.type === StandardBlockType.PackageBlock
      ? [
          ['dependencies', source.dependencies],
          ['entries', source.entries],
          ['modules', source.modules],
          ['exports', source.exports],
        ]
      : [
          ['imports', source.imports],
          ['modules', source.modules],
          ['exports', source.exports],
          ['internals', source.internals],
        ];

  for (const [key, rows] of groups) {
    if (rows?.length) sections.set(key, rows.map(moduleEntryRow));
  }
};

const isFunctionBodyField = (item: FunctionBodyItem): item is FunctionBodyField =>
  typeof item === 'object' && !('type' in item);

const isFunctionBodySections = (
  body: NonNullable<FunctionSource['body']>,
): body is { sections: Array<FunctionBodySection> } =>
  typeof body === 'object' && !Array.isArray(body) && 'sections' in body;

const lowerFunctionBodyItem = (item: FunctionBodyItem): IRChild =>
  typeof item === 'string'
    ? createBlockField({ value: item })
    : isFunctionBodyField(item)
      ? createBlockField({ id: item.id, label: item.label, value: item.value, direction: item.direction })
      : item;

const visibilityOf = (member: Member): keyof typeof VISIBILITY_MARKER =>
  typeof member === 'object' ? (member.visibility ?? 'public') : 'public';

/** 将对象、类型、类或实例实体的属性、构造函数与方法分组转换为 `blockField` 行，并按规则决定是否渲染访问修饰符前缀 */
const addMemberSections = (
  source: Exclude<IRCodeEntity, BodySource | PackageSource | ModuleSource>,
  sections: Map<SectionKey, Array<IRChild>>,
): void => {
  const isClass = source.type === StandardBlockType.ClassBlock || source.type === StandardBlockType.InstanceBlock;
  const classSource = source.type === StandardBlockType.ClassBlock ? source : undefined;
  const overloads =
    classSource && Array.isArray(classSource.constructor) && Object.hasOwn(classSource, 'constructor')
      ? classSource.constructor
      : undefined;
  const instanceConstructors = source.type === StandardBlockType.InstanceBlock ? source.constructors : undefined;
  const { attributes, methods } = source;

  const show =
    isClass &&
    (source.showVisibility ??
      [
        attributes,
        classSource?.staticAttributes,
        overloads,
        instanceConstructors,
        methods,
        classSource?.staticMethods,
      ].some(group => group?.some(member => visibilityOf(member) !== 'public')));
  const prefix = (member: Member) => (show ? VISIBILITY_MARKER[visibilityOf(member)] : '');

  const addAttributes = (key: 'attributes' | 'staticAttributes', rows: typeof attributes) => {
    if (!rows?.length) return;
    sections.set(
      key,
      rows.map(member => {
        if (typeof member === 'string') return textRow(prefix(member) + member);
        const { id, name, optional, type, value } = member;
        const label = prefix(member) + name + (optional ? '?' : '');
        if (type === undefined && value === undefined) return textRow({ id, text: label });

        const detail = [type, value === undefined ? undefined : String(value)]
          .filter(part => part !== undefined)
          .join(' = ');

        return createBlockField({ id, label, value: detail });
      }),
    );
  };

  const addMethods = (key: 'methods' | 'staticMethods', rows: typeof methods) => {
    if (!rows?.length) return;
    sections.set(
      key,
      rows.map(member =>
        typeof member === 'string'
          ? callableTextRow(member, prefix(member))
          : createBlockField({
              id: member.id,
              label: prefix(member) + member.name,
              value: signature(member.params, member.returns),
            }),
      ),
    );
  };

  addAttributes('attributes', attributes);
  addAttributes('staticAttributes', classSource?.staticAttributes);

  const constructors = overloads ?? instanceConstructors;
  if (constructors?.length) {
    const isInstance = source.type === StandardBlockType.InstanceBlock;
    const name = isInstance ? (source.className ?? source.name) : 'constructor';
    sections.set(
      isInstance ? 'constructors' : 'constructor',
      constructors.map(member =>
        typeof member === 'string'
          ? callableTextRow(member, prefix(member), name)
          : createBlockField({ id: member.id, label: prefix(member) + name, value: signature(member.params) }),
      ),
    );
  }

  addMethods('methods', methods);
  addMethods('staticMethods', classSource?.staticMethods);
};

const defaultSectionTitle = (key: SectionKey, entityType: CodeEntityKind): string => {
  switch (key) {
    case 'staticAttributes':
      return 'Static Attributes';
    case 'staticMethods':
      return 'Static Methods';
    case 'body':
      return entityType === StandardBlockType.LogicBlock ? 'Logic' : 'Body';
    default:
      return key[0].toUpperCase() + key.slice(1);
  }
};

const defaultSectionFieldDirection = (key: SectionKey): 'column' | undefined => {
  switch (key) {
    case 'methods':
    case 'staticMethods':
    case 'constructor':
    case 'constructors':
      return 'column';
    default:
      return undefined;
  }
};

/** 将内置代码实体展开为 Standard Block 结构树，并记录 `body` 中嵌入式绘图节点的槽位传递映射 */
const expandCodeEntity = (source: IRCodeEntity) => {
  const { name, description, sectionOrder, color, type } = source;
  const templates = 'templates' in source ? source.templates : undefined;
  const sectionIds: Readonly<Record<string, string | undefined>> | undefined = source.sectionIds;
  const sectionTitles: Readonly<Record<string, string | undefined>> | undefined = source.sectionTitles;
  const sectionFootnotes: Readonly<Record<string, string | undefined>> | undefined = source.sectionFootnotes;
  const sectionFieldDirections: Readonly<Record<string, 'row' | 'column' | undefined>> | undefined =
    source.sectionFieldDirections;
  const [label, defaultColor] = ENTITY_THEMES[type];

  const sections = new Map<SectionKey, Array<IRChild>>();
  if (templates?.length) sections.set('templates', templates.map(textRow));

  let bodySections: Array<FunctionBodySection> | undefined;
  switch (source.type) {
    case StandardBlockType.LogicBlock:
    case StandardBlockType.FunctionBlock: {
      if (source.type === StandardBlockType.FunctionBlock && source.params?.length)
        sections.set('params', source.params.map(parameterRow));

      if (source.body !== undefined) {
        if (isFunctionBodySections(source.body)) {
          if (source.body.sections.length) {
            bodySections = source.body.sections;
            sections.set('body', []);
          }
        } else {
          const lines = typeof source.body === 'string' ? [source.body] : source.body;
          if (lines.length) sections.set('body', lines.map(lowerFunctionBodyItem));
        }
      }

      const result = source.type === StandardBlockType.FunctionBlock ? source.returns : undefined;
      if (typeof result === 'object' && 'fields' in result) {
        if (result.fields.length) sections.set('returns', result.fields.map(parameterRow));
      } else if (result !== undefined) {
        sections.set('returns', [textRow(result)]);
      }
      break;
    }
    case StandardBlockType.PackageBlock:
    case StandardBlockType.ModuleBlock:
      addModuleSections(source, sections);
      break;
    case StandardBlockType.TypeBlock:
      if (source.definition) sections.set('definition', [textRow(source.definition)]);
      addMemberSections(source, sections);
      break;
    case StandardBlockType.ObjectBlock:
    case StandardBlockType.ClassBlock:
    case StandardBlockType.InstanceBlock:
      addMemberSections(source, sections);
      break;
  }

  const title =
    source.type === StandardBlockType.InstanceBlock && source.className ? `${name}: ${source.className}` : name;
  const header = createBlockHeader({
    suffix: { type: 'node', text: label },
    children: [
      createBlockTitle({ text: title }),
      ...(description ? [createBlockDescription({ text: description })] : []),
    ],
  });

  const children: Array<IRChild> = [];
  const slots: Array<CompositeSlotTransfer> = [];
  const collectBodySlots = (items: ReadonlyArray<FunctionBodyItem>, path: PropertyPath): void => {
    items.forEach((item, index) => {
      if (typeof item === 'string' || isFunctionBodyField(item)) return;
      slots.push({
        from: [...path, index],
        to: ['children', 1, 'children', children.length, 'children', index],
      });
    });
  };
  const hidden = source.hiddenSectionTitles;
  const hiddenKeys = new Set<SectionKey>(Array.isArray(hidden) ? hidden : []);
  const hasCustomBodyTitle =
    sectionTitles !== undefined && Object.hasOwn(sectionTitles, 'body') && sectionTitles.body !== undefined;

  for (const key of new Set([...(sectionOrder ?? []), ...sections.keys()])) {
    const rows = sections.get(key);
    if (!rows) continue;

    if (key === 'body' && bodySections !== undefined) {
      const defaultDirection =
        sectionFieldDirections && Object.hasOwn(sectionFieldDirections, 'body')
          ? sectionFieldDirections.body
          : undefined;
      const bodyHidden = hidden === true || hiddenKeys.has('body');

      bodySections.forEach((section, sectionIndex) => {
        collectBodySlots(section.items, ['body', 'sections', sectionIndex, 'items']);

        children.push(
          createBlockSection({
            id: section.id,
            title: section.title ?? 'Body',
            footnote: section.footnote,
            fieldDirection: section.fieldDirection ?? defaultDirection,
            hideTitle: section.title === undefined ? true : (section.hideTitle ?? bodyHidden),
            children: section.items.map(lowerFunctionBodyItem),
          }),
        );
      });
      continue;
    }

    if (
      key === 'body' &&
      (source.type === StandardBlockType.FunctionBlock || source.type === StandardBlockType.LogicBlock) &&
      Array.isArray(source.body)
    ) {
      collectBodySlots(source.body, ['body']);
    }

    const customTitle = sectionTitles && Object.hasOwn(sectionTitles, key) ? sectionTitles[key] : undefined;
    const customDirection =
      sectionFieldDirections && Object.hasOwn(sectionFieldDirections, key) ? sectionFieldDirections[key] : undefined;

    children.push(
      createBlockSection({
        id: sectionIds && Object.hasOwn(sectionIds, key) ? sectionIds[key] : undefined,
        title: customTitle ?? defaultSectionTitle(key, source.type),
        footnote: sectionFootnotes && Object.hasOwn(sectionFootnotes, key) ? sectionFootnotes[key] : undefined,
        fieldDirection: customDirection ?? defaultSectionFieldDirection(key),
        hideTitle:
          hidden === undefined
            ? key === 'templates' ||
              key === 'constructor' ||
              (source.type === StandardBlockType.LogicBlock && !hasCustomBodyTitle)
            : hidden === true || hiddenKeys.has(key),
        children: rows,
      }),
    );
  }

  const bodyChildren: Array<IRChild> = [header, ...(children.length ? [createBlockContent({ children })] : [])];
  const surface = pickBlockSurface(source);

  return {
    children: bodyChildren,
    node: createBlock({
      ...surface,
      color: color ?? defaultColor,
      children: bodyChildren,
    }),
    slots,
  };
};

const BODY_ENTITY_TYPES: ReadonlySet<CodeEntityKind> = new Set([
  StandardBlockType.FunctionBlock,
  StandardBlockType.LogicBlock,
]);

const definitions: ReadonlyArray<CompositeDefinition<IRCodeEntity, CompositeChildHandle, LayoutChildHandle>> =
  CodeEntitySchema.options.map(schema => {
    const entityType = ('options' in schema ? schema.options[0] : schema).shape.type.value;
    if (!BODY_ENTITY_TYPES.has(entityType)) {
      const [, defaultColor] = ENTITY_THEMES[entityType];
      return createCodeBlockDefinition(
        defineCodeBlock({
          namespace: STANDARD_NAMESPACE,
          type: entityType,
          schema: schema as ZodType<IRCodeEntity & IRCodeBlock>,
          resolveTokens: () => ({ accentColor: defaultColor }),
          compose: source => expandCodeEntity(source).children,
        }),
      ) as CompositeDefinition<IRCodeEntity, CompositeChildHandle, LayoutChildHandle>;
    }

    return defineComposite<
      typeof STANDARD_NAMESPACE,
      CodeEntityKind,
      IRCodeEntity,
      CompositeChildHandle,
      LayoutChildHandle
    >({
      namespace: STANDARD_NAMESPACE,
      type: entityType,
      schema,
      layout: layoutSingleChild,
      compose: composeSingleChild,
      prepare: (source, context) => {
        try {
          const { node, slots } = expandCodeEntity(source);
          return context.getOrCreateChild('entity', () => context.transferChild(node, slots));
        } catch (cause) {
          throw wrapCodeBlockComposeError(STANDARD_NAMESPACE, entityType, source.id, cause);
        }
      },
    });
  });

const providers: Array<CoreDependencyProvider> = definitions.map(definition => ({
  key: { capability: 'composite', namespace: STANDARD_NAMESPACE, type: definition.type },
  dependencies: blockProviders.map(provider => provider.key),
  makeDefinition: () => definition,
}));

/**
 * 内置代码实体结构块家族的 Core 能力贡献
 * @description 打包全部 8 种内置代码实体（对象、类型、类、实例、函数、逻辑、包、模块）的复合组件提供者，
 * 以及它们依赖的 Block 部件、网格布局、弹性布局、表面与路径裁剪提供者
 */
export const codeEntityProviderContribution: CoreProviderContribution = {
  roots: providers.map(provider => provider.key),
  providers: [
    ...providers,
    ...blockProviders,
    // 内置实体按布局到外框的顺序提供依赖
    ...blockPresentationProviders.toReversed(),
    pathClipProvider,
  ],
};

/**
 * 创建具体对象结构块（`objectBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'objectBlock'`
 * @param options 对象结构块的名称、属性、方法及分区外观配置
 * @returns 完整的 `objectBlock` IR 节点
 */
export const createObjectBlock = (
  options: CodeEntityOptions<typeof StandardBlockType.ObjectBlock>,
): Extract<IRCodeEntity, { type: typeof StandardBlockType.ObjectBlock }> => ({
  ...options,
  namespace: STANDARD_NAMESPACE,
  type: StandardBlockType.ObjectBlock,
});

/**
 * 创建类型声明结构块（`typeBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'typeBlock'`
 * @param options 类型结构块的名称、表达式定义或结构成员及分区外观配置
 * @returns 完整的 `typeBlock` IR 节点
 */
export const createTypeBlock = (
  options: CodeEntityOptions<typeof StandardBlockType.TypeBlock>,
): Extract<IRCodeEntity, { type: typeof StandardBlockType.TypeBlock }> => ({
  ...options,
  namespace: STANDARD_NAMESPACE,
  type: StandardBlockType.TypeBlock,
});

/**
 * 创建类定义结构块（`classBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'classBlock'`
 * @param options 类结构块的名称、实例与静态成员、构造函数及分区外观配置
 * @returns 完整的 `classBlock` IR 节点
 */
export const createClassBlock = (
  options: CodeEntityOptions<typeof StandardBlockType.ClassBlock>,
): Extract<IRCodeEntity, { type: typeof StandardBlockType.ClassBlock }> => ({
  ...options,
  namespace: STANDARD_NAMESPACE,
  type: StandardBlockType.ClassBlock,
});

/**
 * 创建类实例结构块（`instanceBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'instanceBlock'`
 * @param options 实例结构块的名称、所属类名、状态属性、构造信息及分区外观配置
 * @returns 完整的 `instanceBlock` IR 节点
 */
export const createInstanceBlock = (
  options: CodeEntityOptions<typeof StandardBlockType.InstanceBlock>,
): Extract<IRCodeEntity, { type: typeof StandardBlockType.InstanceBlock }> => ({
  ...options,
  namespace: STANDARD_NAMESPACE,
  type: StandardBlockType.InstanceBlock,
});

/**
 * 创建函数结构块（`functionBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'functionBlock'`
 * @param options 函数结构块的名称、泛型、形参、逻辑区、返回值及分区外观配置
 * @returns 完整的 `functionBlock` IR 节点
 */
export const createFunctionBlock = (
  options: CodeEntityOptions<typeof StandardBlockType.FunctionBlock>,
): Extract<IRCodeEntity, { type: typeof StandardBlockType.FunctionBlock }> => ({
  ...options,
  namespace: STANDARD_NAMESPACE,
  type: StandardBlockType.FunctionBlock,
});

/**
 * 创建独立逻辑结构块（`logicBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'logicBlock'`
 * @param options 逻辑结构块的名称、逻辑体及分区外观配置
 * @returns 完整的 `logicBlock` IR 节点
 */
export const createLogicBlock = (
  options: CodeEntityOptions<typeof StandardBlockType.LogicBlock>,
): Extract<IRCodeEntity, { type: typeof StandardBlockType.LogicBlock }> => ({
  ...options,
  namespace: STANDARD_NAMESPACE,
  type: StandardBlockType.LogicBlock,
});

/**
 * 创建分发包结构块（`packageBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'packageBlock'`
 * @param options 包结构块的名称、依赖、入口、子模块、导出及分区外观配置
 * @returns 完整的 `packageBlock` IR 节点
 */
export const createPackageBlock = (
  options: CodeEntityOptions<typeof StandardBlockType.PackageBlock>,
): Extract<IRCodeEntity, { type: typeof StandardBlockType.PackageBlock }> => ({
  ...options,
  namespace: STANDARD_NAMESPACE,
  type: StandardBlockType.PackageBlock,
});

/**
 * 创建模块结构块（`moduleBlock`）IR 节点，自动补齐 `namespace: 'standard'` 与 `type: 'moduleBlock'`
 * @param options 模块结构块的名称、导入、子模块、导出、内部成员及分区外观配置
 * @returns 完整的 `moduleBlock` IR 节点
 */
export const createModuleBlock = (
  options: CodeEntityOptions<typeof StandardBlockType.ModuleBlock>,
): Extract<IRCodeEntity, { type: typeof StandardBlockType.ModuleBlock }> => ({
  ...options,
  namespace: STANDARD_NAMESPACE,
  type: StandardBlockType.ModuleBlock,
});
