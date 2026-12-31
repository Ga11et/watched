import {
  Body,
  ConflictException,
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
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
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
import { DeleteUserAction } from './actions/delete-user.action';
import { GetUserDeletionSummaryAction } from './actions/get-user-deletion-summary.action';
import { ChangeUserRoleDto } from './dto/body/change-user-role.dto';
import { UpdateUserDto } from './dto/body/update-user.dto';
import { UserIdentifierParamsDto } from './dto/params/user-identifier-params.dto';
import { ListUsersQueryDto } from './dto/query/list-users-query.dto';
import { UserDeletionSummaryDto } from './dto/response/user-deletion-summary.dto';
import { UserDto } from './dto/response/user.dto';
import {
  editUserGuard,
  emptyBodyGuard,
  jsonOnlyGuard,
  manageAccountsGuard,
  usersAccessGuard,
} from './users.guards';
import { UsersService } from './users.service';
import type {
  AccountManagementAccess,
  DeletionError,
  UserEditAccess,
  UsersContext,
} from './users.types';

type UsersRequest = RequestWithUser & UsersContext;
type EditUserRequest = RequestWithUser & UsersContext<UserEditAccess>;
type ManageAccountsRequest = RequestWithUser &
  UsersContext<AccountManagementAccess>;

@ApiTags('users')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  type: ApiErrorDto,
  description: 'Требуется активная сессия',
  headers: {
    'WWW-Authenticate': { schema: { type: 'string', example: 'Bearer' } },
  },
})
@ApiInternalServerErrorResponse({
  type: ApiErrorDto,
  description: 'Ошибка сервера',
})
@UseGuards(usersAccessGuard)
@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly deletionSummary: GetUserDeletionSummaryAction,
    private readonly deleteUser: DeleteUserAction,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Получить список пользователей',
    description:
      'GUEST и USER видят только активные профили. ADMIN видит все профили и может применять фильтры роли и активности. Порядок по дате создания от новых к старым, затем по ID по возрастанию.',
  })
  @ApiOkResponse({ type: [UserDto] })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые параметры запроса',
  })
  findAll(
    @Req() { usersAccess }: UsersRequest,
    @Query() query: ListUsersQueryDto,
  ): Promise<UserDto[]> {
    return this.users.findAll(usersAccess, query);
  }

  @Get(':identifier')
  @ApiOperation({
    summary: 'Получить профиль по UUID или логину',
    description:
      'GUEST и USER видят активные профили, ADMIN также видит неактивные. Только владелец и ADMIN получают email.',
  })
  @ApiOkResponse({ type: UserDto })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Профиль не найден или скрыт',
  })
  findOne(
    @Req() { usersAccess }: UsersRequest,
    @Param() { identifier }: UserIdentifierParamsDto,
  ): Promise<UserDto> {
    return this.users.findOne(usersAccess, identifier);
  }

  @Patch(':identifier')
  @UseGuards(editUserGuard, jsonOnlyGuard)
  @ApiOperation({
    summary: 'Обновить профиль',
    description:
      'USER может изменить свой профиль, ADMIN — любой, кроме общего гостевого. Пробелы по краям строк удаляются. Пропущенные поля сохраняются. Для очистки логина или email передайте null. Пустая строка недопустима. Должен остаться хотя бы один способ входа. Без фактических изменений updatedAt сохраняется.',
  })
  @ApiOkResponse({ type: UserDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректный JSON',
  })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Нет права изменять профиль',
  })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Профиль не найден или скрыт',
  })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'Общий гостевой профиль защищён от изменений',
  })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается application/json',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description:
      'Некорректные поля или итоговый профиль, логин или адрес уже занят',
  })
  update(
    @Req() { usersAccess }: EditUserRequest,
    @Param() { identifier }: UserIdentifierParamsDto,
    @Body() dto: UpdateUserDto,
  ): Promise<UserDto> {
    return this.users.update(usersAccess, identifier, dto);
  }

  @Patch(':identifier/role')
  @UseGuards(manageAccountsGuard, jsonOnlyGuard)
  @ApiOperation({
    summary: 'Изменить роль пользователя',
    description:
      'Только ADMIN. Можно изменить собственную роль. Новые права действуют со следующего запроса, включая ранее выданные токены. Повтор той же роли сохраняет updatedAt.',
  })
  @ApiOkResponse({ type: UserDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректный JSON',
  })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Профиль не найден' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'Нельзя изменить роль общего гостевого аккаунта',
  })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается application/json',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Некорректная роль или итоговый профиль',
  })
  changeRole(
    @Req() { usersAccess }: ManageAccountsRequest,
    @Param() { identifier }: UserIdentifierParamsDto,
    @Body() dto: ChangeUserRoleDto,
  ): Promise<UserDto> {
    return this.users.changeRole(usersAccess, identifier, dto.role);
  }

  @Patch(':identifier/deactivate')
  @UseGuards(manageAccountsGuard, emptyBodyGuard)
  @ApiOperation({
    summary: 'Деактивировать пользователя',
    description:
      'ADMIN может деактивировать другой аккаунт, включая общего гостя. Следующий запрос с прежним токеном отклоняется. Повторная деактивация сохраняет updatedAt. Запрос без тела.',
  })
  @ApiOkResponse({ type: UserDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректный JSON',
  })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Профиль не найден' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'Нельзя деактивировать себя',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Передано тело запроса или профиль некорректен',
  })
  deactivate(
    @Req() { usersAccess }: ManageAccountsRequest,
    @Param() { identifier }: UserIdentifierParamsDto,
  ): Promise<UserDto> {
    return this.users.deactivate(usersAccess, identifier);
  }

  @Get(':identifier/deletion-summary')
  @UseGuards(manageAccountsGuard)
  @ApiOperation({
    summary: 'Получить количество записей перед удалением пользователя',
    description:
      'Только ADMIN. Возвращает число личных записей по каждому из четырёх списков без изменения данных.',
  })
  @ApiOkResponse({ type: UserDeletionSummaryDto })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Профиль не найден' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'Нельзя запросить сводку для себя или общего гостя',
  })
  async getDeletionSummary(
    @Req() { usersAccess }: ManageAccountsRequest,
    @Param() { identifier }: UserIdentifierParamsDto,
  ): Promise<UserDeletionSummaryDto> {
    const result = await this.deletionSummary.execute(usersAccess, identifier);
    if (result.status === 'error') {
      this.throwDeletionError(result.details, result.message);
    }
    return result.details;
  }

  @Delete(':identifier')
  @UseGuards(manageAccountsGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Удалить пользователя и его личные записи',
    description:
      'Только ADMIN. Удаление выполняется в одной транзакции. Каталоги и списки других владельцев сохраняются.',
  })
  @ApiNoContentResponse({ description: 'Аккаунт удалён' })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Профиль не найден' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'Нельзя удалить себя или общего гостя',
  })
  async remove(
    @Req() { usersAccess }: ManageAccountsRequest,
    @Param() { identifier }: UserIdentifierParamsDto,
  ): Promise<void> {
    const result = await this.deleteUser.execute(usersAccess, identifier);
    if (result.status === 'error') {
      this.throwDeletionError(result.details, result.message);
    }
  }

  private throwDeletionError({ code }: DeletionError, message: string): never {
    switch (code) {
      case 'forbidden':
        throw new ForbiddenException(message);
      case 'user_not_found':
        throw new NotFoundException(message);
      case 'self':
      case 'shared_guest':
        throw new ConflictException(message);
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }
}
