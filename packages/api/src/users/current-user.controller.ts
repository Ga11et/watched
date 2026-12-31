import {
  Controller,
  Get,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiBearerSession } from '../auth/auth.decorators';
import type { RequestWithUser } from '../auth/auth.types';
import { ApiErrorDto } from '../common/dto/response/api-error.dto';
import { AuthUserDto } from './dto/response/auth-user.dto';
import { UsersService } from './users.service';

@ApiTags('auth')
@Controller('auth')
export class CurrentUserController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @ApiBearerSession()
  @ApiOperation({
    operationId: 'AuthController_getMe',
    summary: 'Получить собственный профиль активного пользователя',
    description:
      'Доступно GUEST, USER и ADMIN. Возвращает текущую роль и email владельца.',
  })
  @ApiOkResponse({ type: AuthUserDto })
  @ApiInternalServerErrorResponse({
    type: ApiErrorDto,
    description: 'Ошибка сервера',
  })
  async getMe(
    @Req() request: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthUserDto> {
    const profile = await this.users.getCurrentProfile(request.user.id);
    if (!profile) {
      response.setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthorizedException('User not found');
    }
    return profile;
  }
}
