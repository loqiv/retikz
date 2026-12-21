import { it, expect } from 'vitest';

import { suite } from '../suite';

it('中段收窄时，模型可见契约仍标明两端与中点', () => {
  const prompt = suite.prompt(suite.cases[1])?.user;
  expect(prompt).toContain('Width at both endpoints.');
  expect(prompt).toContain('Width at the midpoint; may be smaller than base.');
});
