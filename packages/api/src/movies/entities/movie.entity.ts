import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  JoinTable,
  ManyToMany,
} from 'typeorm';
import { Director } from '../../directors/entities/director.entity';

@Entity()
export class Movie {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  title!: string;

  @Column({ nullable: true, type: 'text' })
  genre!: string | null;

  @Column({ nullable: true, type: 'int' })
  releaseYear!: number | null;

  @Column({ nullable: true, type: 'text' })
  poster!: string | null;

  @ManyToMany(() => Director, (director: Director) => director.moviesManyToMany)
  @JoinTable({
    name: 'movie_directors',
    joinColumn: {
      name: 'movieId',
      referencedColumnName: 'id',
    },
    inverseJoinColumn: {
      name: 'directorId',
      referencedColumnName: 'id',
    },
  })
  directors?: Director[];

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  createdAt!: Date;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  updatedAt!: Date;
}
