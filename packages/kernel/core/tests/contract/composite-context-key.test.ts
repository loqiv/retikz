import { expect, it } from 'vitest';

import { createCompositeContextKey } from '../../src';

it('同名键身份独立', () => {
  expect(createCompositeContextKey('id')).not.toBe(createCompositeContextKey('id'));
});
