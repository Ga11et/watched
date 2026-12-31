import { applyDecorators } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiBearerAuth, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/dto/response/api-error.dto';

export function ApiBearerSession(): ClassDecorator & MethodDecorator {
  return applyDecorators(
    ApiBearerAuth(),
    ApiUnauthorizedResponse({
      type: ApiErrorDto,
      description: 'Требуется активная сессия',
      headers: {
        'WWW-Authenticate': { schema: { type: 'string', example: 'Bearer' } },
      },
    }),
  );
}

export const Public = Reflector.createDecorator<void, boolean>({
  transform: () => true,
});
