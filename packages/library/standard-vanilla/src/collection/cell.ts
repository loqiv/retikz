import type { AnyCoreDependencyProvider, CoreProviderKey, IRChild, CompositeInputBinding } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import type { IRArray, IRCell } from '@retikz/standard/collection';
import { arrayProvider, mapProvider, RetikzStandardError, RetikzStandardErrorCode } from '@retikz/standard/collection';
import type { InputChild, InputEmbedAuthoringSite, InputEmbedContext } from '@retikz/vanilla';

/**
 * 集合单元格的 Vanilla 输入类型，将单元格 `content` 扩展为支持纯文本或任意 Vanilla 绘制节点
 * @description 纯文本会直接保留到 Standard IR 中；Vanilla 绘制节点会在场景归一化阶段转换为 Core IR
 * @template TCell 基础单元格类型，除 `content` 外的其余字段保持不变，默认使用 `IRCell`
 */
export type InputCell<
  TCell extends {
    /** 单元格显示的纯文本或单个 Core IR 绘制节点 */
    content?: string | IRChild;
  } = IRCell,
> = Omit<TCell, 'content'> & {
  /** 单元格显示的纯文本或单个 Vanilla 绘制节点 */
  content?: string | InputChild;
};

/**
 * 数据展开模式（`data`）共用的基础 provider 依赖集合
 * @description JSON 数据展开时可能交替嵌套数组与键值表结构，因此在集合适配器入口统一装配 `arrayProvider`、`mapProvider` 与 `pathClipProvider`
 */
export const dataCellDependencies = {
  roots: [arrayProvider.key, mapProvider.key],
  providers: [arrayProvider, mapProvider, pathClipProvider],
};

/**
 * 按当前集合 provider 与 `dataExpand` 策略装配数据展开所需的最小 provider 依赖集合
 * @param provider 当前集合组件对应的 Core 依赖 provider
 * @param dataExpand 嵌套数据展开策略，省略时按默认 `true` 处理
 * @returns 已去重并按需裁剪 `arrayProvider` / `mapProvider` 的依赖集合
 */
export const resolveDataCellDependencies = (provider: AnyCoreDependencyProvider, dataExpand: IRArray['dataExpand']) => {
  const expandArray =
    dataExpand === undefined || dataExpand === true || (Array.isArray(dataExpand) && dataExpand.includes('array'));
  const expandMap =
    dataExpand === undefined || dataExpand === true || (Array.isArray(dataExpand) && dataExpand.includes('map'));
  const roots: Array<CoreProviderKey> = [provider.key];
  const providers: Array<AnyCoreDependencyProvider> = [provider, pathClipProvider];
  if (expandArray && provider !== arrayProvider) {
    roots.push(arrayProvider.key);
    providers.push(arrayProvider);
  }
  if (expandMap && provider !== mapProvider) {
    roots.push(mapProvider.key);
    providers.push(mapProvider);
  }
  return { roots, providers };
};

/** 待批量归一化的单个绘图单元格记录 */
type PendingDrawingCell = {
  /** 待回填 `content` 字段的浅拷贝单元格对象 */
  target: { content?: string | IRChild };
  /** 单元格在集合节点中的属性路径（不含尾部 `'content'`） */
  path: ReadonlyArray<string | number>;
};

/**
 * 创建集合单元格归一化收集器，将各单元格中嵌入的 Vanilla 子图元批量转换为 Core IR 并汇总宿主依赖
 * @description 纯文本或空单元格零拷贝直接透传，不触发 `normalizeChildren` 或路径数组分配；仅存在嵌入绘制节点时收集待转换槽位，
 * 并在 `flush()` 中通过单次批量 `normalizeChildren` 完成转换、合并依赖与路径重映射。
 * 若单元格的绘制内容归一化后未恰好产生一个子节点，对应归一化方法会抛出 `AuthoringInvalid` 类型的 `RetikzStandardError`
 * @param context 宿主场景归一化上下文，必须提供 `normalizeChildren`
 * @param provider 当前集合组件对应的 Core 依赖 provider
 * @returns 包含单元格归一化方法（`normalize`、`normalizeObject`、`flush`）及累计依赖与运行时信息的收集器对象
 * @throws 当 `context.normalizeChildren` 未提供时抛出 `RetikzStandardError`（错误码 `AuthoringInvalid`）
 */
export const createCellCollector = (context: InputEmbedContext, provider: AnyCoreDependencyProvider) => {
  const normalizeChildren = context.normalizeChildren;
  if (!normalizeChildren)
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.AuthoringInvalid,
      message: 'Collection cells require Kernel Vanilla normalizeScene.',
      details: { operation: 'normalizeCells' },
    });

  const roots: Array<CoreProviderKey> = [provider.key];
  const providers: Array<AnyCoreDependencyProvider> = [provider, pathClipProvider];
  const authoringSites: Array<InputEmbedAuthoringSite> = [];
  const runtimeInputs: Array<CompositeInputBinding> = [];
  const drawingInputs: Array<InputChild> = [];
  const pendingDrawings: Array<PendingDrawingCell> = [];

  const normalizeObject = <TCell extends { content?: string | InputChild }>(
    cell: TCell,
    createPath: () => ReadonlyArray<string | number>,
  ): Omit<TCell, 'content'> & { content?: string | IRChild } => {
    const content = cell.content;
    if (content === undefined) {
      if (!('content' in cell)) return cell as Omit<TCell, 'content'>;
      const { content: _omitted, ...props } = cell;
      void _omitted;
      return props;
    }
    if (typeof content === 'string') return cell as Omit<TCell, 'content'> & { content: string };

    const target = { ...cell, content: undefined } as Omit<TCell, 'content'> & { content?: string | IRChild };
    drawingInputs.push(content);
    pendingDrawings.push({ target, path: createPath() });
    return target;
  };

  const normalize = <TCell extends { content?: string | InputChild }>(
    cell: string | TCell,
    createPath: () => ReadonlyArray<string | number>,
  ) => (typeof cell === 'string' ? cell : normalizeObject(cell, createPath));

  const flush = () => {
    if (drawingInputs.length === 0) return;

    const normalized = normalizeChildren(drawingInputs);
    if (normalized.children.length !== drawingInputs.length) {
      if (drawingInputs.length === 1) {
        throw new RetikzStandardError({
          code: RetikzStandardErrorCode.AuthoringInvalid,
          message: 'Each cell must contain exactly one drawable child.',
          details: { path: [...pendingDrawings[0].path], childCount: normalized.children.length },
        });
      }
      for (let index = 0; index < drawingInputs.length; index++) {
        const single = normalizeChildren([drawingInputs[index]]);
        if (single.children.length !== 1) {
          throw new RetikzStandardError({
            code: RetikzStandardErrorCode.AuthoringInvalid,
            message: 'Each cell must contain exactly one drawable child.',
            details: { path: [...pendingDrawings[index].path], childCount: single.children.length },
          });
        }
      }
      throw new RetikzStandardError({
        code: RetikzStandardErrorCode.AuthoringInvalid,
        message: 'Each cell must contain exactly one drawable child.',
        details: { path: [...pendingDrawings[0].path], childCount: normalized.children.length },
      });
    }

    for (let index = 0; index < pendingDrawings.length; index++) {
      pendingDrawings[index].target.content = normalized.children[index];
    }
    roots.push(...normalized.providerDependencies.roots);
    providers.push(...normalized.providerDependencies.providers);
    authoringSites.push(...normalized.authoringSites);
    for (const binding of normalized.runtimeInputs ?? []) {
      const slot = pendingDrawings[Number(binding.path[0])];
      runtimeInputs.push({ input: binding.input, path: [...slot.path, 'content', ...binding.path.slice(1)] });
    }
  };

  return {
    normalize,
    normalizeObject,
    flush,
    providerDependencies: { roots, providers },
    authoringSites,
    runtimeInputs,
  };
};
