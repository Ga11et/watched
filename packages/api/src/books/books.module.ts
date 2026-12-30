import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthorsModule } from '../authors/authors.module';
import { FilesModule } from '../files/files.module';
import { CreateBookAction } from './actions/create-book.action';
import { DeleteBookAction } from './actions/delete-book.action';
import { UpdateBookAction } from './actions/update-book.action';
import { BooksController } from './books.controller';
import { BooksRepository } from './books.repository';
import { BooksService } from './books.service';
import { Book } from './entities/book.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Book]), AuthorsModule, FilesModule],
  controllers: [BooksController],
  providers: [
    BooksRepository,
    BooksService,
    CreateBookAction,
    UpdateBookAction,
    DeleteBookAction,
  ],
})
export class BooksModule {}
