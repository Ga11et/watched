// Сигналы для отката транзакции. Action переводит их в типизированный результат.
export class MovieNotFoundError extends Error {}
export class MovieInUseError extends Error {}
export class DirectorsNotFoundError extends Error {}
export class PosterUnavailableError extends Error {}
