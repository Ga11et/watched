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
  declare id: string;

  @Column()
  declare title: string;

  @Column({ nullable: true, type: 'text' })
  declare genre: string | null;

  @Column({ nullable: true, type: 'int' })
  declare releaseYear: number | null;

  @Column({ nullable: true, type: 'text' })
  declare poster: string | null;

  @ManyToMany(() => Director, (director: Director) => director.movies)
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
  declare directors?: Director[];

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  declare createdAt: Date;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  declare updatedAt: Date;
}
