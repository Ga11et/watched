# DTO в API

Размещайте один класс в файле `dto/<группа>/<класс>.dto.ts`. Опустите суффикс
`Dto` и запишите имя класса в kebab-case. Например, `ChangeUserRoleDto` находится
в `dto/body/change-user-role.dto.ts`. Описывайте в Swagger и входные DTO, и ответы.

| Назначение                           | Папка           | Пример                     |
| ------------------------------------ | --------------- | -------------------------- |
| Тело запроса, `@Body()`              | `dto/body/`     | `update-movie.dto.ts`      |
| Параметры пути, `@Param()`           | `dto/params/`   | `movie-id-params.dto.ts`   |
| Параметры строки запроса, `@Query()` | `dto/query/`    | `list-movies-query.dto.ts` |
| Ответ                                | `dto/response/` | `movie.dto.ts`             |

В `common/dto/` используйте те же группы для общих контрактов, например
[`common/dto/response/api-error.dto.ts`](../../packages/api/src/common/dto/response/api-error.dto.ts).

## Валидация входа

На входе HTTP согласуйте TypeScript, [валидаторы Nest](https://docs.nestjs.com/techniques/validation)
и [схему OpenAPI](https://docs.nestjs.com/openapi/types-and-parameters).
[`ApplicationValidationPipe`](../../packages/api/src/common/application-validation.pipe.ts)
использует классы и декораторы `class-validator` и отклоняет лишние поля с 422.
Интерфейс, параметр типа и аннотация `@Query()` сами не проверяют входные значения.

| Поле                       | Смысл контракта                                       | Описание Swagger                                         |
| -------------------------- | ----------------------------------------------------- | -------------------------------------------------------- |
| `name: string`             | Обязательно, только строка                            | `@ApiProperty({ type: String })`                         |
| `name?: string`            | Можно пропустить, `null` запрещён                     | `@ApiPropertyOptional({ type: String })`                 |
| `username: string \| null` | Ключ обязателен, допустим `null`                      | `@ApiProperty({ type: String, nullable: true })`         |
| `email?: string \| null`   | Ключ может отсутствовать, при наличии допустим `null` | `@ApiPropertyOptional({ type: String, nullable: true })` |

- Указывайте тип явно для nullable-полей, массивов и вложенных DTO, когда метаданных
  декораторов недостаточно. Опишите проверку элементов массива и вложенных полей.
  При использовании [`PartialType` из `@nestjs/swagger`](https://docs.nestjs.com/openapi/cli-plugin)
  проверьте, что унаследованные поля, проверки и допустимость `null` подходят операции.
- Для PATCH отсутствие ключа сохраняет значение. Явный `null` очищает разрешённое
  поле. [`@IsOptional()`](https://github.com/typestack/class-validator#validation-decorators)
  пропускает и `undefined`, и `null`. Если поле можно опустить,
  но нельзя очистить, пропускайте проверку только для `undefined`, как в
  `@ValidateIf((dto: UpdateUserDto) => dto.name !== undefined)` вместе с `@IsString()`.
  Сохраняйте `0` и `false`.
- При сборке объекта опускайте непереданные поля. В JavaScript [ключ со значением
  `undefined` отличается от отсутствующего](https://www.typescriptlang.org/tsconfig/exactOptionalPropertyTypes.html).
  В частности, при объединении объектов он может затереть существующее значение.

## DTO ответа

Явно перечисляйте поля ответа [в маппере ресурса](api-mapper.md).
[Структурная типизация](https://www.typescriptlang.org/docs/handbook/type-compatibility.html)
позволяет передать объект с дополнительными полями. Аннотация результата, `Pick`
и `satisfies` не удаляют их из JSON. В DTO ответа описывайте данные в JSON,
например строку ISO для даты, которую сервис хранит как `Date`.

Для вложенного объекта с собственным контрактом модуль-владелец экспортирует отдельный
DTO, даже если его поля пока совпадают с карточкой ресурса.
Например, `directors` определяет
[`MovieDirectorDto`](../../packages/api/src/directors/dto/response/movie-director.dto.ts)
для поля `Movie.directors` в `movies`. Перечисляйте поля явно, чтобы изменение
карточки `DirectorDto` не меняло контракт фильма.
