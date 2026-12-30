import type { PropertyPath } from '@retikz/foundation';
import { RetikzStandardError, RetikzStandardErrorCode, STANDARD_NAMESPACE } from '@retikz/standard';
import {
  codeEntityProviderContribution,
  createClassBlock,
  createFunctionBlock,
  createInstanceBlock,
  createLogicBlock,
  createModuleBlock,
  createObjectBlock,
  createPackageBlock,
  createTypeBlock,
  StandardBlockType,
} from '@retikz/standard/block';
import type {
  InputCodeEntityConfig,
  FunctionBody,
  FunctionBodyField,
  FunctionBodyItem,
  IRCodeEntity,
} from '@retikz/standard/block';
import { embed } from '@retikz/vanilla';
import type { InputChild, InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

/**
 * `functionBlock` 的 Vanilla 创建选项，沿用函数结构块的全部配置并扩展逻辑区以支持嵌入 Vanilla 子图元
 * @description 传入的 `body` 可为纯文本、混合行项数组或按子分区组织的结构，其中嵌入的 Vanilla 子图元会在场景归一化阶段转换为 Core IR
 */
export type FunctionBlockOptions = Omit<InputCodeEntityConfig<'functionBlock'>, 'body'> & {
  /** 函数逻辑区内容，支持纯文本、结构化字段、Vanilla 绘图节点或按子分区组织的混合列表 */
  body?: FunctionBody<InputChild>;
};

/**
 * `logicBlock` 的 Vanilla 创建选项，沿用独立逻辑结构块的全部配置并扩展逻辑区以支持嵌入 Vanilla 子图元
 * @description 传入的 `body` 可为纯文本、混合行项数组或按子分区组织的结构，其中嵌入的 Vanilla 子图元会在场景归一化阶段转换为 Core IR
 */
export type LogicBlockOptions = Omit<InputCodeEntityConfig<'logicBlock'>, 'body'> & {
  /** 逻辑主体内容，支持纯文本、结构化字段、Vanilla 绘图节点或按子分区组织的混合列表 */
  body?: FunctionBody<InputChild>;
};

/** 判断逻辑区行项是否为不含 `type` 与 `adapter` 标识的结构化键值字段 */
const isFunctionBodyField = (row: FunctionBodyItem<InputChild>): row is FunctionBodyField =>
  typeof row === 'object' && !('type' in row) && !('adapter' in row);

/** 判断逻辑区行项是否为需要经场景上下文归一化的 Vanilla 嵌入绘图节点 */
const isFunctionBodyDrawing = (row: FunctionBodyItem<InputChild>): row is InputChild =>
  typeof row !== 'string' && !isFunctionBodyField(row);

/** 为不含逻辑区嵌入子图元的代码实体构造直接下沉的 Vanilla 嵌入适配器 */
const createEntityAdapter = <TProps>(
  kind: string,
  build: (props: TProps) => IRCodeEntity,
): InputEmbedAdapter<TProps> => ({
  kind,
  lower: props => ({ node: build(props), providerDependencies: codeEntityProviderContribution }),
});

/** 为支持在 `body` 内嵌入 Vanilla 子图元的代码实体（`functionBlock`/`logicBlock`）构造嵌入适配器；存在嵌入绘图节点时经 `context.normalizeChildren` 归一化、合并依赖并重映射运行时输入路径，缺少 `normalizeChildren` 时抛出 `AuthoringInvalid` 错误 */
const createBodyEntityAdapter = <TOptions extends { body?: FunctionBody<InputChild> }>(
  kind: string,
  entityType: 'functionBlock' | 'logicBlock',
  build: (props: Omit<TOptions, 'body'> & { body?: FunctionBody }) => IRCodeEntity,
): InputEmbedAdapter<TOptions> => ({
  kind,
  lower({ body, ...rest }, context) {
    if (body === undefined || typeof body === 'string') {
      return {
        node: build({ ...rest, ...(body === undefined ? {} : { body }) }),
        providerDependencies: codeEntityProviderContribution,
      };
    }

    const drawingPaths: Array<PropertyPath> = [];
    const drawings: Array<InputChild> = [];

    const collectDrawings = (items: ReadonlyArray<FunctionBodyItem<InputChild>>, path: PropertyPath): void => {
      items.forEach((item, index) => {
        if (!isFunctionBodyDrawing(item)) return;
        drawings.push(item);
        drawingPaths.push([...path, index]);
      });
    };
    if (Array.isArray(body)) collectDrawings(body, ['body']);
    else
      body.sections.forEach((section, index) => collectDrawings(section.items, ['body', 'sections', index, 'items']));

    if (drawings.length === 0) {
      return {
        node: build({ ...rest, body: body as FunctionBody }),
        providerDependencies: codeEntityProviderContribution,
      };
    }

    if (!context.normalizeChildren) {
      throw new RetikzStandardError({
        code: RetikzStandardErrorCode.AuthoringInvalid,
        details: { type: entityType },
        message: 'Body drawings require a normalizeScene context.',
      });
    }

    const nested = context.normalizeChildren(drawings);
    let cursor = 0;
    const normalizeItem = (item: FunctionBodyItem<InputChild>): FunctionBodyItem =>
      isFunctionBodyDrawing(item) ? nested.children[cursor++] : item;
    const normalizedBody: FunctionBody = Array.isArray(body)
      ? body.map(normalizeItem)
      : {
          sections: body.sections.map(section => ({
            ...section,
            items: section.items.map(normalizeItem),
          })),
        };

    return {
      node: build({ ...rest, body: normalizedBody }),
      providerDependencies: {
        roots: [...codeEntityProviderContribution.roots, ...nested.providerDependencies.roots],
        providers: [...codeEntityProviderContribution.providers, ...nested.providerDependencies.providers],
      },
      runtimeInputs: nested.runtimeInputs?.map(({ path, input }) => ({
        input,
        path: [...drawingPaths[Number(path[0])], ...path.slice(1)],
      })),
      authoringSites: nested.authoringSites,
    };
  },
});

/** 将具体对象结构块选项下沉为 `objectBlock` IR 节点并附带代码实体 provider 依赖的 Vanilla 嵌入适配器 */
export const objectBlockInputEmbedAdapter = createEntityAdapter(
  `${STANDARD_NAMESPACE}.${StandardBlockType.ObjectBlock}`,
  createObjectBlock,
);

/** 将类型声明结构块选项下沉为 `typeBlock` IR 节点并附带代码实体 provider 依赖的 Vanilla 嵌入适配器 */
export const typeBlockInputEmbedAdapter = createEntityAdapter(
  `${STANDARD_NAMESPACE}.${StandardBlockType.TypeBlock}`,
  createTypeBlock,
);

/** 将类定义结构块选项下沉为 `classBlock` IR 节点并附带代码实体 provider 依赖的 Vanilla 嵌入适配器 */
export const classBlockInputEmbedAdapter = createEntityAdapter(
  `${STANDARD_NAMESPACE}.${StandardBlockType.ClassBlock}`,
  createClassBlock,
);

/** 将类实例结构块选项下沉为 `instanceBlock` IR 节点并附带代码实体 provider 依赖的 Vanilla 嵌入适配器 */
export const instanceBlockInputEmbedAdapter = createEntityAdapter(
  `${STANDARD_NAMESPACE}.${StandardBlockType.InstanceBlock}`,
  createInstanceBlock,
);

/** 将分发包结构块选项下沉为 `packageBlock` IR 节点并附带代码实体 provider 依赖的 Vanilla 嵌入适配器 */
export const packageBlockInputEmbedAdapter = createEntityAdapter(
  `${STANDARD_NAMESPACE}.${StandardBlockType.PackageBlock}`,
  createPackageBlock,
);

/** 将模块结构块选项下沉为 `moduleBlock` IR 节点并附带代码实体 provider 依赖的 Vanilla 嵌入适配器 */
export const moduleBlockInputEmbedAdapter = createEntityAdapter(
  `${STANDARD_NAMESPACE}.${StandardBlockType.ModuleBlock}`,
  createModuleBlock,
);

/**
 * 将函数结构块选项下沉为 `functionBlock` IR 节点的 Vanilla 嵌入适配器
 * @description 当 `body` 中包含 Vanilla 嵌入式绘图节点时，会调用场景上下文的 `normalizeChildren` 统一归一化、回填原位置、
 * 合并嵌套 provider 依赖并重映射运行时输入路径；若此时缺少 `normalizeChildren`，将抛出 `AuthoringInvalid` 类型的 `RetikzStandardError`
 */
export const functionBlockInputEmbedAdapter = createBodyEntityAdapter<FunctionBlockOptions>(
  `${STANDARD_NAMESPACE}.${StandardBlockType.FunctionBlock}`,
  StandardBlockType.FunctionBlock,
  createFunctionBlock,
);

/**
 * 将独立逻辑结构块选项下沉为 `logicBlock` IR 节点的 Vanilla 嵌入适配器
 * @description 当 `body` 中包含 Vanilla 嵌入式绘图节点时，会调用场景上下文的 `normalizeChildren` 统一归一化、回填原位置、
 * 合并嵌套 provider 依赖并重映射运行时输入路径；若此时缺少 `normalizeChildren`，将抛出 `AuthoringInvalid` 类型的 `RetikzStandardError`
 */
export const logicBlockInputEmbedAdapter = createBodyEntityAdapter<LogicBlockOptions>(
  `${STANDARD_NAMESPACE}.${StandardBlockType.LogicBlock}`,
  StandardBlockType.LogicBlock,
  createLogicBlock,
);

/**
 * 创建具体对象结构块的 Vanilla 嵌入节点，用于展示实例属性、当前值以及可选的方法与泛型参数
 * @param options 对象结构块配置，指定 `id` 时会同时作为嵌入节点与编译后节点的标识
 * @returns 绑定 `objectBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `objectBlock` IR
 */
export const objectBlock = (
  options: InputCodeEntityConfig<'objectBlock'>,
): InputEmbed<InputCodeEntityConfig<'objectBlock'>> =>
  embed({ adapter: objectBlockInputEmbedAdapter, props: options, id: options.id });

/**
 * 创建类型声明结构块的 Vanilla 嵌入节点，支持通过类型表达式或结构成员列表展示类型定义
 * @param options 类型结构块配置，指定 `id` 时会同时作为嵌入节点与编译后节点的标识
 * @returns 绑定 `typeBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `typeBlock` IR
 */
export const typeBlock = (
  options: InputCodeEntityConfig<'typeBlock'>,
): InputEmbed<InputCodeEntityConfig<'typeBlock'>> =>
  embed({ adapter: typeBlockInputEmbedAdapter, props: options, id: options.id });

/**
 * 创建类定义结构块的 Vanilla 嵌入节点，用于展示实例与静态成员、访问修饰符、泛型参数及构造函数
 * @param options 类结构块配置，指定 `id` 时会同时作为嵌入节点与编译后节点的标识
 * @returns 绑定 `classBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `classBlock` IR
 */
export const classBlock = (
  options: InputCodeEntityConfig<'classBlock'>,
): InputEmbed<InputCodeEntityConfig<'classBlock'>> =>
  embed({ adapter: classBlockInputEmbedAdapter, props: options, id: options.id });

/**
 * 创建类实例结构块的 Vanilla 嵌入节点，用于展示运行时属性值、所属类名、构造调用及成员方法
 * @param options 实例结构块配置，指定 `id` 时会同时作为嵌入节点与编译后节点的标识
 * @returns 绑定 `instanceBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `instanceBlock` IR
 */
export const instanceBlock = (
  options: InputCodeEntityConfig<'instanceBlock'>,
): InputEmbed<InputCodeEntityConfig<'instanceBlock'>> =>
  embed({ adapter: instanceBlockInputEmbedAdapter, props: options, id: options.id });

/**
 * 创建函数结构块的 Vanilla 嵌入节点，用于展示泛型参数、形参列表、返回值及可嵌入子图的逻辑区
 * @param options 函数结构块配置，其中 `body` 可混排纯文本、结构化字段与 Vanilla 子图元；指定 `id` 时同时作为嵌入与节点标识
 * @returns 绑定 `functionBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `functionBlock` IR 并归一化逻辑区内的子图元
 */
export const functionBlock = (options: FunctionBlockOptions): InputEmbed<FunctionBlockOptions> =>
  embed({ adapter: functionBlockInputEmbedAdapter, props: options, id: options.id });

/**
 * 创建独立逻辑结构块的 Vanilla 嵌入节点，用于展示规则、阶段或状态流转并支持在逻辑区内嵌入子图元
 * @param options 逻辑结构块配置，其中 `body` 可混排纯文本、结构化字段与 Vanilla 子图元；指定 `id` 时同时作为嵌入与节点标识
 * @returns 绑定 `logicBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `logicBlock` IR 并归一化逻辑区内的子图元
 */
export const logicBlock = (options: LogicBlockOptions): InputEmbed<LogicBlockOptions> =>
  embed({ adapter: logicBlockInputEmbedAdapter, props: options, id: options.id });

/**
 * 创建分发包结构块的 Vanilla 嵌入节点，用于展示上游依赖、子路径入口、内部子模块与包级公开导出
 * @param options 分发包结构块配置，指定 `id` 时会同时作为嵌入节点与编译后节点的标识
 * @returns 绑定 `packageBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `packageBlock` IR
 */
export const packageBlock = (
  options: InputCodeEntityConfig<'packageBlock'>,
): InputEmbed<InputCodeEntityConfig<'packageBlock'>> =>
  embed({ adapter: packageBlockInputEmbedAdapter, props: options, id: options.id });

/**
 * 创建模块结构块的 Vanilla 嵌入节点，用于展示外部导入、子模块、公开导出与内部实现成员
 * @param options 模块结构块配置，指定 `id` 时会同时作为嵌入节点与编译后节点的标识
 * @returns 绑定 `moduleBlockInputEmbedAdapter` 的嵌入节点，在场景归一化阶段展开为 `moduleBlock` IR
 */
export const moduleBlock = (
  options: InputCodeEntityConfig<'moduleBlock'>,
): InputEmbed<InputCodeEntityConfig<'moduleBlock'>> =>
  embed({ adapter: moduleBlockInputEmbedAdapter, props: options, id: options.id });
