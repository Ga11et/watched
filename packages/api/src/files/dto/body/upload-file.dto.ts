import { ApiProperty } from '@nestjs/swagger';

export class UploadFileDto {
  @ApiProperty({
    type: 'string',
    format: 'binary',
    description: 'Исходный файл без преобразований',
  })
  file: Express.Multer.File;
}
