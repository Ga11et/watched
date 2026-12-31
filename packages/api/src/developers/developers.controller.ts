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
import { CreateDeveloperAction } from './actions/create-developer.action';
import { DeleteDeveloperAction } from './actions/delete-developer.action';
import { UpdateDeveloperAction } from './actions/update-developer.action';
import {
  adminOnlyGuard,
  catalogReaderGuard,
  jsonOnlyGuard,
} from './developers.guards';
import { DevelopersService } from './developers.service';
import { CreateDeveloperDto } from './dto/body/create-developer.dto';
import { UpdateDeveloperDto } from './dto/body/update-developer.dto';
import { DeveloperIdParamsDto } from './dto/params/developer-id-params.dto';
import { ListDevelopersQueryDto } from './dto/query/list-developers-query.dto';
import { DeveloperDetailsDto } from './dto/response/developer-details.dto';
import { DeveloperDto } from './dto/response/developer.dto';
import { DeveloperStatsDto } from './dto/response/developer-stats.dto';

@ApiTags('developers')
@ApiBearerSession()
@ApiForbiddenResponse({
  type: ApiErrorDto,
  description: 'Роль не позволяет выполнить операцию',
})
@ApiInternalServerErrorResponse({
  type: ApiErrorDto,
  description: 'Ошибка сервера',
})
@Controller('developers')
export class DevelopersController {
  constructor(
    private readonly developersService: DevelopersService,
    private readonly createDeveloper: CreateDeveloperAction,
    private readonly updateDeveloper: UpdateDeveloperAction,
    private readonly deleteDeveloper: DeleteDeveloperAction,
  ) {}

  @Get()
  @UseGuards(catalogReaderGuard)
  @ApiOperation({
    summary: 'Получить список разработчиков или найти по названию',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: [DeveloperDto] })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые параметры запроса',
  })
  findAll(@Query() query: ListDevelopersQueryDto): Promise<DeveloperDto[]> {
    return this.developersService.findAll(query);
  }

  @Get('stats')
  @UseGuards(catalogReaderGuard)
  @ApiOperation({
    summary: 'Получить статистику разработчиков',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: DeveloperStatsDto })
  getStats(): Promise<DeveloperStatsDto> {
    return this.developersService.getStats();
  }

  @Get(':id')
  @UseGuards(catalogReaderGuard)
  @ApiOperation({
    summary: 'Получить разработчика и его игры по ID',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: DeveloperDetailsDto })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Разработчик не найден',
  })
  findOne(@Param() { id }: DeveloperIdParamsDto): Promise<DeveloperDetailsDto> {
    return this.developersService.findOne(id);
  }

  @Post()
  @UseGuards(adminOnlyGuard, jsonOnlyGuard)
  @ApiOperation({
    summary: 'Создать разработчика',
    description: 'ADMIN может указать ID собственной загрузки из POST /files.',
  })
  @ApiCreatedResponse({ type: DeveloperDetailsDto })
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
    description: 'Недопустимые поля разработчика, включая photoId',
  })
  async create(
    @Req() request: RequestWithUser,
    @Body() dto: CreateDeveloperDto,
  ): Promise<DeveloperDetailsDto> {
    const result = await this.createDeveloper.execute({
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
    summary: 'Обновить разработчика',
    description:
      'ADMIN может обновить отдельные поля. Пропущенные поля сохраняются. Значение null очищает comment или снимает логотип по photoId. Для замены логотипа передайте ID собственной загрузки из POST /files. Каждый успешный PATCH обновляет updatedAt, в том числе при передаче прежних значений или пустого объекта {}.',
  })
  @ApiOkResponse({ type: DeveloperDetailsDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректное тело запроса',
  })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Разработчик не найден',
  })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается application/json',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые поля разработчика, включая photoId',
  })
  async update(
    @Req() request: RequestWithUser,
    @Param() { id }: DeveloperIdParamsDto,
    @Body() dto: UpdateDeveloperDto,
  ): Promise<DeveloperDetailsDto> {
    const result = await this.updateDeveloper.execute({
      ...dto,
      ownerId: request.user.id,
      developerId: id,
    });
    if (result.status === 'success') return result.details;

    switch (result.details.code) {
      case 'developer_not_found':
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
    summary: 'Удалить разработчика',
    description: 'Только ADMIN. Связанные игры сохраняются.',
  })
  @ApiNoContentResponse({ description: 'Разработчик удалён' })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Разработчик не найден',
  })
  async remove(@Param() { id }: DeveloperIdParamsDto): Promise<void> {
    const result = await this.deleteDeveloper.execute({ developerId: id });
    if (result.status === 'success') return;

    switch (result.details.code) {
      case 'developer_not_found':
        throw new NotFoundException(result.message);
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }
}
