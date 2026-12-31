import type { ActionResult } from '../common/action.types';
import type { QueryResult } from '../common/query.types';
import type { GameDto } from './dto/response/game.dto';

export interface GameCompanies {
  readonly developerIds?: readonly string[];
  readonly publisherIds?: readonly string[];
}

export interface GameCover {
  readonly originalName: string;
  readonly buffer: Buffer;
}

export interface CreateGameInput extends GameCompanies {
  readonly title: string;
  readonly completionDate?: string | null;
  readonly playTimeHours?: number | null;
  readonly comment?: string | null;
  readonly rating?: number | null;
  readonly cover: GameCover | null;
}

export interface UpdateGameInput extends GameCompanies {
  readonly gameId: string;
  readonly title?: string;
  readonly completionDate?: string | null;
  readonly playTimeHours?: number | null;
  readonly comment?: string | null;
  readonly rating?: number | null;
  readonly cover: GameCover | null;
  readonly removeCover?: boolean;
}

export interface DeleteGameInput {
  readonly gameId: string;
}

interface InvalidGameFields {
  readonly code: 'invalid';
  readonly violations: Readonly<Record<string, string>>;
}

interface InternalError {
  readonly code: 'internal_error';
}

interface GameNotFound {
  readonly code: 'game_not_found';
}

export type CheckGameCompaniesResult = QueryResult<
  readonly [],
  InvalidGameFields | InternalError
>;

export type CreateGameResult = Exclude<
  ActionResult<GameDto, InvalidGameFields | InternalError>,
  { status: 'skip' }
>;

export type UpdateGameResult = Exclude<
  ActionResult<GameDto, InvalidGameFields | GameNotFound | InternalError>,
  { status: 'skip' }
>;

export type DeleteGameResult = Exclude<
  ActionResult<readonly [], GameNotFound | InternalError>,
  { status: 'skip' }
>;

export interface GameStats {
  readonly total: number;
  readonly thisMonth: number;
  readonly avgRating: number;
}

export interface GameForPublisher {
  readonly id: string;
  readonly title: string;
  readonly completionDate: string | Date | null;
  readonly playTimeHours: number | null;
  readonly comment: string | null;
  readonly rating: number | null;
  readonly cover: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface GameForDeveloper {
  readonly id: string;
  readonly title: string;
  readonly completionDate: string | Date | null;
  readonly playTimeHours: number | null;
  readonly comment: string | null;
  readonly rating: number | null;
  readonly cover: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
