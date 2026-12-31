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
  declare id: string;

  @Column()
  declare title: string;

  @Column({ nullable: true, type: 'text' })
  declare genre: string | null;

  @Column({ nullable: true, type: 'int' })
  declare pageCount: number | null;

  @Column({ nullable: true, type: 'int' })
  declare publishYear: number | null;

  @Column({ nullable: true, type: 'text' })
  declare cover: string | null;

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
  declare authors?: Author[];

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  declare createdAt: Date;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  declare updatedAt: Date;
}
