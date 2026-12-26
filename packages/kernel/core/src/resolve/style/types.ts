export type { MergedScopeDefaults } from '../../contract';

/** 整体、填充和描边各自的不透明度，缺省字段保持省略 */
export type GraphicOpacityResolution = {
  /** 主体整体不透明度 */
  opacity?: number;
  /** 填充区域不透明度 */
  fillOpacity?: number;
  /** 描边区域不透明度 */
  strokeOpacity?: number;
};
