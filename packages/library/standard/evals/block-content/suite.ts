import { BlockContentSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const blockContentSuite = subject(BlockContentSchema, cases);
