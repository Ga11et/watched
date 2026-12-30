import {
  Controller,
  Get,
  Post,
  Body,
  HttpCode,
  Req,
  InternalServerErrorException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { UsersAuthService } from '../users/users-auth.service';
import { JwtService } from './jwt.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { AuthResponseDto } from './dto/auth-response.dto';
import { AuthUserDto } from './dto/auth-user.dto';
import type { UserForAuth } from '../users/users.types';
import type { RequestWithUser } from './auth.types';

@ApiTags('auth')
@Controller()
export class AuthController {
  constructor(
    private readonly users: UsersAuthService,
    private readonly jwtService: JwtService,
  ) {}

  @Post('auth/register')
  @ApiOperation({ summary: 'Регистрация нового пользователя' })
  @ApiBody({ type: RegisterDto })
  @ApiResponse({ status: 201, type: AuthResponseDto })
  async register(@Body() dto: RegisterDto): Promise<AuthResponseDto> {
    const { name, username, email, password } = dto;
    const result = await this.users.register({
      name,
      password,
      ...(username !== undefined && { username }),
      ...(email !== undefined && { email }),
    });
    switch (result.kind) {
      case 'success':
        return this.session(result.user);
      case 'invalid':
        throw new UnprocessableEntityException({
          violations: result.violations,
        });
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }

  @Post('auth/login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Вход пользователя по username или email' })
  @ApiBody({ type: LoginDto })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  async login(@Body() dto: LoginDto): Promise<AuthResponseDto> {
    const result = await this.users.login({
      identifier: dto.identifier,
      password: dto.password,
    });
    switch (result.kind) {
      case 'success':
        return this.session(result.user);
      case 'invalid_credentials':
        throw new UnauthorizedException('Invalid credentials');
      case 'inactive':
        throw new UnauthorizedException('User is inactive');
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }

  @Post('auth/guest')
  @HttpCode(200)
  @ApiOperation({ summary: 'Вход в общий гостевой аккаунт' })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({
    status: 401,
    description: 'Гостевой аккаунт отсутствует или деактивирован',
  })
  async loginAsGuest(): Promise<AuthResponseDto> {
    const result = await this.users.getGuest();
    switch (result.kind) {
      case 'success':
        return this.session(result.user);
      case 'missing':
        throw new UnauthorizedException('Guest account not found');
      case 'inactive':
        throw new UnauthorizedException('User is inactive');
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }

  @Get('auth/me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Получение текущего пользователя' })
  @ApiResponse({ status: 200, type: AuthUserDto })
  async getMe(@Req() request: RequestWithUser): Promise<AuthUserDto> {
    const result = await this.users.getCurrentProfile(request.user.id);
    switch (result.kind) {
      case 'success':
        return this.toAuthUserDto(result.user);
      case 'unavailable':
        throw new UnauthorizedException('User not found');
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }

  private session(user: UserForAuth): AuthResponseDto {
    return {
      user: this.toAuthUserDto(user),
      token: this.jwtService.generateToken(user),
    };
  }

  private toAuthUserDto(user: UserForAuth): AuthUserDto {
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      name: user.name,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
