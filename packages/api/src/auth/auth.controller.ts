import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  InternalServerErrorException,
  Post,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../common/dto/response/api-error.dto';
import { LoginAsGuestAction } from './actions/login-as-guest.action';
import { LoginAction } from './actions/login.action';
import { RegisterUserAction } from './actions/register-user.action';
import { LoginDto } from './dto/body/login.dto';
import { RegisterDto } from './dto/body/register.dto';
import { AuthResponseDto } from './dto/response/auth-response.dto';

@ApiTags('auth')
@ApiBadRequestResponse({ type: ApiErrorDto, description: 'Некорректный JSON' })
@ApiInternalServerErrorResponse({
  type: ApiErrorDto,
  description: 'Ошибка сервера',
})
@Controller('auth')
export class AuthController {
  constructor(
    private readonly registerUser: RegisterUserAction,
    private readonly loginUser: LoginAction,
    private readonly loginGuest: LoginAsGuestAction,
  ) {}

  @Post('register')
  @ApiOperation({
    summary: 'Регистрация нового пользователя',
    description:
      'Нужен хотя бы один способ входа, логин или email. Создаёт аккаунт с ролью USER и выдаёт токен.',
  })
  @ApiCreatedResponse({ type: AuthResponseDto })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые данные, занятый логин или email',
  })
  async register(@Body() dto: RegisterDto): Promise<AuthResponseDto> {
    const { name, username, email, password } = dto;
    const result = await this.registerUser.execute({
      name,
      password,
      ...(username !== undefined && { username }),
      ...(email !== undefined && { email }),
    });
    if (result.status === 'success') return result.details;
    if (result.details.code === 'invalid') {
      throw new UnprocessableEntityException({
        violations: result.details.violations,
      });
    }
    throw new InternalServerErrorException('Internal server error');
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Вход по логину или email и паролю' })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({
    type: ApiErrorDto,
    description: 'Неверные данные для входа или неактивная учётная запись',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Недопустимые поля запроса',
  })
  async login(@Body() dto: LoginDto): Promise<AuthResponseDto> {
    const result = await this.loginUser.execute({
      identifier: dto.identifier,
      password: dto.password,
    });
    if (result.status === 'success') return result.details;
    if (result.details.code === 'internal_error') {
      throw new InternalServerErrorException('Internal server error');
    }
    throw new UnauthorizedException(result.message);
  }

  @Post('guest')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Вход в общий гостевой аккаунт без пароля' })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({
    type: ApiErrorDto,
    description: 'Гостевой аккаунт отсутствует или деактивирован',
  })
  async loginAsGuest(): Promise<AuthResponseDto> {
    const result = await this.loginGuest.execute();
    if (result.status === 'success') return result.details;
    if (result.details.code === 'internal_error') {
      throw new InternalServerErrorException('Internal server error');
    }
    throw new UnauthorizedException(result.message);
  }
}
