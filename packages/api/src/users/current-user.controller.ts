import {
  Controller,
  Get,
  InternalServerErrorException,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { RequestWithUser } from '../auth/auth.types';
import { ApiErrorDto } from '../common/dto/response/api-error.dto';
import { AuthUserDto } from './dto/response/auth-user.dto';
import { UsersForAuthService } from './users-for-auth.service';
import { toAuthUserDto } from './users.mapper';

@ApiTags('auth')
@Controller('auth')
export class CurrentUserController {
  constructor(private readonly users: UsersForAuthService) {}

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'AuthController_getMe',
    summary: 'Получить собственный профиль активного пользователя',
    description:
      'Доступно GUEST, USER и ADMIN. Возвращает текущую роль и email владельца.',
  })
  @ApiOkResponse({ type: AuthUserDto })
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
  async getMe(
    @Req() request: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthUserDto> {
    const result = await this.users.getCurrentProfile(request.user.id);
    switch (result.kind) {
      case 'success':
        return toAuthUserDto(result.user);
      case 'unavailable':
        response.setHeader('WWW-Authenticate', 'Bearer');
        throw new UnauthorizedException('User not found');
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }
}
