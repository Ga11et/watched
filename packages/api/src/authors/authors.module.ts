import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FilesModule } from '../files/files.module';
import { SaveAuthorAction } from './actions/save-author.action';
import { AuthorsController } from './authors.controller';
import { AuthorsRepository } from './authors.repository';
import { AuthorsService } from './authors.service';
import { Author } from './entities/author.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Author]), FilesModule],
  controllers: [AuthorsController],
  providers: [AuthorsRepository, AuthorsService, SaveAuthorAction],
})
export class AuthorsModule {}
