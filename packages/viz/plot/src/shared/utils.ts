/** 默认整图宽度（user units），用于 lowering 与 locator 缺省尺寸 */
export const DEFAULT_PLOT_WIDTH = 480;

/** 默认整图高度（user units），用于 lowering 与 locator 缺省尺寸 */
export const DEFAULT_PLOT_HEIGHT = 300;

/** label 字号（测量与实绘共用），无显式 fontSize 时的默认值 */
export const DEFAULT_FONT_SIZE = 11;

/** 默认刻度线长（user units）；axis 与 guide 复用 */
export const DEFAULT_AXIS_TICK_LENGTH = 6;

/** 默认刻度线到 label 的间距（user units）；axis 与 guide 共用 */
export const DEFAULT_AXIS_LABEL_GAP = 4;

/** 返回分面排列暴露给图元与坐标轴绑定的稳定坐标视图标识 */
export const formatFacetViewId = (arrangement: { id: string; view?: string }): string =>
  arrangement.view ?? arrangement.id;

/** 格式化共享轨道中单条轨道的稳定坐标视图标识 */
export const formatTrackViewId = (
  arrangement: { id: string; viewIdTemplate?: string },
  track: { id: string; view?: string },
): string =>
  track.view ??
  (arrangement.viewIdTemplate ?? '{arrangement}.track.{track}')
    .replaceAll('{arrangement}', arrangement.id)
    .replaceAll('{track}', track.id);
