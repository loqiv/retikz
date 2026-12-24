import type { DataRecord } from '@retikz/data';
import { readFieldPath } from '@retikz/data';

import type { DatumIdRegistrar } from '../contract';
import { formatIdentifierSlug } from '../contract';
import { RetikzPlotError } from '../error';

/** 创建跨 mark 共享的 plot 级 datum id 登记器；缺字段、重复 id 或 slug 碰撞时直接抛出错误 */
export const createDatumIdRegistrar = (datumIdField: string, plotId: string): DatumIdRegistrar => {
  const seenIds = new Map<string, unknown>();
  return (row: DataRecord): string => {
    const raw = readFieldPath(row, datumIdField);
    if (raw === undefined) {
      throw new RetikzPlotError(
        `plot: datumIdField "${datumIdField}" missing on a row; every row must carry the id field (cannot synthesize a stable anchor)`,
      );
    }

    const id = `${plotId}.datum.${formatIdentifierSlug(raw)}`;
    const prior = seenIds.get(id);
    if (prior !== undefined && prior !== raw) {
      throw new RetikzPlotError(
        `plot: datumIdField "${datumIdField}" values "${String(prior)}" and "${String(raw)}" collide to the same datum id "${id}"; anchors must be unique`,
      );
    }

    if (seenIds.has(id)) {
      throw new RetikzPlotError(
        `plot: duplicate datumIdField "${datumIdField}" value "${String(raw)}" → duplicate datum id "${id}"; anchors must be unique`,
      );
    }

    seenIds.set(id, raw);

    return id;
  };
};
