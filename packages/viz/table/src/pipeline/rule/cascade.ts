import type { IRGraphicStyle, IRNodeLabelDefault } from '@retikz/core';
import { mergeGraphicStyle, mergeArrowDefaults, mergeNodeLabelDefaults } from '@retikz/core';

import type { TableCellAppearanceTracePath, TableCellPlanSource } from '../../contract';
import { TableCellAppearanceTracePathSchema } from '../../contract';
import { RetikzTableError } from '../../error';
import type { IRTableCellAppearance } from '../../schemas';
import type { TableCellAppearanceTrace } from './types';

const CONTENT_ATOMIC_FIELDS = [
  'color',
  'fill',
  'stroke',
  'strokeWidth',
  'dashPattern',
  'dashOffset',
  'lineCap',
  'lineJoin',
  'shadow',
  'blendMode',
] as const;

const DEFAULT_FIELDS = ['node', 'path'] as const;

const FONT_FIELDS = ['family', 'size', 'weight', 'style'] as const;

const BORDER_SIDES = ['top', 'right', 'bottom', 'left'] as const;

type MutableAppearanceTrace = Partial<Record<TableCellAppearanceTracePath, TableCellPlanSource>>;

const VALID_TRACE_PATHS: ReadonlySet<string> = new Set(TableCellAppearanceTracePathSchema.options);

/** 校验并收窄外观溯源路径到规范叶路径枚举 */
const tracePathOf = (path: string): TableCellAppearanceTracePath => {
  if (!VALID_TRACE_PATHS.has(path)) {
    throw new RetikzTableError(`table: invalid cell appearance trace path "${path}"`);
  }

  return path as TableCellAppearanceTracePath;
};

/** 移除被整体替换字段覆盖的旧溯源子路径 */
const removeTraceSubtree = (trace: MutableAppearanceTrace, path: string): void => {
  Object.keys(trace).forEach(key => {
    if (key === path || key.startsWith(`${path}/`)) delete trace[key as TableCellAppearanceTracePath];
  });
};

/** 写入单个外观叶路径的胜出者来源 */
const setTrace = (trace: MutableAppearanceTrace, path: string, source: TableCellPlanSource): void => {
  trace[tracePathOf(path)] = source;
};

/**
 * 按单元格外观的字段级联规则合并单次补丁并同步更新逐叶溯源
 * @param appearance 当前累积的单元格外观
 * @param currentTrace 当前外观的逐叶来源溯源
 * @param patch 待叠加的外观补丁
 * @param source 本次补丁对应的来源标识
 * @returns 新外观对象与更新后的逐叶溯源
 */
export const cascadeTableCellAppearance = (
  appearance: IRTableCellAppearance,
  currentTrace: TableCellAppearanceTrace,
  patch: IRTableCellAppearance,
  source: TableCellPlanSource,
  captureTraces = true,
): Readonly<{ appearance: IRTableCellAppearance; trace: TableCellAppearanceTrace }> => {
  const next: IRTableCellAppearance = { ...appearance };
  const trace: MutableAppearanceTrace =
    captureTraces || patch.borders !== undefined ? { ...currentTrace } : currentTrace;

  const applyOpacity = (
    destination: { opacity?: IRGraphicStyle['opacity'] },
    value: IRGraphicStyle['opacity'],
    prefix: string,
  ): void => {
    if (value === undefined) return;
    destination.opacity = mergeGraphicStyle(destination, { opacity: value }).opacity;
    if (!captureTraces) return;
    const factors = typeof value === 'number' ? { overall: value } : value;
    for (const name of ['overall', 'fill', 'stroke'] as const) {
      if (factors[name] !== undefined) setTrace(trace, `${prefix}/opacity/${name}`, source);
    }
  };

  if (patch.background !== undefined) {
    const background = { ...next.background } as Record<string, unknown>;
    background.fill = patch.background.fill;
    if (captureTraces) setTrace(trace, '/background/fill', source);
    if (Object.hasOwn(patch.background, 'fillOpacity')) {
      if (patch.background.fillOpacity === undefined) {
        delete background.fillOpacity;
        if (captureTraces) removeTraceSubtree(trace, '/background/fillOpacity');
      } else {
        background.fillOpacity = patch.background.fillOpacity;
        if (captureTraces) setTrace(trace, '/background/fillOpacity', source);
      }
    }

    next.background = background as IRTableCellAppearance['background'];
  }

  if (patch.content !== undefined) {
    const content = { ...next.content } as Record<string, unknown>;
    if (patch.content.defaults !== undefined) {
      const defaults = { ...next.content?.defaults } as Record<string, unknown>;
      const defaultPatches = patch.content.defaults;
      if (patch.content.defaults.style !== undefined) {
        const style = { ...next.content?.defaults?.style };
        CONTENT_ATOMIC_FIELDS.forEach(field => {
          const value = patch.content?.defaults?.style?.[field];
          if (value === undefined) return;

          Object.assign(style, { [field]: value });
          if (captureTraces) setTrace(trace, `/content/defaults/style/${field}`, source);
        });
        applyOpacity(style, patch.content.defaults.style.opacity, '/content/defaults/style');
        defaults.style = style;
      }

      if (defaultPatches.reset !== undefined) {
        defaults.reset = defaultPatches.reset;
        if (captureTraces) setTrace(trace, '/content/defaults/reset', source);
      }

      DEFAULT_FIELDS.forEach(channel => {
        const defaultPatch = defaultPatches[channel];
        if (defaultPatch === undefined) return;

        const target = { ...(defaults[channel] as Record<string, unknown> | undefined) } as Record<string, unknown>;

        const applyFields = (destination: Record<string, unknown>, fields: object, prefix: string): void => {
          Object.entries(fields).forEach(([field, value]: [string, unknown]) => {
            if (value === undefined) return;

            const fieldPath = `${prefix}/${field}`;
            if (field === 'opacity' && prefix.endsWith('/style')) {
              applyOpacity(destination, value as IRGraphicStyle['opacity'], prefix);
              return;
            }
            if (field === 'font') {
              const font = { ...(destination.font as Record<string, unknown> | undefined) } as Record<string, unknown>;
              FONT_FIELDS.forEach(fontField => {
                const fontValue = (value as Record<string, unknown>)[fontField];
                if (fontValue === undefined) return;

                font[fontField] = fontValue;
                if (captureTraces) setTrace(trace, `${fieldPath}/${fontField}`, source);
              });
              destination.font = font;

              return;
            }

            if (field === 'pin') {
              const merged = mergeNodeLabelDefaults(
                { pin: destination.pin as IRNodeLabelDefault['pin'] },
                { pin: value as IRNodeLabelDefault['pin'] },
              );
              destination.pin = merged.pin;
              if (captureTraces) setTrace(trace, fieldPath, source);
              return;
            }
            if ((field === 'start' || field === 'end') && prefix.endsWith('/arrow')) {
              const merged = mergeArrowDefaults({ [field]: destination[field] }, { [field]: value });
              destination[field] = merged[field];
              if (captureTraces) setTrace(trace, fieldPath, source);
              return;
            }
            if (captureTraces) removeTraceSubtree(trace, fieldPath);
            destination[field] = value;
            if (captureTraces) setTrace(trace, fieldPath, source);
          });
        };

        const { style, layout, label, arrow, ...root } = defaultPatch as Record<string, unknown>;
        applyFields(target, root, `/content/defaults/${channel}`);

        for (const [group, fields] of [
          ['style', style],
          ['layout', layout],
          ['label', label],
          ['arrow', arrow],
        ] as const) {
          if (fields === undefined) continue;

          const groupTarget = { ...(target[group] as Record<string, unknown> | undefined) } as Record<string, unknown>;
          applyFields(groupTarget, fields as object, `/content/defaults/${channel}/${group}`);
          target[group] = groupTarget;
        }

        defaults[channel] = target;
      });
      content.defaults = defaults;
    }

    next.content = content;
  }

  if (patch.borders !== undefined) {
    const borders = { ...next.borders };
    BORDER_SIDES.forEach(side => {
      if (patch.borders?.[side] === undefined) return;
      borders[side] = patch.borders[side];
      setTrace(trace, `/borders/${side}`, source);
    });
    next.borders = borders;
  }

  return { appearance: next, trace };
};
