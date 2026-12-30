import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';

export class AuthorFieldsDto {
  @ApiProperty({
    description: 'Полное имя автора',
    pattern: '\\S',
    example: 'Лев Толстой',
  })
  @Matches(/\S/, { message: 'Имя автора не может быть пустым' })
  @IsString()
  fullName: string;

  @ApiPropertyOptional({
    description: 'Комментарий к автору',
    type: String,
    nullable: true,
    example: 'Русский писатель, мыслитель и общественный деятель',
  })
  @IsOptional()
  @IsString()
  comment?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'ID загрузки из POST /files. При обновлении пропуск сохраняет фото, null снимает его',
  })
  @IsOptional()
  @IsUUID('4')
  photoId?: string | null;
}
