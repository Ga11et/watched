import { PartialType } from '@nestjs/mapped-types';
import {
  IsString,
  IsOptional,
  IsDateString,
  IsBoolean,
  IsArray,
  IsUUID,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { CreateGameDto } from './create-game.dto';

export class UpdateGameDto extends PartialType(CreateGameDto) {
  @ApiPropertyOptional({
    description: 'Название игры',
    example: 'The Witcher 3: Wild Hunt',
  })
  @IsString()
  @IsOptional()
  declare readonly title?: string;

  @ApiPropertyOptional({
    description: 'Дата прохождения игры',
    example: '2024-01-15',
  })
  @IsDateString()
  @IsOptional()
  declare readonly completionDate?: string;

  @ApiPropertyOptional({
    description: 'Время игры в часах',
    example: 125.5,
    minimum: 0.1,
  })
  @IsOptional()
  declare readonly playTimeHours?: number;

  @ApiPropertyOptional({
    description: 'Комментарий к игре',
    example: 'Отличная RPG с глубоким сюжетом',
  })
  @IsString()
  @IsOptional()
  declare readonly comment?: string;

  @ApiPropertyOptional({
    description: 'Рейтинг игры от 1 до 100',
    example: 95,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  declare readonly rating?: number;

  @ApiPropertyOptional({
    description: 'Удалить обложку',
    example: false,
  })
  @IsBoolean()
  @Transform(({ value }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return typeof value === 'boolean' ? value : undefined;
  })
  @IsOptional()
  declare readonly removeCover?: boolean;

  @ApiPropertyOptional({
    description: 'Список ID издателей',
    type: [String],
    example: [
      '550e8400-e29b-41d4-a716-446655440001',
      '550e8400-e29b-41d4-a716-446655440002',
    ],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  declare readonly publisherIds?: readonly string[];

  @ApiPropertyOptional({
    description: 'Список ID разработчиков',
    type: [String],
    example: [
      '550e8400-e29b-41d4-a716-446655440003',
      '550e8400-e29b-41d4-a716-446655440004',
    ],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  declare readonly developerIds?: readonly string[];
}
