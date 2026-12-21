import { BlockFooterSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const blockFooterSuite = subject(BlockFooterSchema, cases);
