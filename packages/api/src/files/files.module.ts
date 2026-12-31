import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MediaFile } from './entities/media-file.entity';
import { FileAttachmentsService } from './file-attachments.service';
import { FilesController } from './files.controller';
import { FilesRepository } from './files.repository';
import { FilesService } from './files.service';

@Module({
  imports: [TypeOrmModule.forFeature([MediaFile])],
  controllers: [FilesController],
  providers: [FilesRepository, FilesService, FileAttachmentsService],
  exports: [FileAttachmentsService],
})
export class FilesModule {}
