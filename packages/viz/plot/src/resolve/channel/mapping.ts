import type { IRPaintValue, IRShapeValue } from '@retikz/core';
import type { DataView, FieldMeasurementType, IRDataFieldDefinition, IRDataScalarValue } from '@retikz/data';
import {
  BuiltinCategoryOrderMode,
  BuiltinDataScale,
  coerceTimestamp,
  FieldMeasurementType as DataFieldMeasurementType,
  inferFieldType,
  isBuiltinContinuousDataScale,
  isBuiltinDataScale,
  readFieldPath,
} from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';

import type {
  AttributeMappingOptions,
  ChannelMappingCapabilities,
  ChannelResolution,
  DirectChannelOptions,
  NumericChannelOptions,
  PaintChannelOptions,
} from '../../contract';
import { RetikzPlotError } from '../../error';
import { PLOT_SHAPE_PALETTE } from '../../providers';
import type { IRPlotPaletteResolution, IRPlotScaleOperation } from '../../schemas';
import { LegendForm } from '../../shared';
import { isScaleOperationOf } from '../scale';
import type { ChannelResolveContext } from './types';

type MappingFactoryInput = Readonly<{
  channel: string;
  field: string;
  fieldType: FieldMeasurementType | undefined;
  fieldOrder: NonNullable<IRDataFieldDefinition['order']> | undefined;
  scale: IRPlotScaleOperation | undefined;
  dataView: DataView;
  resolveScaleMapping: ChannelResolveContext['resolveScaleMapping'];
  resolveChannelScale: ChannelResolveContext['resolveChannelScale'];
  resolveCategoryDomain: ChannelResolveContext['resolveCategoryDomain'];
  resolveColorScheme: ChannelResolveContext['resolveColorScheme'];
  palette: Readonly<IRPlotPaletteResolution> | undefined;
}>;

const isValidShapeName = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

const cloneShapeValue = (shape: IRShapeValue): IRShapeValue =>
  typeof shape === 'string' ? shape : structuredClone(shape);

const toScalarSamples = (dataView: DataView, field: string): Array<IRDataScalarValue> =>
  dataView.rows.map(row => {
    const value = readFieldPath(row, field);
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : null;
  });

/** 为单个通道绑定构造预绑定映射能力集合（无行级诊断调用，诊断统一收归外层包装器） */
export const createChannelMappingCapabilities = ({
  channel,
  field,
  fieldType,
  fieldOrder,
  scale,
  dataView,
  resolveScaleMapping,
  resolveChannelScale,
  resolveCategoryDomain,
  resolveColorScheme,
  palette,
}: MappingFactoryInput): ChannelMappingCapabilities => {
  const numeric = (options: NumericChannelOptions = {}): ChannelResolution<number> => {
    let effectiveFieldType = fieldType;
    if (scale === undefined && effectiveFieldType === undefined) {
      const hasPresentValue = dataView.rows.some(row => {
        const value = readFieldPath(row, field);
        return typeof value === 'number' ? isFiniteNumber(value) : value != null;
      });
      if (hasPresentValue) effectiveFieldType = inferFieldType(dataView.rows, field);
    }
    if (
      scale === undefined &&
      effectiveFieldType !== undefined &&
      effectiveFieldType !== DataFieldMeasurementType.Continuous
    ) {
      throw new RetikzPlotError(`${channel} requires a continuous field`);
    }

    let operation: IRPlotScaleOperation | undefined;
    if (scale !== undefined) {
      operation = scale;
    } else if (options.defaultScale !== undefined) {
      operation = {
        ...options.defaultScale,
        name: `__${channel}_${field}`,
      };
    } else if (options.range !== undefined) {
      operation = {
        type: BuiltinDataScale.Linear,
        name: `__${channel}_${field}`,
        range: [...options.range],
        clamp: options.clamp,
      };
    }

    if (
      operation !== undefined &&
      options.clamp !== undefined &&
      isScaleOperationOf(operation, isBuiltinContinuousDataScale)
    ) {
      operation = { ...operation, clamp: operation.clamp ?? options.clamp };
    }

    const mapping =
      operation === undefined
        ? undefined
        : resolveScaleMapping(operation, {
            values: toScalarSamples(dataView, field),
            fieldType: effectiveFieldType,
            defaultRange: options.range === undefined ? [0, 1] : [...options.range],
          });

    const isValidNumericValue = (value: unknown): value is number =>
      isFiniteNumber(value) && (options.validateValue === undefined || options.validateValue(value));

    if (mapping !== undefined) {
      for (const value of mapping.range) {
        if (!isFiniteNumber(value)) throw new RetikzPlotError(`${channel} scale must produce finite numbers`);
        if (!isValidNumericValue(value)) {
          throw new RetikzPlotError(`${channel} scale produced an out-of-range value ${value}`);
        }
      }
    }

    return {
      evaluate: row => {
        const raw = readFieldPath(row, field);
        if (raw === undefined || raw === null) return undefined;
        if (options.validateInput !== undefined && isFiniteNumber(raw) && !options.validateInput(raw)) {
          return undefined;
        }
        if (mapping === undefined) {
          if (!isValidNumericValue(raw)) return undefined;
          return options.integer ? Math.trunc(raw) : raw;
        }
        if (typeof raw !== 'string' && typeof raw !== 'number' && typeof raw !== 'boolean') {
          return undefined;
        }
        const mapped = mapping.map(raw);
        if (!isValidNumericValue(mapped)) return undefined;
        return options.integer ? Math.trunc(mapped) : mapped;
      },
      descriptor:
        mapping === undefined || operation === undefined
          ? undefined
          : {
              channel,
              scaleType: operation.type,
              scaleName: operation.name,
              domain: mapping.domain,
              range: mapping.range,
              field,
              fieldType: effectiveFieldType,
              mapping,
              ...(options.legendForm === undefined ? {} : { legendForm: options.legendForm }),
            },
    };
  };

  const paint = (options: PaintChannelOptions = {}): ChannelResolution<IRPaintValue> => {
    const requireScale = options.requireScaleForContinuous ?? true;
    if (
      requireScale &&
      (fieldType === DataFieldMeasurementType.Continuous || fieldType === DataFieldMeasurementType.Temporal) &&
      scale === undefined
    ) {
      throw new RetikzPlotError(
        `plot: continuous/temporal ${channel} field "${field}" requires an explicit sequential/diverging/quantize/threshold/quantile color scale reference`,
      );
    }

    let scaleOperation: IRPlotScaleOperation = scale ?? {
      type: BuiltinDataScale.Ordinal,
      name: `__${channel}_${field}`,
    };
    const rawValues = dataView.rows.map(row => readFieldPath(row, field));
    if (
      isScaleOperationOf(scaleOperation, isBuiltinDataScale) &&
      scaleOperation.type === BuiltinDataScale.Ordinal &&
      scaleOperation.domain === undefined &&
      fieldOrder !== undefined &&
      fieldOrder !== BuiltinCategoryOrderMode.Appearance
    ) {
      scaleOperation = { ...scaleOperation, domain: resolveCategoryDomain(rawValues, fieldOrder) };
    }

    const resolution = resolveChannelScale(scaleOperation, rawValues, {
      fieldType,
      toNumber: value => (isFiniteNumber(value) ? value : undefined),
      coerceTimestamp,
      resolveColorScheme,
      defaultColors: palette?.categorical,
      defaultSequentialScheme: palette?.sequential,
      defaultDivergingScheme: palette?.diverging,
    });

    return {
      evaluate: row => resolution.map(readFieldPath(row, field)),
      descriptor: {
        channel,
        field,
        fieldType,
        scaleName: scaleOperation.name,
        colorScale: resolution,
      },
    };
  };

  const direct = <T extends JsonValue>(options: DirectChannelOptions<T>): ChannelResolution<T> => {
    if (scale !== undefined) {
      throw new RetikzPlotError(`${channel} does not support scale mapping`);
    }
    if (options.expectedFieldType !== undefined && fieldType !== undefined && fieldType !== options.expectedFieldType) {
      throw new RetikzPlotError(
        `plot: ${channel} channel field "${field}" is ${fieldType}; ${channel} requires a ${options.expectedFieldType} field`,
      );
    }

    return {
      evaluate: row => options.parse(readFieldPath(row, field)),
    };
  };

  const attribute = (options: AttributeMappingOptions = {}) => {
    const operation = options.operation ?? scale;
    if (operation === undefined) {
      throw new RetikzPlotError(`plot: channel "${channel}" mapping.attribute requires a bound scale or operation`);
    }
    const values = options.values !== undefined ? [...options.values] : toScalarSamples(dataView, field);
    const effectiveFieldType = options.fieldType !== undefined ? options.fieldType : fieldType;
    return resolveScaleMapping(operation, {
      values,
      fieldType: effectiveFieldType,
      ...(options.defaultRange !== undefined
        ? { defaultRange: [...options.defaultRange] as Array<string> | Array<number> }
        : {}),
    });
  };

  const categoryDomain = (
    values?: ReadonlyArray<unknown>,
    order?: NonNullable<IRDataFieldDefinition['order']>,
  ): ReadonlyArray<string | number> => {
    const sourceValues = values === undefined ? dataView.rows.map(row => readFieldPath(row, field)) : [...values];
    return resolveCategoryDomain(sourceValues, order ?? fieldOrder);
  };

  const shape = (): ChannelResolution<IRShapeValue> => {
    if (scale !== undefined) {
      const operation = scale;
      const rawValues = dataView.rows.map(row => readFieldPath(row, field));
      const orderedDomain =
        fieldOrder === undefined || ('domain' in operation && operation.domain !== undefined)
          ? undefined
          : categoryDomain(rawValues, fieldOrder);
      const effectiveOperation =
        orderedDomain !== undefined && operation.type === BuiltinDataScale.Ordinal
          ? { ...operation, domain: [...orderedDomain] }
          : operation;
      const mapping = attribute({
        operation: effectiveOperation,
        values: rawValues.map(value => (typeof value === 'string' || typeof value === 'number' ? value : null)),
      });
      function assertShapeScaleValue(value: number | string | undefined): asserts value is string | undefined {
        if (value === undefined) return;
        if (!isValidShapeName(value)) {
          throw new RetikzPlotError(`${channel} scale "${operation.name}" must produce supported shape names`);
        }
      }
      for (const value of mapping.range) assertShapeScaleValue(value);
      return {
        evaluate: row => {
          const value = readFieldPath(row, field);
          if (value === undefined || value === null) return undefined;
          const mapped = mapping.map(typeof value === 'string' || typeof value === 'number' ? value : null);
          return isValidShapeName(mapped) ? mapped : undefined;
        },
        descriptor: {
          channel,
          scaleType: operation.type,
          scaleName: operation.name,
          domain: mapping.domain,
          range:
            mapping.thresholds === undefined
              ? mapping.domain.map(value => {
                  const mapped = mapping.map(value);
                  assertShapeScaleValue(mapped);
                  return mapped ?? '';
                })
              : mapping.range,
          field,
          mapping,
          legendForm: LegendForm.Symbol,
        },
      };
    }

    if (fieldType !== undefined && fieldType !== DataFieldMeasurementType.Categorical) {
      throw new RetikzPlotError(
        `plot: ${channel} channel field "${field}" is ${fieldType}; ${channel} requires a categorical field`,
      );
    }

    const domain = categoryDomain();
    const shapePalette = palette?.shape ?? PLOT_SHAPE_PALETTE;
    const shapes = domain.map((_, index) => cloneShapeValue(shapePalette[index % shapePalette.length]));
    const shapeByCategory = new Map(domain.map((category, index) => [category, shapes[index]] as const));

    return {
      evaluate: row => {
        const value = readFieldPath(row, field);
        return typeof value === 'string' || typeof value === 'number' ? shapeByCategory.get(value) : undefined;
      },
      descriptor: {
        channel,
        scaleType: BuiltinDataScale.Ordinal,
        domain,
        range: shapes,
        field,
        fieldType,
        legendForm: LegendForm.Symbol,
      },
    };
  };

  return {
    numeric,
    paint,
    shape,
    direct,
    attribute,
    categoryDomain,
  };
};
