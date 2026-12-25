import type {
  IRArcStep,
  IRAxisLineStep,
  IRAxisLineTarget,
  IRBendStep,
  IRCirclePathStep,
  IRCubicStep,
  IRCurveStep,
  IREllipsePathStep,
  IRFoldStep,
  IRLineStep,
  IRMoveStep,
  IRPosition,
  IRStep,
  IRTarget,
} from '../../schemas';
import { FoldStepVia } from '../../schemas';

type TemplateVariant<TStep extends { type: 'step' }, TReplaced extends Record<string, unknown>> = TStep extends {
  type: 'step';
}
  ? | (Omit<TStep, keyof TReplaced> & TReplaced)
    | (Omit<TStep, 'type' | keyof TReplaced> & { type?: undefined } & TReplaced)
  : never;

type FieldOf<TStep, TKey extends PropertyKey> = TStep extends Record<TKey, infer TValue> ? TValue : never;

type ArcCenterOf<TStep> = TStep extends unknown
  ? 'center' extends keyof TStep
    ? Exclude<TStep['center'], undefined>
    : never
  : never;

type SmoothPointOf<TStep> = TStep extends { points: ReadonlyArray<infer TPoint> } ? TPoint : never;

/** 路径步骤中普通目标位置的槽位路径 */
export type PathStepTargetSlot = 'to' | 'from' | 'center' | `points.${number}`;

/** 路径步骤中贝塞尔控制点的槽位路径 */
export type PathStepControlSlot = 'control' | 'control1' | 'control2';

/**
 * 替换路径步骤中普通目标、控制点与单轴目标槽位后的通用步骤联合
 * @description 兼容 `createPathStepSchema` 产出（省略 `type`）以及带 `type: 'step'` 的 `IRStep` 与作者侧输入步骤
 * @template TTarget 普通路径目标槽位（`to`、`from`、`center`、`points` 元素）的值类型
 * @template TControl 贝塞尔控制点槽位（`control`、`control1`、`control2`）的值类型，默认为 `IRPosition`
 * @template TAxisTarget 单轴直线步骤 `to` 槽位的值类型，默认与 `TTarget` 相同
 */
export type PathStepTemplate<TTarget, TControl = IRPosition, TAxisTarget = TTarget> =
  | TemplateVariant<IRMoveStep, { kind: 'move'; to: TTarget }>
  | TemplateVariant<IRLineStep, { kind: 'line'; to: TTarget }>
  | TemplateVariant<IRAxisLineStep, { kind: 'axis-line'; to: TAxisTarget }>
  | TemplateVariant<Extract<IRFoldStep, { via: '-|' | '|-' }>, { kind: 'fold'; to: TTarget }>
  | TemplateVariant<Extract<IRFoldStep, { via: '-|-' | '|-|' }>, { kind: 'fold'; to: TTarget }>
  | TemplateVariant<Extract<IRStep, { kind: 'cycle' }>, { kind: 'cycle' }>
  | TemplateVariant<IRCurveStep, { kind: 'curve'; to: TTarget; control: TControl }>
  | TemplateVariant<IRCubicStep, { kind: 'cubic'; to: TTarget; control1: TControl; control2: TControl }>
  | TemplateVariant<IRBendStep, { kind: 'bend'; to: TTarget }>
  | TemplateVariant<IRArcStep, { kind: 'arc'; center?: TTarget }>
  | TemplateVariant<IRCirclePathStep, { kind: 'circlePath' }>
  | TemplateVariant<IREllipsePathStep, { kind: 'ellipsePath' }>
  | TemplateVariant<Extract<IRStep, { kind: 'rectangle' }>, { kind: 'rectangle'; from: TTarget; to: TTarget }>
  | TemplateVariant<Extract<IRStep, { kind: 'smooth' }>, { kind: 'smooth'; points: ReadonlyArray<TTarget> }>;

/**
 * 从路径步骤联合类型中提取普通目标槽位的值类型
 * @template TStep 路径步骤类型
 */
export type PathStepTargetOf<TStep> =
  | FieldOf<Extract<TStep, { kind: 'move' | 'line' | 'fold' | 'bend' | 'curve' | 'cubic' | 'rectangle' }>, 'to'>
  | FieldOf<Extract<TStep, { kind: 'rectangle' }>, 'from'>
  | ArcCenterOf<Extract<TStep, { kind: 'arc' }>>
  | SmoothPointOf<Extract<TStep, { kind: 'smooth' }>>;

/**
 * 从路径步骤联合类型中提取贝塞尔控制点槽位的值类型
 * @template TStep 路径步骤类型
 */
export type PathStepControlOf<TStep> =
  | FieldOf<Extract<TStep, { kind: 'curve' }>, 'control'>
  | FieldOf<Extract<TStep, { kind: 'cubic' }>, 'control1' | 'control2'>;

/**
 * 从路径步骤联合类型中提取单轴直线目标槽位的值类型
 * @template TStep 路径步骤类型
 */
export type PathStepAxisTargetOf<TStep> = FieldOf<Extract<TStep, { kind: 'axis-line' }>, 'to'>;

/**
 * 路径步骤中单个位置、控制点或单轴目标槽位的读取条目
 * @template TTarget 普通路径目标槽位的值类型
 * @template TControl 贝塞尔控制点槽位的值类型，默认为 `IRPosition`
 * @template TAxisTarget 单轴直线步骤目标槽位的值类型，默认与 `TTarget` 相同
 */
export type PathStepSlot<TTarget, TControl = IRPosition, TAxisTarget = TTarget> =
  | {
      /** 槽位类别：普通目标位置 */
      kind: 'target';
      /** 槽位在步骤中的字段路径 */
      slot: PathStepTargetSlot;
      /** 槽位当前值 */
      value: TTarget;
    }
  | {
      /** 槽位类别：贝塞尔控制点 */
      kind: 'control';
      /** 槽位在步骤中的字段路径 */
      slot: PathStepControlSlot;
      /** 槽位当前值 */
      value: TControl;
    }
  | {
      /** 槽位类别：单轴直线目标 */
      kind: 'axisTarget';
      /** 槽位在步骤中的字段路径 */
      slot: 'to';
      /** 槽位当前值 */
      value: TAxisTarget;
    };

/**
 * 将模板路径步骤映射到 Core `IRStep` 时各槽位的转换回调集合
 * @description 当 `TControl` 已可赋值给 `IRPosition` 时，`control` 回调可省略并沿用原值；否则必须显式提供
 * @template TTarget 普通路径目标槽位的值类型
 * @template TControl 贝塞尔控制点槽位的值类型，默认为 `IRPosition`
 * @template TAxisTarget 单轴直线步骤目标槽位的值类型，默认与 `TTarget` 相同
 */
export type PathStepToIRMappers<TTarget, TControl = IRPosition, TAxisTarget = TTarget> = Readonly<
  {
    /** 将普通目标位置槽位映射为 Core `IRTarget` */
    target: (value: TTarget, slot: PathStepTargetSlot) => IRTarget;
    /** 将单轴直线目标槽位映射为 Core `IRAxisLineTarget` */
    axisTarget: (value: TAxisTarget, slot: 'to') => IRAxisLineTarget;
  } & ([TControl] extends [IRPosition]
    ? {
        /** 将贝塞尔控制点槽位映射为 Core `IRPosition`；省略时直接保留原控制点 */
        control?: (value: TControl, slot: PathStepControlSlot) => IRPosition;
      }
    : {
        /** 将贝塞尔控制点槽位映射为 Core `IRPosition` */
        control: (value: TControl, slot: PathStepControlSlot) => IRPosition;
      })
>;

const mapControlSlot = (
  value: unknown,
  slot: PathStepControlSlot,
  mapper?: (value: unknown, slot: PathStepControlSlot) => IRPosition,
): IRPosition => (mapper === undefined ? (value as IRPosition) : mapper(value, slot));

/**
 * 枚举单个路径步骤中声明的全部位置、控制点与单轴目标槽位
 * @description 与 `createPathStepSchema` 保持完全一致的 13 种步骤拓扑；`cycle`、`circlePath`、`ellipsePath` 及未指定 `center` 的 `arc` 返回空数组
 * @template TStep 路径步骤类型，须满足 `PathStepTemplate` 结构
 * @param step 待读取槽位的路径步骤
 * @returns 按固定字段顺序排列的槽位条目数组；无目标槽位时返回空数组
 */
export function getPathStepSlots<TStep extends PathStepTemplate<unknown, unknown, unknown>>(
  step: TStep,
): Array<PathStepSlot<PathStepTargetOf<TStep>, PathStepControlOf<TStep>, PathStepAxisTargetOf<TStep>>>;
export function getPathStepSlots(
  step: PathStepTemplate<unknown, unknown, unknown>,
): Array<PathStepSlot<unknown, unknown, unknown>> {
  switch (step.kind) {
    case 'cycle':
    case 'circlePath':
    case 'ellipsePath':
      return [];
    case 'move':
    case 'line':
    case 'fold':
    case 'bend':
      return [{ kind: 'target', slot: 'to', value: step.to }];
    case 'axis-line':
      return [{ kind: 'axisTarget', slot: 'to', value: step.to }];
    case 'curve':
      return [
        { kind: 'target', slot: 'to', value: step.to },
        { kind: 'control', slot: 'control', value: step.control },
      ];
    case 'cubic':
      return [
        { kind: 'target', slot: 'to', value: step.to },
        { kind: 'control', slot: 'control1', value: step.control1 },
        { kind: 'control', slot: 'control2', value: step.control2 },
      ];
    case 'arc':
      return step.center === undefined ? [] : [{ kind: 'target', slot: 'center', value: step.center }];
    case 'rectangle':
      return [
        { kind: 'target', slot: 'from', value: step.from },
        { kind: 'target', slot: 'to', value: step.to },
      ];
    case 'smooth':
      return step.points.map((value, index) => ({
        kind: 'target',
        slot: `points.${index}`,
        value,
      }));
  }
}

/**
 * 按槽位类别映射模板路径步骤并产出标准 Core `IRStep`
 * @description 自动补齐 `type: 'step'` 并保留其余几何参数与标签；未指定 `arc.center` 时不写入 `center` 键
 * @template TStep 路径步骤类型，须满足 `PathStepTemplate` 结构
 * @param step 待映射的模板路径步骤
 * @param mappers 按普通目标、控制点与单轴目标槽位分类提供的转换回调
 * @returns 槽位已转换为 Core 类型的标准 `IRStep`
 */
export function mapPathStepToIR<TStep extends PathStepTemplate<unknown, unknown, unknown>>(
  step: TStep,
  mappers: PathStepToIRMappers<PathStepTargetOf<TStep>, PathStepControlOf<TStep>, PathStepAxisTargetOf<TStep>>,
): IRStep;
export function mapPathStepToIR(
  step: PathStepTemplate<unknown, unknown, unknown>,
  mappers: Readonly<{
    target: (value: unknown, slot: PathStepTargetSlot) => IRTarget;
    axisTarget: (value: unknown, slot: 'to') => IRAxisLineTarget;
    control?: (value: unknown, slot: PathStepControlSlot) => IRPosition;
  }>,
): IRStep {
  switch (step.kind) {
    case 'cycle':
    case 'circlePath':
    case 'ellipsePath':
      return step.type === 'step' ? step : { ...step, type: 'step' };
    case 'move':
    case 'line':
    case 'bend':
      return {
        ...step,
        type: 'step',
        to: mappers.target(step.to, 'to'),
      };
    case 'fold': {
      const to = mappers.target(step.to, 'to');
      return step.via === FoldStepVia.HorizontalVerticalHorizontal ||
        step.via === FoldStepVia.VerticalHorizontalVertical
        ? { ...step, type: 'step', to }
        : { ...step, type: 'step', to };
    }
    case 'axis-line':
      return {
        ...step,
        type: 'step',
        to: mappers.axisTarget(step.to, 'to'),
      };
    case 'curve':
      return {
        ...step,
        type: 'step',
        to: mappers.target(step.to, 'to'),
        control: mapControlSlot(step.control, 'control', mappers.control),
      };
    case 'cubic':
      return {
        ...step,
        type: 'step',
        to: mappers.target(step.to, 'to'),
        control1: mapControlSlot(step.control1, 'control1', mappers.control),
        control2: mapControlSlot(step.control2, 'control2', mappers.control),
      };
    case 'arc': {
      if (step.center === undefined) {
        if (!('center' in step)) {
          // 已确认不含 center 键，直接复用或单次浅拷贝补齐 type
          return step.type === 'step' ? (step as IRArcStep) : ({ ...step, type: 'step' } as IRArcStep);
        }
        const { center: _center, ...rest } = step;
        return { ...rest, type: 'step' };
      }
      return {
        ...step,
        type: 'step',
        center: mappers.target(step.center, 'center'),
      };
    }
    case 'rectangle':
      return {
        ...step,
        type: 'step',
        from: mappers.target(step.from, 'from'),
        to: mappers.target(step.to, 'to'),
      };
    case 'smooth': {
      const points = new Array<IRTarget>(step.points.length);
      for (let index = 0; index < step.points.length; index += 1) {
        points[index] = mappers.target(step.points[index], `points.${index}`);
      }
      return {
        ...step,
        type: 'step',
        points,
      };
    }
  }
}
