import { ApiProperty } from '@nestjs/swagger';

export class ApiErrorDto {
  @ApiProperty({ type: 'integer', description: 'HTTP-статус ответа' })
  status: number;

  @ApiProperty({ description: 'Сообщение об ошибке', minLength: 1 })
  message: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description:
      'Первая ошибка каждого поля. Пустой объект для ошибок без поля',
  })
  violations: Record<string, string>;
}
