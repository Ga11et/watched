import type { ReadStream } from 'node:fs';

export type FileAttachment =
  | { kind: 'attached'; path: string }
  | { kind: 'unavailable' }
  | { kind: 'conflict' };

export interface FileContent {
  readonly contentType: string;
  readonly stream: ReadStream;
  readonly size: number;
}
