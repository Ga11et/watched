import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToMany,
  JoinTable,
} from 'typeorm';
import { Author } from '../../authors/entities/author.entity';

@Entity()
export class Book {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  title: string;

  @Column({ nullable: true, type: 'text' })
  genre: string | null;

  @Column({ nullable: true, type: 'int' })
  pageCount: number | null;

  @Column({ nullable: true, type: 'int' })
  publishYear: number | null;

  @Column({ nullable: true, type: 'text' })
  cover: string | null;

  @ManyToMany(() => Author, (author: Author) => author.books)
  @JoinTable({
    name: 'book_authors',
    joinColumn: {
      name: 'bookId',
      referencedColumnName: 'id',
    },
    inverseJoinColumn: {
      name: 'authorId',
      referencedColumnName: 'id',
    },
  })
  authors?: Author[];

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  createdAt: Date;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  updatedAt: Date;
}
