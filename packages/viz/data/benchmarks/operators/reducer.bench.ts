import { DEFAULT_DATA_TRANSFORM_CONTEXT, resolveDataReducerImplementationRegistry } from '@retikz/data';
import { expect } from 'vitest';

import { rowCounts, dataBench, makeRows } from '../_workloads';

for (const count of rowCounts) {
  for (const kind of ['sum', 'median']) {
    dataBench('operators', 'reducer/' + kind, 'rows=' + count, () => {
      const rows = makeRows(count);
      const reducer = resolveDataReducerImplementationRegistry().get(kind)!;
      const metric = reducer.definition.schema.parse({ kind, field: 'x', as: 'value' });
      const expected = kind === 'sum' ? (count * (count - 1)) / 2 : (count - 1) / 2;
      return {
        run: () => reducer.reduce(rows, metric as never, DEFAULT_DATA_TRANSFORM_CONTEXT),
        verify: result => expect(result).toEqual({ value: expected }),
      };
    });
  }
}
