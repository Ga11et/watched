import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FilesModule } from '../files/files.module';
import { CreateMovieAction } from './actions/create-movie.action';
import { DeleteMovieAction } from './actions/delete-movie.action';
import { UpdateMovieAction } from './actions/update-movie.action';
import { MoviesForUserListsService } from './movies-for-user-lists.service';
import { MoviesController } from './movies.controller';
import { MoviesRepository } from './movies.repository';
import { MoviesService } from './movies.service';
import { Movie } from './entities/movie.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Movie]), FilesModule],
  controllers: [MoviesController],
  providers: [
    MoviesRepository,
    MoviesService,
    MoviesForUserListsService,
    CreateMovieAction,
    UpdateMovieAction,
    DeleteMovieAction,
  ],
  exports: [MoviesForUserListsService],
})
export class MoviesModule {}
