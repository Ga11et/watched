// Сигналы для отката транзакции. Action переводит их в типизированный результат.
export class MovieInUseError extends Error {}
export class DirectorsNotFoundError extends Error {}
