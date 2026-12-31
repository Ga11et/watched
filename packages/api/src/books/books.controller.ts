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
import { CreateBookAction } from './actions/create-book.action';
import { DeleteBookAction } from './actions/delete-book.action';
import { UpdateBookAction } from './actions/update-book.action';
import {
  adminOnlyGuard,
  catalogReaderGuard,
  jsonOnlyGuard,
} from './books.guards';
import { BooksService } from './books.service';
import { CreateBookDto } from './dto/body/create-book.dto';
import { UpdateBookDto } from './dto/body/update-book.dto';
import { BookIdParamsDto } from './dto/params/book-id-params.dto';
import { ListBooksQueryDto } from './dto/query/list-books-query.dto';
import { BookDto } from './dto/response/book.dto';
import { BookStatsDto } from './dto/response/book-stats.dto';

@ApiTags('books')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  type: ApiErrorDto,
  description: 'Требуется активная сессия',
})
@ApiForbiddenResponse({
  type: ApiErrorDto,
  description: 'Роль не позволяет выполнить операцию',
})
@ApiInternalServerErrorResponse({
  type: ApiErrorDto,
  description: 'Ошибка сервера',
})
@Controller('books')
export class BooksController {
  constructor(
    private readonly booksService: BooksService,
    private readonly createBook: CreateBookAction,
    private readonly updateBook: UpdateBookAction,
    private readonly deleteBook: DeleteBookAction,
  ) {}

  @Get()
  @UseGuards(catalogReaderGuard)
  @ApiOperation({
    summary: 'Получить список книг или найти по названию',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: [BookDto] })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые параметры запроса',
  })
  findAll(@Query() query: ListBooksQueryDto): Promise<BookDto[]> {
    return this.booksService.findAll(query);
  }

  @Get('stats')
  @UseGuards(catalogReaderGuard)
  @ApiOperation({
    summary: 'Получить статистику книг',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: BookStatsDto })
  getStats(): Promise<BookStatsDto> {
    return this.booksService.getStats();
  }

  @Get(':id')
  @UseGuards(catalogReaderGuard)
  @ApiOperation({
    summary: 'Получить книгу по ID',
    description: 'Доступно GUEST, USER и ADMIN.',
  })
  @ApiOkResponse({ type: BookDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Книга не найдена' })
  findOne(@Param() { id }: BookIdParamsDto): Promise<BookDto> {
    return this.booksService.findOne(id);
  }

  @Post()
  @UseGuards(adminOnlyGuard, jsonOnlyGuard)
  @ApiOperation({
    summary: 'Создать книгу',
    description:
      'Только ADMIN. Для обложки передайте одноразовый ID собственной загрузки из POST /files. Все авторы должны существовать.',
  })
  @ApiCreatedResponse({ type: BookDto })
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
    description: 'Недопустимые поля книги, включая authorIds и coverId',
  })
  async create(
    @Req() request: RequestWithUser,
    @Body() dto: CreateBookDto,
  ): Promise<BookDto> {
    const result = await this.createBook.execute(request.user.id, dto);
    if (result.status === 'success') return result.details;

    switch (result.details.code) {
      case 'authors_not_found':
        throw new UnprocessableEntityException({
          message: 'Произошла ошибка при сохранении книги',
          violations: { authorIds: result.message },
        });
      case 'cover_unavailable':
        throw new UnprocessableEntityException({
          violations: { coverId: result.message },
        });
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }

  @Patch(':id')
  @UseGuards(adminOnlyGuard, jsonOnlyGuard)
  @ApiOperation({
    summary: 'Обновить книгу',
    description:
      'Только ADMIN. Пропущенные поля сохраняются. Значение null очищает genre, pageCount, publishYear или coverId. Для замены обложки передайте одноразовый ID собственной загрузки из POST /files. authorIds заменяет всех авторов, [] снимает все связи. Каждый успешный PATCH обновляет updatedAt, включая {}.',
  })
  @ApiOkResponse({ type: BookDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректное тело запроса',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Книга не найдена' })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается application/json',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые поля книги, включая authorIds и coverId',
  })
  async update(
    @Req() request: RequestWithUser,
    @Param() { id }: BookIdParamsDto,
    @Body() dto: UpdateBookDto,
  ): Promise<BookDto> {
    const result = await this.updateBook.execute(
      { ownerId: request.user.id, bookId: id },
      dto,
    );
    if (result.status === 'success') return result.details;

    switch (result.details.code) {
      case 'book_not_found':
        throw new NotFoundException(result.message);
      case 'authors_not_found':
        throw new UnprocessableEntityException({
          message: 'Произошла ошибка при сохранении книги',
          violations: { authorIds: result.message },
        });
      case 'cover_unavailable':
        throw new UnprocessableEntityException({
          violations: { coverId: result.message },
        });
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }

  @Delete(':id')
  @UseGuards(adminOnlyGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Удалить книгу',
    description:
      'Только ADMIN. Авторы сохраняются. Любая запись в личном списке, включая список неактивного владельца, блокирует удаление книги и обложки.',
  })
  @ApiNoContentResponse({ description: 'Книга удалена' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'Книга используется в пользовательских списках',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Книга не найдена' })
  async remove(@Param() { id }: BookIdParamsDto): Promise<void> {
    const result = await this.deleteBook.execute(id);
    if (result.status === 'error') {
      if (result.details.code === 'book_not_found') {
        throw new NotFoundException(result.message);
      }
      if (result.details.code === 'book_in_use') {
        throw new ConflictException(result.message);
      }
      throw new InternalServerErrorException('Internal server error');
    }
  }
}
