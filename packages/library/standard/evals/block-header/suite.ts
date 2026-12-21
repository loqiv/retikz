import { BlockHeaderSchema } from '@retikz/standard/block';

import { subject } from '../subject';
import { cases } from './cases/authoring.eval';

export const blockHeaderSuite = subject(BlockHeaderSchema, cases);
