type Listener<TSnapshot> = (value: TSnapshot) => void;

type Notification<TSnapshot> = {
  value: TSnapshot;
  subscribers: Array<[Listener<TSnapshot>, () => boolean]>;
};

/** 同步嵌套提交只排队，当前版本通知完毕后再分发下一版本。 */
export class RuntimeSubscriptions<TSnapshot> {
  private readonly listeners = new Map<Listener<TSnapshot>, () => boolean>();
  private readonly pending = new Set<Notification<TSnapshot>>();
  private dispatching = false;

  constructor(private readonly report: (cause: unknown) => void) {}

  subscribe(listener: Listener<TSnapshot>) {
    const current = this.listeners.get(listener);
    if (current) return current;
    const unsubscribe = (): boolean => this.listeners.get(listener) === unsubscribe && this.listeners.delete(listener);
    this.listeners.set(listener, unsubscribe);
    return unsubscribe;
  }

  publish(value: TSnapshot) {
    if (!this.listeners.size) return;
    this.pending.add({ value, subscribers: Array.from(this.listeners) });
    if (this.dispatching) return;
    this.dispatching = true;
    try {
      for (const notification of this.pending) {
        this.pending.delete(notification);
        for (const [listener, subscription] of notification.subscribers) {
          if (this.listeners.get(listener) !== subscription) continue;
          try {
            listener(notification.value);
          } catch (cause) {
            this.report(cause);
          }
        }
      }
    } finally {
      this.dispatching = false;
      this.pending.clear();
    }
  }

  clear() {
    this.listeners.clear();
    this.pending.clear();
  }
}
