import {
  Body,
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
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiInternalServerErrorResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import { ApiBearerSession } from '../auth/auth.decorators';
import type { RequestWithUser } from '../auth/auth.types';
import { ApiErrorDto } from '../common/dto/response/api-error.dto';
import { CreateAuthorAction } from './actions/create-author.action';
import { DeleteAuthorAction } from './actions/delete-author.action';
import { UpdateAuthorAction } from './actions/update-author.action';
import {
  adminOnlyGuard,
  catalogReaderGuard,
  jsonOnlyGuard,
} from './authors.guards';
import { AuthorsService } from './authors.service';
import { CreateAuthorDto } from './dto/body/create-author.dto';
import { UpdateAuthorDto } from './dto/body/update-author.dto';
import { AuthorIdParamsDto } from './dto/params/author-id-params.dto';
import { ListAuthorsQueryDto } from './dto/query/list-authors-query.dto';
import { AuthorDto } from './dto/response/author.dto';
import { AuthorStatsDto } from './dto/response/author-stats.dto';

@ApiTags('authors')
@ApiBearerSession()
@ApiForbiddenResponse({
  type: ApiErrorDto,
  description: 'Роль не позволяет выполнить операцию',
})
@ApiInternalServerErrorResponse({
  type: ApiErrorDto,
  description: 'Ошибка сервера',
})
@Controller('authors')
export class AuthorsController {
  constructor(
    private readonly authorsService: AuthorsService,
    private readonly createAuthor: CreateAuthorAction,
    private readonly updateAuthor: UpdateAuthorAction,
    private readonly deleteAuthor: DeleteAuthorAction,
  ) {}

  @Get()
  @UseGuards(catalogReaderGuard)
  @ApiOperation({
    summary: 'Получить список авторов или найти по имени',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: [AuthorDto] })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые параметры запроса',
  })
  findAll(@Query() query: ListAuthorsQueryDto): Promise<AuthorDto[]> {
    return this.authorsService.findAll(query);
  }

  @Get('stats')
  @UseGuards(catalogReaderGuard)
  @ApiOperation({
    summary: 'Получить статистику авторов',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: AuthorStatsDto })
  getStats(): Promise<AuthorStatsDto> {
    return this.authorsService.getStats();
  }

  @Get(':id')
  @UseGuards(catalogReaderGuard)
  @ApiOperation({
    summary: 'Получить автора по ID',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: AuthorDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Автор не найден' })
  findOne(@Param() { id }: AuthorIdParamsDto): Promise<AuthorDto> {
    return this.authorsService.findOne(id);
  }

  @Post()
  @UseGuards(adminOnlyGuard, jsonOnlyGuard)
  @ApiOperation({
    summary: 'Создать автора',
    description: 'ADMIN может указать ID собственной загрузки из POST /files.',
  })
  @ApiCreatedResponse({ type: AuthorDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректное тело запроса',
  })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается application/json',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые поля автора, включая photoId',
  })
  async create(
    @Req() request: RequestWithUser,
    @Body() dto: CreateAuthorDto,
  ): Promise<AuthorDto> {
    const result = await this.createAuthor.execute({
      ...dto,
      ownerId: request.user.id,
    });
    if (result.status === 'success') return result.details;

    switch (result.details.code) {
      case 'photo_unavailable':
        throw new UnprocessableEntityException({
          violations: { photoId: result.message },
        });
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }

  @Patch(':id')
  @UseGuards(adminOnlyGuard, jsonOnlyGuard)
  @ApiOperation({
    summary: 'Обновить автора',
    description:
      'ADMIN может обновить отдельные поля. Пропущенные поля сохраняются. Значение null очищает comment или снимает фотографию по photoId. Для замены фото передайте ID собственной загрузки из POST /files. Каждый успешный PATCH обновляет updatedAt, в том числе при передаче прежних значений или пустого объекта {}.',
  })
  @ApiOkResponse({ type: AuthorDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректное тело запроса',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Автор не найден' })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается application/json',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые поля автора, включая photoId',
  })
  async update(
    @Req() request: RequestWithUser,
    @Param() { id }: AuthorIdParamsDto,
    @Body() dto: UpdateAuthorDto,
  ): Promise<AuthorDto> {
    const result = await this.updateAuthor.execute({
      ...dto,
      ownerId: request.user.id,
      authorId: id,
    });
    if (result.status === 'success') return result.details;

    switch (result.details.code) {
      case 'author_not_found':
        throw new NotFoundException(result.message);
      case 'photo_unavailable':
        throw new UnprocessableEntityException({
          violations: { photoId: result.message },
        });
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }

  @Delete(':id')
  @UseGuards(adminOnlyGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Удалить автора',
    description: 'Только ADMIN. Связанные книги сохраняются.',
  })
  @ApiNoContentResponse({ description: 'Автор удалён' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Автор не найден' })
  async remove(@Param() { id }: AuthorIdParamsDto): Promise<void> {
    const result = await this.deleteAuthor.execute({ authorId: id });
    if (result.status === 'success') return;

    switch (result.details.code) {
      case 'author_not_found':
        throw new NotFoundException(result.message);
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }
}
