import { Injectable } from '@nestjs/common';
import { FileAttachmentsService } from './file-attachments.service';

@Injectable()
export class FilesForMoviesService extends FileAttachmentsService {}
