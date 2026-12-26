import type { JsonObject } from '@retikz/foundation';

import type { ClipDefinition, PatternDefinition, CanonicalPatternLineStyle } from '../../contract';
import type { IRClip, IRPaint, IRPatternLineStyle, IRPatternPaint } from '../../schemas';
import type { ThemeMode } from '../../shared';

/** 图案单组线条的已解析样式 */
export type PatternLineResolution = Omit<CanonicalPatternLineStyle, 'stroke'> & { stroke?: InputPaintResolution };

/** 已绑定图案定义并确定尺寸、基础线型与校验后参数的图案 */
export type PatternResolution = {
  /** 已绑定的图案定义 */
  definition: PatternDefinition;
  /** 数值颜色权重的解析模式，区分同一声明在不同主题下的结果 */
  mode: ThemeMode;
  /** 依次取显式值、定义默认值或内置默认值，再舍入后的基础尺寸 */
  size: number;
  /** 经 `paramsSchema` 解析校验后的图案专属参数 */
  params: JsonObject;
  /** 已完成继承与虚线简写展开的基础线型 */
  style: PatternLineResolution;
  fill?: InputPaintResolution;
  /** 相对基础线型解析局部线型覆盖（支持嵌套绘制与循环依赖保护） */
  resolveLineStyle: (override: IRPatternLineStyle) => PatternLineResolution;
};

/** 供编译阶段生成绘制资源的解析结果 */
export type PaintResolution =
  | {
      /** 标识这是绘制资源解析结果 */
      kind: 'paint';
      /** 原始绘制配置 */
      spec: Exclude<IRPaint, { kind: 'pattern' }>;
    }
  | {
      /** 内部绘制资源分类 */
      kind: 'paint';
      /** 原始图案声明 */
      spec: IRPatternPaint;
      /** 图案定义、尺寸和线型的解析结果 */
      pattern: PatternResolution;
    };

/** 解析后的颜色字符串或绘制资源输入 */
export type InputPaintResolution = string | PaintResolution;

/** 已绑定裁剪定义并通过其 schema 解析的裁剪配置 */
export type ClipResolution = {
  /** 原始裁剪配置 */
  spec: IRClip;
  /** 已绑定的裁剪定义 */
  definition: ClipDefinition;
  /** 裁剪定义的 schema 解析后的完整配置 */
  params: IRClip;
  /** 使用同一注册表解析嵌套裁剪配置 */
  resolve: (clip: IRClip) => ClipResolution;
};
