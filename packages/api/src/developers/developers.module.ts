import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FilesModule } from '../files/files.module';
import { CreateDeveloperAction } from './actions/create-developer.action';
import { DeleteDeveloperAction } from './actions/delete-developer.action';
import { UpdateDeveloperAction } from './actions/update-developer.action';
import { DevelopersController } from './developers.controller';
import { DevelopersRepository } from './developers.repository';
import { DevelopersService } from './developers.service';
import { Developer } from './entities/developer.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Developer]), FilesModule],
  controllers: [DevelopersController],
  providers: [
    DevelopersRepository,
    DevelopersService,
    CreateDeveloperAction,
    UpdateDeveloperAction,
    DeleteDeveloperAction,
  ],
})
export class DevelopersModule {}
