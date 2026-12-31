import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { GamesModule } from './games/games.module';
import { DirectorsModule } from './directors/directors.module';
import { MoviesModule } from './movies/movies.module';
import { SeriesModule } from './series/series.module';
import { BooksModule } from './books/books.module';
import { AuthorsModule } from './authors/authors.module';
import { FilesModule } from './files/files.module';
import { PublishersModule } from './publishers/publishers.module';
import { DevelopersModule } from './developers/developers.module';
import { UserListsModule } from './user-lists/user-lists.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ApiExceptionFilter } from './common/api-exception.filter';
import { getDatabaseOptions } from './database/database.config';

@Module({
  imports: [
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), 'uploads'),
      serveRoot: '/uploads',
    }),
    TypeOrmModule.forRoot(getDatabaseOptions()),
    GamesModule,
    DirectorsModule,
    MoviesModule,
    SeriesModule,
    BooksModule,
    AuthorsModule,
    FilesModule,
    PublishersModule,
    DevelopersModule,
    AuthModule,
    UsersModule,
    UserListsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useClass: ApiExceptionFilter,
    },
  ],
})
export class AppModule {}
