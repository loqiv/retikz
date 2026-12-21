import { BlockTitleSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const blockTitleSuite = subject(BlockTitleSchema, cases);
