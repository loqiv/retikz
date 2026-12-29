const EMPTY_DASH: ReadonlyArray<number> = [];

const isDashEqual = (a: ReadonlyArray<number> | undefined, b: ReadonlyArray<number>): boolean => {
  if (a === b) return true;
  if (a === undefined || a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
};

/**
 * 单帧作用域的 Canvas 2D 上下文状态追踪器
 * @description 仅在单次 `drawScene` 生命周期内镜像已写入的样式状态以跳过冗余上下文赋值，并在按需 `save` / `restore` 边界同步栈帧，绝不跨帧持久化
 */
export class CanvasStateTracker {
  private fillStyle: string | CanvasGradient | CanvasPattern | undefined;
  private strokeStyle: string | CanvasGradient | CanvasPattern | undefined;
  private lineWidth: number | undefined;
  private lineCap: CanvasLineCap | undefined;
  private lineJoin: CanvasLineJoin | undefined;
  private lineDash: ReadonlyArray<number> | undefined;
  private lineDashOffset: number | undefined;
  private font: string | undefined;
  private textAlign: CanvasTextAlign | undefined;
  private textBaseline: CanvasTextBaseline | undefined;

  constructor(private readonly context2d: CanvasRenderingContext2D) {}

  /** 以配对的 `save()` / `restore()` 包裹局部绘制作用域，并在退出时无条件同步还原状态镜像 */
  withScope<T>(draw: () => T): T {
    const prevFillStyle = this.fillStyle;
    const prevStrokeStyle = this.strokeStyle;
    const prevLineWidth = this.lineWidth;
    const prevLineCap = this.lineCap;
    const prevLineJoin = this.lineJoin;
    const prevLineDash = this.lineDash;
    const prevLineDashOffset = this.lineDashOffset;
    const prevFont = this.font;
    const prevTextAlign = this.textAlign;
    const prevTextBaseline = this.textBaseline;

    this.context2d.save();
    try {
      return draw();
    } finally {
      this.context2d.restore();
      this.fillStyle = prevFillStyle;
      this.strokeStyle = prevStrokeStyle;
      this.lineWidth = prevLineWidth;
      this.lineCap = prevLineCap;
      this.lineJoin = prevLineJoin;
      this.lineDash = prevLineDash;
      this.lineDashOffset = prevLineDashOffset;
      this.font = prevFont;
      this.textAlign = prevTextAlign;
      this.textBaseline = prevTextBaseline;
    }
  }

  /** 仅当目标填充样式与当前镜像不同时写入 `fillStyle` */
  setFillStyle(value: string | CanvasGradient | CanvasPattern): void {
    if (this.fillStyle === value) return;
    this.fillStyle = value;
    this.context2d.fillStyle = value;
  }

  /** 仅当目标描边样式与当前镜像不同时写入 `strokeStyle` */
  setStrokeStyle(value: string | CanvasGradient | CanvasPattern): void {
    if (this.strokeStyle === value) return;
    this.strokeStyle = value;
    this.context2d.strokeStyle = value;
  }

  /** 仅当目标线宽与当前镜像不同时写入 `lineWidth` */
  setLineWidth(value: number): void {
    if (this.lineWidth === value) return;
    this.lineWidth = value;
    this.context2d.lineWidth = value;
  }

  /** 仅当目标线帽与当前镜像不同时写入 `lineCap` */
  setLineCap(value: CanvasLineCap): void {
    if (this.lineCap === value) return;
    this.lineCap = value;
    this.context2d.lineCap = value;
  }

  /** 仅当目标线段连接样式与当前镜像不同时写入 `lineJoin` */
  setLineJoin(value: CanvasLineJoin): void {
    if (this.lineJoin === value) return;
    this.lineJoin = value;
    this.context2d.lineJoin = value;
  }

  /** 仅当目标虚线序列与当前镜像内容不同时调用 `setLineDash` */
  setLineDash(value: ReadonlyArray<number> | undefined): void {
    const next = value === undefined || value.length === 0 ? EMPTY_DASH : value;
    if (isDashEqual(this.lineDash, next)) return;
    this.lineDash = next;
    this.context2d.setLineDash(next as Array<number>);
  }

  /** 仅当目标虚线偏移与当前镜像不同时写入 `lineDashOffset` */
  setLineDashOffset(value: number): void {
    if (this.lineDashOffset === value) return;
    this.lineDashOffset = value;
    this.context2d.lineDashOffset = value;
  }

  /** 仅当目标字体串与当前镜像不同时写入 `font` */
  setFont(value: string): void {
    if (this.font === value) return;
    this.font = value;
    this.context2d.font = value;
  }

  /** 仅当目标水平对齐与当前镜像不同时写入 `textAlign` */
  setTextAlign(value: CanvasTextAlign): void {
    if (this.textAlign === value) return;
    this.textAlign = value;
    this.context2d.textAlign = value;
  }

  /** 仅当目标文本基线与当前镜像不同时写入 `textBaseline` */
  setTextBaseline(value: CanvasTextBaseline): void {
    if (this.textBaseline === value) return;
    this.textBaseline = value;
    this.context2d.textBaseline = value;
  }
}

/** 为指定 `CanvasRenderingContext2D` 创建初始未知态的单帧状态追踪器 */
export const createCanvasStateTracker = (context2d: CanvasRenderingContext2D): CanvasStateTracker =>
  new CanvasStateTracker(context2d);
