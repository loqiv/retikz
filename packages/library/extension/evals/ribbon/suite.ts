import {
  RibbonPathSchema,
  extensionRibbonCapDefinitions,
  defineRibbonCap,
  defineRibbonWidthProfile,
  buttRibbonCapDefinition,
} from '@retikz/extension';
import { number, strictObject } from 'zod';

import { resolveRibbonCapRegistry } from '../../src/ribbon/cap-registry';
import { BUILTIN_RIBBON_WIDTH_PROFILES, resolveRibbonWidthProfileRegistry } from '../../src/ribbon/profile-registry';
import { subject } from '../subject';
import { construction } from './cases/construction.eval';
import { hostCases } from './cases/host.eval';
import { projectRibbon } from './projection';

// 与注册题的真实编译检查共用同一组贡献，不把任意开放名视为已注册。
export const customProfile = defineRibbonWidthProfile({
  name: 'flow.custom',
  paramsSchema: strictObject({ gain: number().positive() }),
  widthAt: ({ params }) => params.gain * 4,
});
export const customCap = defineRibbonCap({
  name: 'port.custom',
  paramsSchema: strictObject({ size: number().positive() }),
  resolve: context => {
    const extension = context.params.size;
    const [x, y] = context.center;
    const [dx, dy] = context.outward;
    const { commands } = buttRibbonCapDefinition.resolve({
      ...context,
      center: [x + extension * dx, y + extension * dy],
      params: {},
    });
    return { commands, extension };
  },
});
const profiles = resolveRibbonWidthProfileRegistry(BUILTIN_RIBBON_WIDTH_PROFILES, [customProfile]);
const caps = resolveRibbonCapRegistry(extensionRibbonCapDefinitions, [customCap]);
export const suite = subject(RibbonPathSchema, [...construction, ...hostCases], {
  project: projectRibbon,
  validateBindings: ({ kindOptions }) => {
    if (kindOptions.mode === 'boundary') return;
    const { width, start, end } = kindOptions;
    if (width.kind === 'profile') {
      const profile = profiles.get(width.name);
      if (!profile) throw Error('Unknown profile: ' + width.name);
      profile.paramsSchema?.parse(width.params ?? {});
    }
    for (const { cap } of [start, end]) {
      const definition = caps.get(cap.name);
      if (!definition) throw Error('Unknown cap: ' + cap.name);
      definition.paramsSchema.parse(cap.params ?? {});
    }
  },
});
