/** 单个 id 的虚拟时钟态 */
type IdEntry = {
  /** 有效时刻 = `globalTime - offset`；restart 把 offset 设为当前 globalTime，使有效时刻归零 */
  offset: number;
  /** 暂停时定格的有效时刻；null 表示未暂停 */
  pausedAt: number | null;
  /** 是否播放该 id 的非自动播（manual / visible / onEvent）track */
  isActive: boolean;
  /** true 时该 id 渲染 base 静止态，跳过全部 track */
  isStopped: boolean;
};

/** 虚拟时钟状态快照条目，供 renderer transaction rollback 使用 */
type IdClockSnapshot = ReadonlyArray<readonly [string, Readonly<IdEntry>]>;

/** 按元素 ID 维护的可变虚拟时钟状态存储 */
export class IdClockStore {
  private readonly clockEntries = new Map<string, IdEntry>();

  /** 获取指定 ID 的有效播放时刻（暂停时返回暂停时刻，否则返回相对播放起点的已流逝时间；未登记时返回 `globalTime`） */
  timeFor(id: string | undefined, globalTime: number): number {
    if (id === undefined) return globalTime;

    const entry = this.clockEntries.get(id);
    return !entry ? globalTime : (entry.pausedAt ?? globalTime - entry.offset);
  }

  /** 判断是否应播放该 ID 的非自动播轨道（调用 `play` 或 `restart` 后为 `true`） */
  isActive(id: string | undefined): boolean {
    return id === undefined ? false : (this.clockEntries.get(id)?.isActive ?? false);
  }

  /** 判断该 ID 是否处于暂停状态 */
  isPaused(id: string | undefined): boolean {
    return id === undefined ? false : this.clockEntries.get(id)?.pausedAt !== null && this.clockEntries.has(id);
  }

  /** 判断该 ID 是否处于停止状态（停止时跳过全部轨道、渲染静态原貌） */
  isStopped(id: string | undefined): boolean {
    return id === undefined ? false : (this.clockEntries.get(id)?.isStopped ?? false);
  }

  /** 判断是否至少有一个 ID 正在播放（未停止且未暂停）非自动播轨道 */
  hasActive(): boolean {
    for (const entry of this.clockEntries.values()) {
      if (entry.isActive && !entry.isStopped && entry.pausedAt === null) return true;
    }

    return false;
  }

  /** 开始或继续播放：清除暂停状态并激活非自动播轨道 */
  play(id: string, globalTime: number): void {
    const entry = this.getOrCreateClockEntry(id);
    if (entry.pausedAt !== null) {
      entry.offset = globalTime - entry.pausedAt;
      entry.pausedAt = null;
    }

    entry.isActive = true;
    entry.isStopped = false;
  }

  /** 暂停播放：定格在当前有效时刻 */
  pause(id: string, globalTime: number): void {
    const entry = this.getOrCreateClockEntry(id);
    if (entry.pausedAt === null) entry.pausedAt = globalTime - entry.offset;
    entry.isStopped = false;
  }

  /** 从头重播：有效时刻归零并激活 */
  restart(id: string, globalTime: number): void {
    const entry = this.getOrCreateClockEntry(id);
    entry.offset = globalTime;
    entry.pausedAt = null;
    entry.isActive = true;
    entry.isStopped = false;
  }

  /** 停止播放：恢复静态原貌 */
  stop(id: string): void {
    const entry = this.getOrCreateClockEntry(id);
    entry.isStopped = true;
    entry.isActive = false;
    entry.pausedAt = null;
  }

  /** 跳到有效时刻 timeMs */
  seek(id: string, timeMs: number, globalTime: number): void {
    const entry = this.getOrCreateClockEntry(id);
    entry.isStopped = false;
    entry.isActive = true;
    if (entry.pausedAt !== null) entry.pausedAt = timeMs;
    else entry.offset = globalTime - timeMs;
  }

  /** 保留激活/暂停语义并把该 id 时间轴归零 */
  restartTimeline(id: string, globalTime: number): void {
    const entry = this.getOrCreateClockEntry(id);
    entry.offset = globalTime;
    if (entry.pausedAt !== null) entry.pausedAt = 0;
    entry.isStopped = false;
  }

  /** occurrence 移除后释放该 id 的虚拟时钟态 */
  remove(id: string): void {
    this.clockEntries.delete(id);
  }

  /** 捕获当前全部虚拟时钟态，供 renderer transaction rollback */
  capture(): IdClockSnapshot {
    return Object.freeze(Array.from(this.clockEntries, ([id, entry]) => [id, Object.freeze({ ...entry })] as const));
  }

  /** 恢复先前捕获的虚拟时钟态 */
  restore(snapshot: IdClockSnapshot): void {
    this.clockEntries.clear();
    for (const [id, entry] of snapshot) this.clockEntries.set(id, { ...entry });
  }

  private getOrCreateClockEntry(id: string): IdEntry {
    let entry = this.clockEntries.get(id);
    if (!entry) {
      entry = { offset: 0, pausedAt: null, isActive: false, isStopped: false };
      this.clockEntries.set(id, entry);
    }

    return entry;
  }
}
