import { BlockFieldSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const blockFieldSuite = subject(BlockFieldSchema, cases);
