export interface UploadRef {
  readonly fileId: string;
  readonly ownerId: string;
}

export interface UploadedFile {
  readonly path: string;
  readonly contentType: string;
}
