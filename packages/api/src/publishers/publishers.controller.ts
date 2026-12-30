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
import type { RequestWithUser } from '../auth/auth.types';
import { ApiErrorDto } from '../common/dto/response/api-error.dto';
import { CreatePublisherAction } from './actions/create-publisher.action';
import { DeletePublisherAction } from './actions/delete-publisher.action';
import { UpdatePublisherAction } from './actions/update-publisher.action';
import { adminOnlyGuard, jsonOnlyGuard } from './publishers.guards';
import { PublishersService } from './publishers.service';
import { CreatePublisherDto } from './dto/body/create-publisher.dto';
import { UpdatePublisherDto } from './dto/body/update-publisher.dto';
import { PublisherIdParamsDto } from './dto/params/publisher-id-params.dto';
import { ListPublishersQueryDto } from './dto/query/list-publishers-query.dto';
import { PublisherDetailsDto } from './dto/response/publisher-details.dto';
import { PublisherDto } from './dto/response/publisher.dto';
import { PublisherStatsDto } from './dto/response/publisher-stats.dto';

@ApiTags('publishers')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  type: ApiErrorDto,
  description: 'Требуется активная сессия',
})
@ApiInternalServerErrorResponse({
  type: ApiErrorDto,
  description: 'Ошибка сервера',
})
@Controller('publishers')
export class PublishersController {
  constructor(
    private readonly publishersService: PublishersService,
    private readonly createPublisher: CreatePublisherAction,
    private readonly updatePublisher: UpdatePublisherAction,
    private readonly deletePublisher: DeletePublisherAction,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Получить список издателей или найти по названию',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: [PublisherDto] })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые параметры запроса',
  })
  findAll(@Query() query: ListPublishersQueryDto): Promise<PublisherDto[]> {
    return this.publishersService.findAll(query);
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Получить статистику издателей',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: PublisherStatsDto })
  getStats(): Promise<PublisherStatsDto> {
    return this.publishersService.getStats();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Получить издателя с играми по ID',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: PublisherDetailsDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Издатель не найден' })
  findOne(@Param() { id }: PublisherIdParamsDto): Promise<PublisherDetailsDto> {
    return this.publishersService.findOne(id);
  }

  @Post()
  @UseGuards(adminOnlyGuard, jsonOnlyGuard)
  @ApiOperation({
    summary: 'Создать издателя',
    description: 'ADMIN может указать ID собственной загрузки из POST /files.',
  })
  @ApiCreatedResponse({ type: PublisherDetailsDto })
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
    description: 'Недопустимые поля издателя, включая photoId',
  })
  async create(
    @Req() request: RequestWithUser,
    @Body() dto: CreatePublisherDto,
  ): Promise<PublisherDetailsDto> {
    const result = await this.createPublisher.execute(request.user.id, dto);
    if (result.status !== 'error') return result.details;

    if (result.details.code === 'photo_unavailable') {
      throw new UnprocessableEntityException({
        violations: { photoId: result.message },
      });
    }
    throw new InternalServerErrorException('Internal server error');
  }

  @Patch(':id')
  @UseGuards(adminOnlyGuard, jsonOnlyGuard)
  @ApiOperation({
    summary: 'Обновить издателя',
    description:
      'ADMIN может обновить отдельные поля. Пропущенные поля сохраняются. Значение null очищает comment или снимает логотип по photoId. Для замены логотипа передайте ID собственной загрузки из POST /files. Каждый успешный PATCH обновляет updatedAt, в том числе при передаче прежних значений или пустого объекта {}.',
  })
  @ApiOkResponse({ type: PublisherDetailsDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректное тело запроса',
  })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Издатель не найден' })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается application/json',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые поля издателя, включая photoId',
  })
  async update(
    @Req() request: RequestWithUser,
    @Param() { id }: PublisherIdParamsDto,
    @Body() dto: UpdatePublisherDto,
  ): Promise<PublisherDetailsDto> {
    const result = await this.updatePublisher.execute(
      { ownerId: request.user.id, publisherId: id },
      dto,
    );
    if (result.status !== 'error') return result.details;

    if (result.details.code === 'publisher_not_found') {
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
  @UseGuards(adminOnlyGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Удалить издателя',
    description: 'Только ADMIN. Связанные игры сохраняются.',
  })
  @ApiNoContentResponse({ description: 'Издатель удалён' })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Издатель не найден' })
  async remove(@Param() { id }: PublisherIdParamsDto): Promise<void> {
    const result = await this.deletePublisher.execute(id);
    if (result.status === 'error') {
      if (result.details.code === 'publisher_not_found') {
        throw new NotFoundException(result.message);
      }
      throw new InternalServerErrorException('Internal server error');
    }
  }
}
