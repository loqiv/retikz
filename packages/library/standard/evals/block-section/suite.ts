import { BlockSectionSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const blockSectionSuite = subject(BlockSectionSchema, cases);
