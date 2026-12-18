import { TableCellPayloadKind } from '../../schemas';
import type { InputTableCellPresentation } from '../presentation';
import type { TableCellPlanResolution } from './types';

/** 将已解析的单元格计划按规范顺序投影为呈现阶段输入载体列表 */
export const presentationInputsOfTableCellPlans = (
  plans: ReadonlyArray<TableCellPlanResolution>,
): ReadonlyArray<InputTableCellPresentation> =>
  plans.map(plan =>
    plan.kind === TableCellPayloadKind.Value
      ? {
          kind: plan.kind,
          ...(plan.cellId === undefined ? {} : { cellId: plan.cellId }),
          presentation: plan.presentation,
          appearance: plan.appearance,
        }
      : {
          kind: plan.kind,
          ...(plan.cellId === undefined ? {} : { cellId: plan.cellId }),
          appearance: plan.appearance,
        },
  );
