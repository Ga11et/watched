import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DirectorsModule } from '../directors/directors.module';
import { FilesModule } from '../files/files.module';
import { CreateMovieAction } from './actions/create-movie.action';
import { DeleteMovieAction } from './actions/delete-movie.action';
import { UpdateMovieAction } from './actions/update-movie.action';
import { MoviesController } from './movies.controller';
import { MoviesRepository } from './movies.repository';
import { MoviesService } from './movies.service';
import { Movie } from './entities/movie.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Movie]), DirectorsModule, FilesModule],
  controllers: [MoviesController],
  providers: [
    MoviesRepository,
    MoviesService,
    CreateMovieAction,
    UpdateMovieAction,
    DeleteMovieAction,
  ],
})
export class MoviesModule {}
