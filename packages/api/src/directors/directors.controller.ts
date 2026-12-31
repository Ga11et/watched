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
import { CreateDirectorAction } from './actions/create-director.action';
import { DeleteDirectorAction } from './actions/delete-director.action';
import { UpdateDirectorAction } from './actions/update-director.action';
import {
  adminOnlyGuard,
  catalogReaderGuard,
  jsonOnlyGuard,
} from './directors.guards';
import { DirectorsService } from './directors.service';
import { CreateDirectorDto } from './dto/body/create-director.dto';
import { UpdateDirectorDto } from './dto/body/update-director.dto';
import { DirectorIdParamsDto } from './dto/params/director-id-params.dto';
import { ListDirectorsQueryDto } from './dto/query/list-directors-query.dto';
import { DirectorDto } from './dto/response/director.dto';
import { DirectorStatsDto } from './dto/response/director-stats.dto';

@ApiTags('directors')
@ApiBearerSession()
@ApiForbiddenResponse({
  type: ApiErrorDto,
  description: 'Роль не позволяет выполнить операцию',
})
@ApiInternalServerErrorResponse({
  type: ApiErrorDto,
  description: 'Ошибка сервера',
})
@Controller('directors')
export class DirectorsController {
  constructor(
    private readonly directorsService: DirectorsService,
    private readonly createDirector: CreateDirectorAction,
    private readonly updateDirector: UpdateDirectorAction,
    private readonly deleteDirector: DeleteDirectorAction,
  ) {}

  @Get()
  @UseGuards(catalogReaderGuard)
  @ApiOperation({
    summary: 'Получить список режиссёров или найти по имени',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: [DirectorDto] })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые параметры запроса',
  })
  findAll(@Query() query: ListDirectorsQueryDto): Promise<DirectorDto[]> {
    return this.directorsService.findAll(query);
  }

  @Get('stats')
  @UseGuards(catalogReaderGuard)
  @ApiOperation({
    summary: 'Получить статистику режиссёров',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: DirectorStatsDto })
  getStats(): Promise<DirectorStatsDto> {
    return this.directorsService.getStats();
  }

  @Get(':id')
  @UseGuards(catalogReaderGuard)
  @ApiOperation({
    summary: 'Получить режиссёра по ID',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: DirectorDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Режиссёр не найден' })
  findOne(@Param() { id }: DirectorIdParamsDto): Promise<DirectorDto> {
    return this.directorsService.findOne(id);
  }

  @Post()
  @UseGuards(adminOnlyGuard, jsonOnlyGuard)
  @ApiOperation({
    summary: 'Создать режиссёра',
    description: 'ADMIN может указать ID собственной загрузки из POST /files.',
  })
  @ApiCreatedResponse({ type: DirectorDto })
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
    description: 'Недопустимые поля режиссёра, включая photoId',
  })
  async create(
    @Req() request: RequestWithUser,
    @Body() dto: CreateDirectorDto,
  ): Promise<DirectorDto> {
    const result = await this.createDirector.execute({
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
    summary: 'Обновить режиссёра',
    description:
      'ADMIN может обновить отдельные поля. Пропущенные поля сохраняются. Значение null очищает comment или снимает фотографию по photoId. Для замены фото передайте ID собственной загрузки из POST /files. Каждый успешный PATCH обновляет updatedAt, в том числе при передаче прежних значений или пустого объекта {}.',
  })
  @ApiOkResponse({ type: DirectorDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректное тело запроса',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Режиссёр не найден' })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается application/json',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые поля режиссёра, включая photoId',
  })
  async update(
    @Req() request: RequestWithUser,
    @Param() { id }: DirectorIdParamsDto,
    @Body() dto: UpdateDirectorDto,
  ): Promise<DirectorDto> {
    const result = await this.updateDirector.execute({
      ...dto,
      ownerId: request.user.id,
      directorId: id,
    });
    if (result.status === 'success') return result.details;

    switch (result.details.code) {
      case 'director_not_found':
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
    summary: 'Удалить режиссёра',
    description: 'Только ADMIN. Связанные фильмы сохраняются.',
  })
  @ApiNoContentResponse({ description: 'Режиссёр удалён' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Режиссёр не найден' })
  async remove(@Param() { id }: DirectorIdParamsDto): Promise<void> {
    const result = await this.deleteDirector.execute({ directorId: id });
    if (result.status === 'success') return;

    switch (result.details.code) {
      case 'director_not_found':
        throw new NotFoundException(result.message);
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }
}
