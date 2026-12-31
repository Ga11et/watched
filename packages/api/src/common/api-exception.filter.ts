import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();

      const violations = this.resolveViolations(payload);
      const rawMessage = this.resolveMessage(payload, violations);
      // Сохраняем текст ошибки API после изменения сообщения в Multer.
      const message =
        exception instanceof BadRequestException &&
        request.is('multipart/form-data')
          ? rawMessage.replace(
              /^Unexpected file field(?= - |$)/,
              'Unexpected field',
            )
          : rawMessage;
      response.status(status).json({
        status,
        message,
        violations,
      });
      return;
    }

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      violations: {},
    });
  }

  private resolveMessage(
    payload: string | object,
    violations: Record<string, string>,
  ): string {
    if (typeof payload === 'string') {
      return payload;
    }

    const message = 'message' in payload ? payload.message : undefined;

    if (Array.isArray(message)) {
      return message.length > 0 ? String(message[0]) : 'Validation failed';
    }

    if (typeof message === 'string') {
      return message;
    }

    return Object.values(violations)[0] ?? 'Request failed';
  }

  private resolveViolations(payload: string | object): Record<string, string> {
    if (typeof payload === 'string') {
      return {};
    }

    const direct = 'violations' in payload ? payload.violations : undefined;
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return Object.fromEntries(
        Object.entries(direct).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string',
        ),
      );
    }

    // В формате grouped Nest передаёт массив сообщений для каждого поля.
    const grouped = 'message' in payload ? payload.message : undefined;
    if (!grouped || typeof grouped !== 'object' || Array.isArray(grouped)) {
      return {};
    }

    const violations = new Map<string, string>();
    for (const [field, messages] of Object.entries(grouped)) {
      if (Array.isArray(messages) && typeof messages[0] === 'string') {
        violations.set(field, messages[0]);
      }
    }
    return Object.fromEntries(violations);
  }
}
