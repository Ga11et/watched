import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FilesModule } from '../files/files.module';
import { CreateAuthorAction } from './actions/create-author.action';
import { DeleteAuthorAction } from './actions/delete-author.action';
import { UpdateAuthorAction } from './actions/update-author.action';
import { AuthorsController } from './authors.controller';
import { AuthorsRepository } from './authors.repository';
import { AuthorsService } from './authors.service';
import { Author } from './entities/author.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Author]), FilesModule],
  controllers: [AuthorsController],
  providers: [
    AuthorsRepository,
    AuthorsService,
    CreateAuthorAction,
    UpdateAuthorAction,
    DeleteAuthorAction,
  ],
  exports: [AuthorsService],
})
export class AuthorsModule {}
