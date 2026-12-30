import {
  Body,
  type CanActivate,
  Controller,
  Delete,
  ForbiddenException,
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
  UnsupportedMediaTypeException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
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
import type { Request } from 'express';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrorDto } from '../common/dto/response/api-error.dto';
import { CreateAuthorAction } from './actions/create-author.action';
import { DeleteAuthorAction } from './actions/delete-author.action';
import { UpdateAuthorAction } from './actions/update-author.action';
import { canManageAuthors } from './authors.policy';
import { AuthorsService } from './authors.service';
import { CreateAuthorDto } from './dto/body/create-author.dto';
import { UpdateAuthorDto } from './dto/body/update-author.dto';
import { AuthorIdParamsDto } from './dto/params/author-id-params.dto';
import { ListAuthorsQueryDto } from './dto/query/list-authors-query.dto';
import { AuthorDto } from './dto/response/author.dto';
import { AuthorStatsDto } from './dto/response/author-stats.dto';

type AuthorRequest = Request & { user: AuthUser };

const requireWriteAccess: CanActivate = {
  canActivate(context) {
    const { user } = context.switchToHttp().getRequest<AuthorRequest>();
    if (!canManageAuthors(user)) {
      throw new ForbiddenException('Admin access required');
    }
    return true;
  },
};

const requireJson: CanActivate = {
  canActivate(context) {
    if (!context.switchToHttp().getRequest<Request>().is('application/json')) {
      throw new UnsupportedMediaTypeException('Ожидается application/json');
    }
    return true;
  },
};

@ApiTags('authors')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  type: ApiErrorDto,
  description: 'Требуется активная сессия',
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
  @ApiOperation({
    summary: 'Получить статистику авторов',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: AuthorStatsDto })
  getStats(): Promise<AuthorStatsDto> {
    return this.authorsService.getStats();
  }

  @Get(':id')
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
  @UseGuards(requireWriteAccess, requireJson)
  @ApiOperation({
    summary: 'Создать автора',
    description: 'ADMIN может указать ID собственной загрузки из POST /files.',
  })
  @ApiCreatedResponse({ type: AuthorDto })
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
    description: 'Недопустимые поля автора или недоступная загрузка',
  })
  async create(
    @Req() request: AuthorRequest,
    @Body() dto: CreateAuthorDto,
  ): Promise<AuthorDto> {
    const result = await this.createAuthor.execute(request.user.id, dto);
    if (result.status !== 'error') return result.details;

    if (result.details.code === 'photo_unavailable') {
      throw new UnprocessableEntityException({
        violations: { photoId: result.message },
      });
    }
    throw new InternalServerErrorException('Internal server error');
  }

  @Patch(':id')
  @UseGuards(requireWriteAccess, requireJson)
  @ApiOperation({
    summary: 'Обновить автора',
    description:
      'ADMIN может обновить отдельные поля. Пропущенные поля сохраняются. Значение null очищает comment или снимает фотографию по photoId. Для замены фото передайте ID собственной загрузки из POST /files. Если данные не изменились, updatedAt остаётся прежним.',
  })
  @ApiOkResponse({ type: AuthorDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректное тело запроса',
  })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Автор не найден' })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается application/json',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые поля автора или недоступная загрузка',
  })
  async update(
    @Req() request: AuthorRequest,
    @Param() { id }: AuthorIdParamsDto,
    @Body() dto: UpdateAuthorDto,
  ): Promise<AuthorDto> {
    const result = await this.updateAuthor.execute(
      { ownerId: request.user.id, authorId: id },
      dto,
    );
    if (result.status !== 'error') return result.details;

    if (result.details.code === 'author_not_found') {
      throw new NotFoundException(result.message);
    }
    if (result.details.code === 'photo_unavailable') {
      throw new UnprocessableEntityException({
        violations: { photoId: result.message },
      });
    }
    throw new InternalServerErrorException('Internal server error');
  }

  @Delete(':id')
  @UseGuards(requireWriteAccess)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Удалить автора',
    description: 'Только ADMIN. Связанные книги сохраняются.',
  })
  @ApiNoContentResponse({ description: 'Автор удалён' })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Автор не найден' })
  async remove(@Param() { id }: AuthorIdParamsDto): Promise<void> {
    const result = await this.deleteAuthor.execute(id);
    if (result.status !== 'error') return;

    if (result.details.code === 'author_not_found') {
      throw new NotFoundException(result.message);
    }
    throw new InternalServerErrorException('Internal server error');
  }
}
