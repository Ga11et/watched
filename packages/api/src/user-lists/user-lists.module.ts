import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserListsController } from './user-lists.controller';
import { UserListsService } from './user-lists.service';
import { UsersModule } from '../users/users.module';
import { GetUserListQuery } from './queries/get-user-list.query';
import { GetUserMovieQuery } from './queries/get-user-movie.query';
import { UserListsRepository } from './user-lists.repository';

import { UserBook } from './entities/user-book.entity';
import { UserMovie } from './entities/user-movie.entity';
import { UserSeries } from './entities/user-series.entity';
import { UserGame } from './entities/user-game.entity';
import { Book } from '../books/entities/book.entity';
import { Author } from '../authors/entities/author.entity';
import { MoviesModule } from '../movies/movies.module';
import { CreateUserMovieAction } from './actions/create-user-movie.action';
import { UpdateUserMovieAction } from './actions/update-user-movie.action';

@Module({
  imports: [
    UsersModule,
    MoviesModule,
    TypeOrmModule.forFeature([
      UserBook,
      UserMovie,
      UserSeries,
      UserGame,
      Book,
      Author,
    ]),
  ],
  controllers: [UserListsController],
  providers: [
    UserListsService,
    UserListsRepository,
    GetUserListQuery,
    GetUserMovieQuery,
    CreateUserMovieAction,
    UpdateUserMovieAction,
  ],
})
export class UserListsModule {}
