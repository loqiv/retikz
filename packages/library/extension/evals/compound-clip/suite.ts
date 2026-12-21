import { resolveClip, resolveClipRegistry } from '@retikz/core';
import type { IRClip } from '@retikz/core';
import { CompoundClipSchema, extensionClipDefinitions } from '@retikz/extension';

import { subject } from '../subject';
import { cases } from './cases/parameters.eval';

const clipRegistry = resolveClipRegistry(extensionClipDefinitions);
function validateChildren(clip: IRClip): void {
  const binding = resolveClip(clip, { clipRegistry });
  if (binding.definition.kind === 'compound') {
    for (const child of CompoundClipSchema.parse(binding.params).params.children) validateChildren(child);
  }
}

export const suite = subject(CompoundClipSchema, cases, {
  validateBindings: input => input.params.children.forEach(validateChildren),
});
