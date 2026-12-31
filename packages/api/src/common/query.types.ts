import type { ActionResult } from './action.types';

export type QueryResult<Data, Failure> = Exclude<
  ActionResult<Data, Failure>,
  { status: 'skip' }
>;
