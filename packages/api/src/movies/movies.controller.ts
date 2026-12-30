import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  InternalServerErrorException,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiInternalServerErrorResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import type { RequestWithUser } from '../auth/auth.types';
import { ApiErrorDto } from '../common/dto/response/api-error.dto';
import { CreateMovieAction } from './actions/create-movie.action';
import { DeleteMovieAction } from './actions/delete-movie.action';
import { UpdateMovieAction } from './actions/update-movie.action';
import {
  adminOnlyGuard,
  catalogReaderGuard,
  jsonOnlyGuard,
} from './movies.guards';
import { MoviesService } from './movies.service';
import { CreateMovieDto } from './dto/body/create-movie.dto';
import { UpdateMovieDto } from './dto/body/update-movie.dto';
import { MovieIdParamsDto } from './dto/params/movie-id-params.dto';
import { ListMoviesQueryDto } from './dto/query/list-movies-query.dto';
import { MovieDto } from './dto/response/movie.dto';
import { MovieStatsDto } from './dto/response/movie-stats.dto';

@ApiTags('movies')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  type: ApiErrorDto,
  description: 'Требуется активная сессия',
})
@ApiInternalServerErrorResponse({
  type: ApiErrorDto,
  description: 'Ошибка сервера',
})
@Controller('movies')
export class MoviesController {
  constructor(
    private readonly moviesService: MoviesService,
    private readonly createMovie: CreateMovieAction,
    private readonly updateMovie: UpdateMovieAction,
    private readonly deleteMovie: DeleteMovieAction,
  ) {}

  @Get()
  @UseGuards(catalogReaderGuard)
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Доступ к каталогу запрещён',
  })
  @ApiOperation({
    summary: 'Получить фильмы с поиском по названию и фильтром по режиссёру',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: [MovieDto] })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые параметры запроса',
  })
  findAll(@Query() query: ListMoviesQueryDto): Promise<MovieDto[]> {
    return this.moviesService.findAll(query);
  }

  @Get('stats')
  @UseGuards(catalogReaderGuard)
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Доступ к каталогу запрещён',
  })
  @ApiOperation({
    summary: 'Получить статистику фильмов',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: MovieStatsDto })
  getStats(): Promise<MovieStatsDto> {
    return this.moviesService.getStats();
  }

  @Get(':id')
  @UseGuards(catalogReaderGuard)
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Доступ к каталогу запрещён',
  })
  @ApiOperation({
    summary: 'Получить фильм по ID',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: MovieDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Фильм не найден' })
  findOne(@Param() { id }: MovieIdParamsDto): Promise<MovieDto> {
    return this.moviesService.findOne(id);
  }

  @Post()
  @UseGuards(adminOnlyGuard, jsonOnlyGuard)
  @ApiOperation({
    summary: 'Создать фильм',
    description:
      'Только ADMIN. Для постера передайте одноразовый ID собственной загрузки из POST /files. Все режиссёры должны существовать.',
  })
  @ApiCreatedResponse({ type: MovieDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректное тело запроса',
  })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается application/json',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые поля фильма, включая posterId и directorIds',
  })
  async create(
    @Req() request: RequestWithUser,
    @Body() dto: CreateMovieDto,
  ): Promise<MovieDto> {
    const result = await this.createMovie.execute(request.user.id, dto);
    if (result.status !== 'error') return result.details;

    if (result.details.code === 'directors_not_found') {
      throw new UnprocessableEntityException({
        message: 'Произошла ошибка при обработке режиссёров фильма',
        violations: { directorIds: result.message },
      });
    }
    if (result.details.code === 'poster_unavailable') {
      throw new UnprocessableEntityException({
        violations: { posterId: result.message },
      });
    }
    throw new InternalServerErrorException('Internal server error');
  }

  @Patch(':id')
  @UseGuards(adminOnlyGuard, jsonOnlyGuard)
  @ApiOperation({
    summary: 'Обновить фильм',
    description:
      'ADMIN может обновить отдельные поля. Пропущенные поля сохраняются. Значение null очищает genre, releaseYear или снимает постер по posterId. Для замены постера передайте ID собственной загрузки из POST /files. Массив directorIds заменяет все связи, [] снимает их. Каждый успешный PATCH обновляет updatedAt, в том числе при передаче прежних значений или пустого объекта {}.',
  })
  @ApiOkResponse({ type: MovieDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректное тело запроса',
  })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Фильм не найден' })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается application/json',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые поля фильма, включая posterId и directorIds',
  })
  async update(
    @Req() request: RequestWithUser,
    @Param() { id }: MovieIdParamsDto,
    @Body() dto: UpdateMovieDto,
  ): Promise<MovieDto> {
    const result = await this.updateMovie.execute(
      { ownerId: request.user.id, movieId: id },
      dto,
    );
    if (result.status !== 'error') return result.details;

    if (result.details.code === 'movie_not_found') {
      throw new NotFoundException(result.message);
    }
    if (result.details.code === 'directors_not_found') {
      throw new UnprocessableEntityException({
        message: 'Произошла ошибка при обработке режиссёров фильма',
        violations: { directorIds: result.message },
      });
    }
    if (result.details.code === 'poster_unavailable') {
      throw new UnprocessableEntityException({
        violations: { posterId: result.message },
      });
    }
    throw new InternalServerErrorException('Internal server error');
  }

  @Delete(':id')
  @UseGuards(adminOnlyGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Удалить фильм',
    description:
      'Только ADMIN. Режиссёры сохраняются. Любая запись в личном списке, включая список неактивного владельца, блокирует удаление.',
  })
  @ApiNoContentResponse({ description: 'Фильм удалён' })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Фильм не найден' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'Фильм используется в пользовательских списках',
  })
  async remove(@Param() { id }: MovieIdParamsDto): Promise<void> {
    const result = await this.deleteMovie.execute(id);
    if (result.status === 'error') {
      if (result.details.code === 'movie_not_found') {
        throw new NotFoundException(result.message);
      }
      if (result.details.code === 'movie_in_use') {
        throw new ConflictException(result.message);
      }
      throw new InternalServerErrorException('Internal server error');
    }
  }
}
