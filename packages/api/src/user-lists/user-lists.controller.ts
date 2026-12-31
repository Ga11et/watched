import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Delete,
  InternalServerErrorException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBody,
  ApiInternalServerErrorResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiBearerSession } from '../auth/auth.decorators';
import type { RequestWithUser } from '../auth/auth.types';
import { ApiErrorDto } from '../common/dto/response/api-error.dto';
import { GetUserListQuery } from './queries/get-user-list.query';
import { GetUserMovieQuery } from './queries/get-user-movie.query';
import {
  bookEntryGuard,
  gameEntryGuard,
  listReadGuard,
  movieEntryGuard,
  seriesEntryGuard,
  userOrAdminGuard,
} from './user-lists.guards';
import type {
  ListReadAccess,
  ListReadResult,
  ListsByOwner,
  CreateUserMovieResult,
  UpdateUserMovieResult,
} from './user-lists.types';
import { CurrentUserBookDto } from './dto/response/current-user-book.dto';
import { UserBookEntryDto } from './dto/response/user-book-entry.dto';
import { UserMovieDto } from './dto/response/user-movie.dto';
import { UserBookDto } from './dto/response/user-book.dto';
import { UserGameDto } from './dto/response/user-game.dto';
import { UserSeriesDto } from './dto/response/user-series.dto';
import { CreateUserMovieAction } from './actions/create-user-movie.action';
import { UpdateUserMovieAction } from './actions/update-user-movie.action';
import { UserSeries } from './entities/user-series.entity';
import { UserGame } from './entities/user-game.entity';
import { CreateUserBookDto } from './dto/create-user-book.dto';
import { CreateUserGameDto } from './dto/create-user-game.dto';
import { CreateUserMovieDto } from './dto/create-user-movie.dto';
import { CreateUserSeriesDto } from './dto/create-user-series.dto';
import { UpdateUserBookDto } from './dto/update-user-book.dto';
import { UpdateUserGameDto } from './dto/update-user-game.dto';
import { UpdateUserMovieDto } from './dto/update-user-movie.dto';
import { UpdateUserSeriesDto } from './dto/update-user-series.dto';
import { UserListsService } from './user-lists.service';
import { FileInterceptor } from '@nestjs/platform-express';

function uuidParamPipe(field: 'id' | 'guid'): ParseUUIDPipe {
  return new ParseUUIDPipe({
    exceptionFactory: (message) =>
      new NotFoundException({ message, violations: { [field]: message } }),
  });
}

const resourceIdPipe = uuidParamPipe('id');
const guidPipe = uuidParamPipe('guid');

type ListReadRequest = RequestWithUser & ListReadAccess;

@ApiTags('user-lists')
@ApiBearerSession()
@ApiInternalServerErrorResponse({
  type: ApiErrorDto,
  description: 'Ошибка сервера',
})
@Controller()
export class UserListsController {
  constructor(
    private readonly userListsService: UserListsService,
    private readonly getUserList: GetUserListQuery,
    private readonly getUserMovie: GetUserMovieQuery,
    private readonly createUserMovie: CreateUserMovieAction,
    private readonly updateUserMovie: UpdateUserMovieAction,
  ) {}

  @Get('user-books')
  @UseGuards(userOrAdminGuard)
  @ApiOperation({ summary: 'Получить книги текущего пользователя' })
  @ApiResponse({ status: 200, type: [CurrentUserBookDto] })
  getCurrentUserBooks(
    @Req() request: RequestWithUser,
  ): Promise<CurrentUserBookDto[]> {
    const user = request.user;
    return this.userListsService.getCurrentUserBooks(user.id);
  }

  @Get('user-books/stats')
  @UseGuards(userOrAdminGuard)
  @ApiOperation({
    summary: 'Получить статистику книг текущего пользователя',
    description: 'Возвращает total, thisMonth (по readAt), avgRating',
  })
  @ApiResponse({
    status: 200,
    description: 'Статистика книг пользователя',
    schema: {
      type: 'object',
      properties: {
        total: { type: 'number', description: 'Общее количество книг' },
        thisMonth: {
          type: 'number',
          description: 'Прочитано за текущий месяц',
        },
        avgRating: {
          type: 'number',
          nullable: true,
          description: 'Средний рейтинг',
        },
      },
    },
  })
  getUserBookStats(@Req() request: RequestWithUser) {
    const user = request.user;
    return this.userListsService.getUserBookStats(user.id);
  }

  @Get('user-books/:id')
  @UseGuards(userOrAdminGuard)
  @ApiOperation({ summary: 'Получить книгу текущего пользователя по GUID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CurrentUserBookDto })
  getCurrentUserBook(
    @Param('id', resourceIdPipe) id: string,
    @Req() request: RequestWithUser,
  ): Promise<CurrentUserBookDto> {
    const user = request.user;
    return this.userListsService.getCurrentUserBook(user.id, id);
  }

  @Post('user-books')
  @UseInterceptors(FileInterceptor('cover'))
  @UseGuards(userOrAdminGuard)
  @ApiOperation({ summary: 'Добавить книгу в список текущего пользователя' })
  @ApiBody({ type: CreateUserBookDto })
  @ApiResponse({ status: 201, type: CurrentUserBookDto })
  createCurrentUserBook(
    @Req() request: RequestWithUser,
    @Body() dto: CreateUserBookDto,
    @UploadedFile() cover?: Express.Multer.File,
  ): Promise<CurrentUserBookDto> {
    return this.userListsService.createCurrentUserBook(
      request.user,
      dto,
      cover,
    );
  }

  @Put('user-books/:id')
  @UseGuards(bookEntryGuard)
  @ApiOperation({ summary: 'Обновить запись книги в списке пользователя' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateUserBookDto })
  @ApiResponse({ status: 200, type: UserBookEntryDto })
  updateCurrentUserBook(
    @Param('id', resourceIdPipe) id: string,
    @Req() request: RequestWithUser,
    @Body() dto: UpdateUserBookDto,
  ): Promise<UserBookEntryDto> {
    return this.userListsService.updateCurrentUserBook(id, request.user, dto);
  }

  @Delete('user-books/:id')
  @UseGuards(bookEntryGuard)
  @ApiOperation({ summary: 'Удалить запись книги из списка пользователя' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    schema: { type: 'object', properties: { id: { type: 'string' } } },
  })
  removeCurrentUserBook(
    @Param('id', resourceIdPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.userListsService.removeCurrentUserBook(id, request.user);
  }

  @Get('user-movies')
  @ApiOperation({ summary: 'Получить фильмы текущего пользователя' })
  @ApiResponse({ status: 200, type: [UserMovieDto] })
  async getCurrentUserMovies(
    @Req() request: RequestWithUser,
  ): Promise<UserMovieDto[]> {
    return this.readResult(
      await this.getUserList.execute('movies', {
        userId: request.user.id,
        scope: 'active',
      }),
    );
  }

  @Get('user-movies/stats')
  @UseGuards(userOrAdminGuard)
  @ApiOperation({
    summary: 'Получить статистику фильмов текущего пользователя',
    description: 'Возвращает total, thisMonth (по watchedAt), avgRating',
  })
  @ApiResponse({
    status: 200,
    description: 'Статистика фильмов пользователя',
    schema: {
      type: 'object',
      properties: {
        total: { type: 'number', description: 'Общее количество фильмов' },
        thisMonth: {
          type: 'number',
          description: 'Просмотрено за текущий месяц',
        },
        avgRating: {
          type: 'number',
          nullable: true,
          description: 'Средний рейтинг',
        },
      },
    },
  })
  getUserMovieStats(@Req() request: RequestWithUser) {
    const user = request.user;
    return this.userListsService.getUserMovieStats(user.id);
  }

  @Get('user-movies/:id')
  @UseGuards(listReadGuard)
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Запись не найдена или владелец скрыт',
  })
  @ApiOperation({ summary: 'Получить запись фильма пользователя по GUID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: UserMovieDto })
  async getUserMovieById(
    @Param('id', resourceIdPipe) id: string,
    @Req() { ownerScope }: ListReadRequest,
  ): Promise<UserMovieDto> {
    return this.readResult(await this.getUserMovie.execute(id, ownerScope));
  }

  @Post('user-movies')
  @UseGuards(userOrAdminGuard)
  @ApiOperation({
    summary: 'Добавить существующий фильм по точному названию',
    description:
      'Название сравнивается с учётом регистра и всех пробелов, без нормализации. ' +
      'Допустимы только title, rating, watchedAt и comment; movieId и каталожные поля запрещены. ' +
      'Фильм не создаётся и не редактируется.',
  })
  @ApiBody({ type: CreateUserMovieDto })
  @ApiResponse({ status: 201, type: UserMovieDto })
  @ApiResponse({
    status: 404,
    description: 'Фильм с точным названием не найден',
  })
  @ApiResponse({
    status: 409,
    description:
      'Несколько точных совпадений или фильм уже добавлен пользователем',
  })
  @ApiResponse({
    status: 422,
    description: 'Невалидное тело запроса или лишние поля',
  })
  async createCurrentUserMovie(
    @Req() request: RequestWithUser,
    @Body() dto: CreateUserMovieDto,
  ): Promise<UserMovieDto> {
    return this.movieResult(
      await this.createUserMovie.execute({ ...dto, userId: request.user.id }),
    );
  }

  @Put('user-movies/:id')
  @UseGuards(movieEntryGuard)
  @ApiOperation({ summary: 'Обновить запись фильма в списке пользователя' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateUserMovieDto })
  @ApiResponse({ status: 200, type: UserMovieDto })
  async updateCurrentUserMovie(
    @Param('id', resourceIdPipe) id: string,
    @Req() request: RequestWithUser,
    @Body() dto: UpdateUserMovieDto,
  ): Promise<UserMovieDto> {
    return this.movieResult(
      await this.updateUserMovie.execute({
        ...dto,
        entryId: id,
        actor: request.user,
      }),
    );
  }

  @Delete('user-movies/:id')
  @UseGuards(movieEntryGuard)
  @ApiOperation({ summary: 'Удалить запись фильма из списка пользователя' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    schema: { type: 'object', properties: { id: { type: 'string' } } },
  })
  removeCurrentUserMovie(
    @Param('id', resourceIdPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.userListsService.removeCurrentUserMovie(id, request.user);
  }

  @Get('user-series')
  @ApiOperation({ summary: 'Получить сериалы текущего пользователя' })
  @ApiResponse({ status: 200, type: [UserSeries] })
  getCurrentUserSeries(@Req() request: RequestWithUser) {
    const user = request.user;
    return this.userListsService.getCurrentUserSeries(user.id);
  }

  @Post('user-series')
  @UseGuards(userOrAdminGuard)
  @ApiOperation({ summary: 'Добавить сериал в список текущего пользователя' })
  @ApiBody({ type: CreateUserSeriesDto })
  @ApiResponse({ status: 201, type: UserSeries })
  createCurrentUserSeries(
    @Req() request: RequestWithUser,
    @Body() dto: CreateUserSeriesDto,
  ) {
    return this.userListsService.createCurrentUserSeries(request.user, dto);
  }

  @Put('user-series/:id')
  @UseGuards(seriesEntryGuard)
  @ApiOperation({ summary: 'Обновить запись сериала в списке пользователя' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateUserSeriesDto })
  @ApiResponse({ status: 200, type: UserSeries })
  updateCurrentUserSeries(
    @Param('id', resourceIdPipe) id: string,
    @Req() request: RequestWithUser,
    @Body() dto: UpdateUserSeriesDto,
  ) {
    return this.userListsService.updateCurrentUserSeries(id, request.user, dto);
  }

  @Delete('user-series/:id')
  @UseGuards(seriesEntryGuard)
  @ApiOperation({ summary: 'Удалить запись сериала из списка пользователя' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    schema: { type: 'object', properties: { id: { type: 'string' } } },
  })
  removeCurrentUserSeries(
    @Param('id', resourceIdPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.userListsService.removeCurrentUserSeries(id, request.user);
  }

  @Get('user-games')
  @ApiOperation({ summary: 'Получить игры текущего пользователя' })
  @ApiResponse({ status: 200, type: [UserGame] })
  getCurrentUserGames(@Req() request: RequestWithUser) {
    const user = request.user;
    return this.userListsService.getCurrentUserGames(user.id);
  }

  @Post('user-games')
  @UseGuards(userOrAdminGuard)
  @ApiOperation({ summary: 'Добавить игру в список текущего пользователя' })
  @ApiBody({ type: CreateUserGameDto })
  @ApiResponse({ status: 201, type: UserGame })
  createCurrentUserGame(
    @Req() request: RequestWithUser,
    @Body() dto: CreateUserGameDto,
  ) {
    return this.userListsService.createCurrentUserGame(request.user, dto);
  }

  @Put('user-games/:id')
  @UseGuards(gameEntryGuard)
  @ApiOperation({ summary: 'Обновить запись игры в списке пользователя' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateUserGameDto })
  @ApiResponse({ status: 200, type: UserGame })
  updateCurrentUserGame(
    @Param('id', resourceIdPipe) id: string,
    @Req() request: RequestWithUser,
    @Body() dto: UpdateUserGameDto,
  ) {
    return this.userListsService.updateCurrentUserGame(id, request.user, dto);
  }

  @Delete('user-games/:id')
  @UseGuards(gameEntryGuard)
  @ApiOperation({ summary: 'Удалить запись игры из списка пользователя' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    schema: { type: 'object', properties: { id: { type: 'string' } } },
  })
  removeCurrentUserGame(
    @Param('id', resourceIdPipe) id: string,
    @Req() request: RequestWithUser,
  ) {
    return this.userListsService.removeCurrentUserGame(id, request.user);
  }

  @Get('user-authors')
  getCurrentUserAuthors(): [] {
    return [];
  }

  @Post('user-authors')
  createCurrentUserAuthor(): { created: boolean } {
    return { created: true };
  }

  @Put('user-authors/:id')
  updateCurrentUserAuthor(@Param('id', resourceIdPipe) id: string): {
    id: string;
    updated: boolean;
  } {
    return { id, updated: true };
  }

  @Delete('user-authors/:id')
  removeCurrentUserAuthor(@Param('id', resourceIdPipe) id: string): {
    id: string;
    deleted: boolean;
  } {
    return { id, deleted: true };
  }

  @Get('user-directors')
  getCurrentUserDirectors(): [] {
    return [];
  }

  @Post('user-directors')
  createCurrentUserDirector(): { created: boolean } {
    return { created: true };
  }

  @Put('user-directors/:id')
  updateCurrentUserDirector(@Param('id', resourceIdPipe) id: string): {
    id: string;
    updated: boolean;
  } {
    return { id, updated: true };
  }

  @Delete('user-directors/:id')
  removeCurrentUserDirector(@Param('id', resourceIdPipe) id: string): {
    id: string;
    deleted: boolean;
  } {
    return { id, deleted: true };
  }

  @Get('user/:guid/books')
  @UseGuards(listReadGuard)
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Владелец не найден или скрыт',
  })
  @ApiOperation({ summary: 'Получить книги пользователя по GUID' })
  @ApiParam({ name: 'guid', format: 'uuid' })
  @ApiResponse({ status: 200, type: [UserBookDto] })
  async getUserBooksByGuid(
    @Param('guid', guidPipe) guid: string,
    @Req() { ownerScope }: ListReadRequest,
  ): Promise<ListsByOwner['books']> {
    return this.readResult(
      await this.getUserList.execute('books', {
        userId: guid,
        scope: ownerScope,
      }),
    );
  }

  @Get('user/:guid/movies')
  @UseGuards(listReadGuard)
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Владелец не найден или скрыт',
  })
  @ApiOperation({ summary: 'Получить фильмы пользователя по GUID' })
  @ApiParam({ name: 'guid', format: 'uuid' })
  @ApiResponse({ status: 200, type: [UserMovieDto] })
  async getUserMoviesByGuid(
    @Param('guid', guidPipe) guid: string,
    @Req() { ownerScope }: ListReadRequest,
  ): Promise<ListsByOwner['movies']> {
    return this.readResult(
      await this.getUserList.execute('movies', {
        userId: guid,
        scope: ownerScope,
      }),
    );
  }

  @Get('user/:guid/series')
  @UseGuards(listReadGuard)
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Владелец не найден или скрыт',
  })
  @ApiOperation({ summary: 'Получить сериалы пользователя по GUID' })
  @ApiParam({ name: 'guid', format: 'uuid' })
  @ApiResponse({ status: 200, type: [UserSeriesDto] })
  async getUserSeriesByGuid(
    @Param('guid', guidPipe) guid: string,
    @Req() { ownerScope }: ListReadRequest,
  ): Promise<ListsByOwner['series']> {
    return this.readResult(
      await this.getUserList.execute('series', {
        userId: guid,
        scope: ownerScope,
      }),
    );
  }

  @Get('user/:guid/games')
  @UseGuards(listReadGuard)
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Владелец не найден или скрыт',
  })
  @ApiOperation({ summary: 'Получить игры пользователя по GUID' })
  @ApiParam({ name: 'guid', format: 'uuid' })
  @ApiResponse({ status: 200, type: [UserGameDto] })
  async getUserGamesByGuid(
    @Param('guid', guidPipe) guid: string,
    @Req() { ownerScope }: ListReadRequest,
  ): Promise<ListsByOwner['games']> {
    return this.readResult(
      await this.getUserList.execute('games', {
        userId: guid,
        scope: ownerScope,
      }),
    );
  }

  @Get('user/:guid/authors')
  @UseGuards(listReadGuard)
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Владелец не найден или скрыт',
  })
  @ApiOperation({ summary: 'Получить авторов пользователя по GUID' })
  @ApiParam({ name: 'guid', format: 'uuid' })
  @ApiResponse({
    status: 200,
    schema: { type: 'array', items: { type: 'string' } },
  })
  async getUserAuthorsByGuid(
    @Param('guid', guidPipe) guid: string,
    @Req() { ownerScope }: ListReadRequest,
  ): Promise<ListsByOwner['authors']> {
    return this.readResult(
      await this.getUserList.execute('authors', {
        userId: guid,
        scope: ownerScope,
      }),
    );
  }

  @Get('user/:guid/directors')
  @UseGuards(listReadGuard)
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Владелец не найден или скрыт',
  })
  @ApiOperation({ summary: 'Получить режиссеров пользователя по GUID' })
  @ApiParam({ name: 'guid', format: 'uuid' })
  @ApiResponse({
    status: 200,
    schema: { type: 'array', items: { type: 'string' } },
  })
  async getUserDirectorsByGuid(
    @Param('guid', guidPipe) guid: string,
    @Req() { ownerScope }: ListReadRequest,
  ): Promise<ListsByOwner['directors']> {
    return this.readResult(
      await this.getUserList.execute('directors', {
        userId: guid,
        scope: ownerScope,
      }),
    );
  }

  private movieResult(
    result: CreateUserMovieResult | UpdateUserMovieResult,
  ): UserMovieDto {
    if (result.status === 'success') return result.details;
    switch (result.details.code) {
      case 'not_found':
        throw new NotFoundException(result.message);
      case 'conflict':
        throw new ConflictException(result.message);
      case 'forbidden':
        throw new ForbiddenException(result.message);
      case 'internal_error':
        throw new InternalServerErrorException(result.message);
    }
  }

  private readResult<T>(result: ListReadResult<T>): T {
    if (result.status === 'success') return result.details;
    if (result.details.code === 'not_found') {
      throw new NotFoundException(result.message);
    }
    throw new InternalServerErrorException('Internal server error');
  }
}
