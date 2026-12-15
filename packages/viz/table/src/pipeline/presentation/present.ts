import type { IRChild } from '@retikz/core';
import { safeThrownDetail } from '@retikz/core';
import { assertPlainDataContainers } from '@retikz/foundation';

import type { AnyCellPresentationDefinition, InputCellPresentation } from '../../contract';
import { RetikzTableError } from '../../error';
import { requireCellPresentationDefinition } from '../../providers';
import type { IRTableCellContentStyle, IRTablePresentationReference } from '../../schemas';
import { BuiltinTableCellPresentation } from '../../schemas';
import type { DeepReadonly } from '../../shared';

/**
 * 当单元格内容样式存在实际覆盖项时，使用单层匿名 Core Scope 包裹内容子节点
 * @param child 单元格原始 Core 内容子节点
 * @param style 可选的单元格内容级联默认样式
 * @returns 包裹样式作用域后的 Core 子节点；样式为空或仅包含 `currentColor` 时直接返回原子节点
 */
export const applyTableCellContentStyle = (
  child: IRChild,
  style: DeepReadonly<IRTableCellContentStyle> | undefined,
): IRChild => {
  if (style === undefined || Object.keys(style).length === 0) return child;
  if (
    Object.keys(style).length === 1 &&
    Object.keys(style.defaults ?? {}).length === 1 &&
    Object.keys(style.defaults?.style ?? {}).length === 1 &&
    style.defaults?.style?.color === 'currentColor'
  ) {
    return child;
  }

  return { type: 'scope', ...(style as IRTableCellContentStyle), children: [child] };
};

/** 递归校验已通过容器检查的呈现器输出叶子值均为严格 JSON 可序列化值 */
const assertJsonSafeLeaves = (value: unknown, path: string): void => {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new RetikzTableError(`table: presentation output at ${path} must be a finite number`);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      if (value[index] === undefined) {
        throw new RetikzTableError(`table: presentation output at ${path}[${index}] cannot be undefined`);
      }
      assertJsonSafeLeaves(value[index], `${path}[${index}]`);
    }
    return;
  }
  if (typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (child === undefined) continue;
      assertJsonSafeLeaves(child, `${path}.${key}`);
    }
    return;
  }
  throw new RetikzTableError(`table: presentation output at ${path} must be JSON-serializable`);
};

const EMPTY_PRESENTATION_OPTIONS = Object.freeze({});

/**
 * 通过单元格呈现器注册表将格式化后的标量值转换为 Core 内容子节点
 * @param input 标量值、单元格上下文与最终外观
 * @param presentation 目标呈现器引用及选项
 * @param registry 已解析的呈现器注册表
 * @param optionsCache 可选的单次表格呈现选项解析缓存
 * @returns Core 内容子节点
 * @throws {RetikzTableError} 当呈现器未注册、选项校验失败或呈现器执行抛错时抛出
 */
export const presentCellValue = (
  input: InputCellPresentation,
  presentation: DeepReadonly<IRTablePresentationReference>,
  registry: ReadonlyMap<string, AnyCellPresentationDefinition>,
  optionsCache?: Map<string, WeakMap<object, unknown>>,
): IRChild => {
  const name = presentation.name;
  const cellLabel =
    input.context.cellId === undefined
      ? `${input.context.rowIndex}:${input.context.columnIndex}`
      : `"${input.context.cellId}"`;
  const prefix = `table: presentation "${name}" for cell ${cellLabel}`;

  try {
    const definition = requireCellPresentationDefinition(name, registry);
    const rawOptions = presentation.options ?? EMPTY_PRESENTATION_OPTIONS;
    let parsedOptions: unknown;
    if (optionsCache !== undefined) {
      let byOptions = optionsCache.get(name);
      if (byOptions === undefined) {
        byOptions = new WeakMap();
        optionsCache.set(name, byOptions);
      }
      if (byOptions.has(rawOptions)) {
        parsedOptions = byOptions.get(rawOptions);
      } else {
        parsedOptions = definition.optionsSchema.parse(rawOptions);
        byOptions.set(rawOptions, parsedOptions);
      }
    } else {
      parsedOptions = definition.optionsSchema.parse(rawOptions);
    }
    const output = definition.present(input, parsedOptions as never);
    if (name === BuiltinTableCellPresentation.Text) return output;

    assertPlainDataContainers(output, 'presentationOutput');
    assertJsonSafeLeaves(output, 'presentationOutput');
    return structuredClone(output);
  } catch (error) {
    throw new RetikzTableError(`${prefix}: ${safeThrownDetail(error)}`, { cause: error });
  }
};
