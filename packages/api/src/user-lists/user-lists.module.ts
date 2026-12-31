import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserListsController } from './user-lists.controller';
import { UserListsService } from './user-lists.service';
import { UserListsForUsersService } from './user-lists-for-users.service';
import { UserListsRepository } from './user-lists.repository';
import { RolesGuard } from '../auth/roles.guard';
import { UserBook } from './entities/user-book.entity';
import { UserMovie } from './entities/user-movie.entity';
import { UserSeries } from './entities/user-series.entity';
import { UserGame } from './entities/user-game.entity';
import { Book } from '../books/entities/book.entity';
import { Author } from '../authors/entities/author.entity';
import { Movie } from '../movies/entities/movie.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      UserBook,
      UserMovie,
      UserSeries,
      UserGame,
      Book,
      Author,
      Movie,
    ]),
  ],
  controllers: [UserListsController],
  providers: [
    UserListsService,
    RolesGuard,
    UserListsRepository,
    UserListsForUsersService,
  ],
  exports: [UserListsForUsersService],
})
export class UserListsModule {}
