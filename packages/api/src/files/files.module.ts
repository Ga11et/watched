import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MediaFile } from './entities/media-file.entity';
import { FilesForAuthorsService } from './files-for-authors.service';
import { FilesForBooksService } from './files-for-books.service';
import { FilesForDevelopersService } from './files-for-developers.service';
import { FilesForDirectorsService } from './files-for-directors.service';
import { FilesForMoviesService } from './files-for-movies.service';
import { FilesForPublishersService } from './files-for-publishers.service';
import { FilesController } from './files.controller';
import { FilesRepository } from './files.repository';
import { FilesService } from './files.service';

const attachmentServices = [
  FilesForAuthorsService,
  FilesForDevelopersService,
  FilesForDirectorsService,
  FilesForPublishersService,
  FilesForBooksService,
  FilesForMoviesService,
];

@Module({
  imports: [TypeOrmModule.forFeature([MediaFile])],
  controllers: [FilesController],
  providers: [FilesRepository, FilesService, ...attachmentServices],
  exports: attachmentServices,
})
export class FilesModule {}
