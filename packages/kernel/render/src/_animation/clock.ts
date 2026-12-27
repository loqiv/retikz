/** rAF 注册返回前后共享的 frame ownership */
type ClockFrameRegistration = {
  /** rAF 返回的 handle；注册尚未返回时为 null */
  id: number | null;
  /** callback 是否已经同步或异步消费该 frame */
  consumed: boolean;
};

/** 播放控制句柄（manual trigger / runtime 暴露给调用方） */
export type AnimationControls = {
  /** 开始 / 继续播放 */
  play: () => void;
  /** 暂停（保留当前时刻） */
  pause: () => void;
  /** 跳到指定时刻（毫秒）并渲染该帧 */
  seek: (timeMs: number) => void;
  /** 停止并释放（rAF / observer / listener） */
  dispose: () => void;
  /** 当前时刻（毫秒） */
  readonly time: number;
  /** 是否在播放 */
  readonly isRunning: boolean;
};

/** 基于 `requestAnimationFrame` 的共享动画时钟配置 */
type ClockOptions = {
  /** 每帧渲染回调，接收当前绝对时间（毫秒） */
  onFrame: (timeMs: number) => void;
  /** 有限总时长（毫秒），到达末尾后停止在末帧；`null` 或 `Infinity` 表示持续播放 */
  durationMs?: number | null;
};

/** 场景级共享动画时钟，每帧驱动重绘并在到达有限时长后停在末帧；无 rAF 环境下同步定格单帧 */
export class AnimationClock implements AnimationControls {
  private readonly onFrame: (timeMs: number) => void;
  private readonly raf: typeof globalThis.requestAnimationFrame | undefined;
  private readonly caf: typeof globalThis.cancelAnimationFrame | undefined;
  private readonly finiteEnd: number | undefined;

  private isClockRunning = false;
  // 当前待执行 frame 的注册所有权；id 发布前也可被同步 cleanup 关闭 gate
  private frameRegistration: ClockFrameRegistration | null = null;
  private stopping = false;
  private frameCancellationInProgress = false;
  private cleanupStarted = false;
  private cleanupInProgress = false;
  private stamp = 0;
  private baseTime = 0;
  private currentTime = 0;

  get time(): number {
    return this.currentTime;
  }

  get isRunning(): boolean {
    return this.isClockRunning && !this.cleanupStarted;
  }

  constructor(options: ClockOptions) {
    this.onFrame = options.onFrame;
    this.raf = typeof globalThis.requestAnimationFrame === 'function' ? globalThis.requestAnimationFrame : undefined;
    this.caf = typeof globalThis.cancelAnimationFrame === 'function' ? globalThis.cancelAnimationFrame : undefined;
    this.finiteEnd = options.durationMs != null && Number.isFinite(options.durationMs) ? options.durationMs : undefined;
  }

  play(): void {
    if (this.isClockRunning || this.cleanupStarted) return;
    if (!this.raf) {
      // 无 rAF：同步时钟读数并定格末帧（有限）/ 起点
      this.currentTime = this.finiteEnd ?? 0;
      this.baseTime = this.currentTime;
      this.onFrame(this.currentTime);
      return;
    }

    this.isClockRunning = true;
    this.stamp = performance.now();
    this.scheduleFrame();
  }

  pause(): void {
    if (!this.isClockRunning || this.stopping || this.cleanupStarted) return;

    const registration = this.frameRegistration;
    let cancellationFailed = false;
    let cancellationCause: unknown;
    this.stopping = true;

    try {
      this.cancelFrameRegistration(registration);
      this.isClockRunning = false;
      this.baseTime = this.currentTime;
    } catch (cause) {
      cancellationFailed = true;
      cancellationCause = cause;
    } finally {
      this.stopping = false;
    }

    if (!cancellationFailed) return;
    if (this.shouldRestoreFrame(registration)) this.scheduleFrame();
    throw cancellationCause;
  }

  seek(timeMs: number): void {
    if (this.cleanupStarted) return;

    this.baseTime = timeMs;
    this.currentTime = timeMs;
    this.stamp = performance.now();
    this.onFrame(timeMs);
  }

  dispose(): void {
    if (this.cleanupInProgress) return;

    this.cleanupStarted = true;
    this.isClockRunning = false;
    this.cleanupInProgress = true;

    try {
      this.cancelFrameRegistration(this.frameRegistration);
    } finally {
      this.cleanupInProgress = false;
    }
  }

  // 外部 rAF 注册返回后重新读取当前 registration 的发布资格
  private canPublishFrame(registration: ClockFrameRegistration): boolean {
    return this.isClockRunning && !this.stopping && !this.cleanupStarted && this.frameRegistration === registration;
  }

  // cancel 失败返回后判断同步消费的 frame 是否需要恢复推进链
  private shouldRestoreFrame(registration: ClockFrameRegistration | null): boolean {
    return registration?.consumed === true && this.frameRegistration === null && this.isRunning;
  }

  // 取消已发布 handle；失败时保留 registration 供后续 dispose 重试
  private cancelFrameRegistration(registration: ClockFrameRegistration | null): void {
    const frame = registration?.id;
    if (frame === null || frame === undefined) return;
    if (!this.caf) {
      if (this.frameRegistration === registration) this.frameRegistration = null;
      return;
    }

    if (this.frameCancellationInProgress) return;

    this.frameCancellationInProgress = true;

    try {
      this.caf.call(globalThis, frame);
      if (this.frameRegistration === registration) this.frameRegistration = null;
    } finally {
      this.frameCancellationInProgress = false;
    }
  }

  private tick(): void {
    if (!this.isClockRunning || this.stopping || this.cleanupStarted) return;

    this.currentTime = this.baseTime + (performance.now() - this.stamp);
    if (this.finiteEnd !== undefined && this.currentTime >= this.finiteEnd) {
      this.currentTime = this.finiteEnd;
      this.baseTime = this.finiteEnd;
      this.isClockRunning = false;
      this.onFrame(this.currentTime);
      return;
    }

    try {
      this.onFrame(this.currentTime);
    } catch (cause) {
      this.isClockRunning = false;
      this.baseTime = this.currentTime;
      throw cause;
    }
    if (this.isRunning && this.frameRegistration === null) this.scheduleFrame();
  }

  // 注册下一帧，并在同步重入关闭 gate 后接管返回 handle 的清理
  private scheduleFrame(): void {
    if (!this.raf || !this.isClockRunning || this.stopping) return;

    const registration: ClockFrameRegistration = { id: null, consumed: false };
    this.frameRegistration = registration;
    let frame: number;
    try {
      frame = this.raf.call(globalThis, () => {
        registration.consumed = true;
        if (this.frameRegistration === registration) this.frameRegistration = null;
        this.tick();
      });
    } catch (cause) {
      if (this.frameRegistration === registration) this.frameRegistration = null;
      this.isClockRunning = false;
      this.baseTime = this.currentTime;
      throw cause;
    }
    registration.id = frame;
    if (registration.consumed) return;
    if (this.canPublishFrame(registration)) return;

    this.cancelFrameRegistration(registration);
  }
}
