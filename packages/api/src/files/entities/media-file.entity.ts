import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('media_file')
export class MediaFile {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true })
  ownerId: string | null;

  @Column({ type: 'text' })
  contentType: string;

  @Column({ type: 'text', unique: true })
  path: string;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  // Уникальное место привязки, например authors/<id>/photo. У временной загрузки его нет.
  @Column({ type: 'text', nullable: true, unique: true })
  attachment: string | null;
}
