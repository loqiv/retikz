import type { DataLineageEvent, DataLineageOptions } from '@retikz/data';
import { RetikzDataError } from '@retikz/data';

/** 仅在 SVG 和血缘均生成成功后交付事件，保持 Data 的回调错误契约。 */
export const deferLineageSink = (options?: DataLineageOptions) => {
  const sink = options?.sink;
  if (sink === undefined) return { options };
  const events: Array<DataLineageEvent> = [];
  return {
    options: { ...options, sink: (event: DataLineageEvent) => events.push(event) },
    flush: () => {
      try {
        for (const event of events) sink(event);
      } catch (cause) {
        if (cause instanceof RetikzDataError) throw cause;
        throw new RetikzDataError('data lineage: sink callback failed', { cause });
      }
    },
  };
};
