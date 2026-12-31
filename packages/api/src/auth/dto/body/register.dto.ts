import {
  ApiProperty,
  ApiPropertyOptional,
  ApiSchema,
  type SchemaObject,
} from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';

// Оба идентификатора допустимы. Хотя бы один должен быть непустым после trim.
const registerSchema = {
  additionalProperties: false,
  anyOf: [
    {
      required: ['username'],
      properties: { username: { type: 'string', pattern: '\\S' } },
    },
    {
      required: ['email'],
      properties: { email: { type: 'string', pattern: '\\S' } },
    },
  ],
} satisfies SchemaObject;

@ApiSchema(registerSchema)
export class RegisterDto {
  @ApiProperty({
    description: 'Имя от 1 до 255 символов после удаления пробелов по краям',
    example: 'Test User',
    pattern: '\\S',
  })
  @IsString()
  declare readonly name: string;

  @ApiProperty({
    description: 'Пароль пользователя',
    example: 'password123',
    minLength: 6,
    pattern: '\\S',
  })
  @IsString()
  @MinLength(6)
  declare readonly password: string;

  @ApiPropertyOptional({
    description:
      'Уникальный логин от 1 до 50 латинских букв, цифр или знаков подчёркивания. Пробелы по краям удаляются, пустая строка равнозначна null.',
    example: 'testuser',
    type: String,
    nullable: true,
    pattern: '^\\s*[A-Za-z0-9_]{0,50}\\s*$',
  })
  @IsOptional()
  @IsString()
  declare readonly username?: string | null;

  @ApiPropertyOptional({
    description:
      'Уникальный адрес электронной почты. Формат email проверяется после удаления пробелов по краям, пустая строка равнозначна null.',
    example: 'test@example.com',
    type: String,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  declare readonly email?: string | null;
}
