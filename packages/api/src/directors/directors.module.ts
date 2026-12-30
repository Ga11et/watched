import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FilesModule } from '../files/files.module';
import { CreateDirectorAction } from './actions/create-director.action';
import { DeleteDirectorAction } from './actions/delete-director.action';
import { UpdateDirectorAction } from './actions/update-director.action';
import { DirectorsController } from './directors.controller';
import { DirectorsRepository } from './directors.repository';
import { DirectorsService } from './directors.service';
import { Director } from './entities/director.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Director]), FilesModule],
  controllers: [DirectorsController],
  providers: [
    DirectorsRepository,
    DirectorsService,
    CreateDirectorAction,
    UpdateDirectorAction,
    DeleteDirectorAction,
  ],
  exports: [DirectorsService],
})
export class DirectorsModule {}
