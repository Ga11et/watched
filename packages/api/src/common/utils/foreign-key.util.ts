import { QueryFailedError } from 'typeorm';

export function violatesForeignKey(
  error: unknown,
  constraint: string,
): boolean {
  return (
    error instanceof QueryFailedError &&
    'code' in error &&
    error.code === '23503' &&
    'constraint' in error &&
    error.constraint === constraint
  );
}
