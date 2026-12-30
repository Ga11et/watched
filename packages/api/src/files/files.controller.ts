import {
  Controller,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import type { RequestWithUser } from '../auth/auth.types';
import { ApiErrorDto } from '../common/dto/response/api-error.dto';
import { UploadFileDto } from './dto/body/upload-file.dto';
import { UploadedFileDto } from './dto/response/uploaded-file.dto';
import { PRIVATE_UPLOADS_DIRECTORY } from './files.constants';
import { multipartOnlyGuard, userOrAdminGuard } from './files.guards';
import { FilesService } from './files.service';

@ApiTags('files')
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post()
  @UseGuards(userOrAdminGuard, multipartOnlyGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      dest: PRIVATE_UPLOADS_DIRECTORY,
      limits: { files: 1, fields: 0 },
    }),
  )
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Загрузить файл',
    description:
      'USER и ADMIN могут загрузить один файл любого формата и размера. Привязать его может только загрузивший пользователь в течение 24 часов.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: UploadFileDto })
  @ApiCreatedResponse({ type: UploadedFileDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректная форма',
  })
  @ApiUnauthorizedResponse({
    type: ApiErrorDto,
    description: 'Требуется активная сессия',
  })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Гостям загрузка запрещена',
  })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается multipart/form-data',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Нет файла',
  })
  upload(
    @Req() request: RequestWithUser,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<UploadedFileDto> {
    return this.files.upload(request.user.id, file);
  }
}
