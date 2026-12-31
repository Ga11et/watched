# Типизация API

Правило действует для прикладного кода API в `packages/api/src/`, кроме тестов. Оно дополняет
[архитектуру API](api-architecture.md) и [контракты REST API](api-contracts.md).
Для каждого типа определите, кто владеет данными, кто их получает и что уже
проверено к моменту вызова. Сохраняйте действующие контракты при рефакторинге.

## Где объявлять тип

| Что описываем                                                                   | Где объявляем                              | Пример                                          |
| ------------------------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------- |
| Вход, результат публичной операции или тип для нескольких файлов одного ресурса | `<ресурс>.types.ts` у владельца            | `auth/auth.types.ts` → `AuthUser`, `JwtPayload` |
| Контракт для другого модуля                                                     | `<ресурс>.types.ts` у владельца операции   | `books/books.types.ts` → `BookForList`          |
| Деталь реализации одного файла                                                  | Рядом с местом использования, без `export` | `EditableUserFields` в `users/users.service.ts` |
| HTTP-запрос или ответ                                                           | Класс в `dto/<группа>/<имя>.dto.ts`        | `dto/body/upload-file.dto.ts` → `UploadFileDto` |
| Модель хранения и связи TypeORM                                                 | Класс в `entities/<имя>.entity.ts`         | `users/entities/user.entity.ts` → `User`        |
| Константа или перечисление, нужное нескольким слоям во время выполнения         | `<ресурс>.constants.ts` у владельца        | Значения ролей для guards, валидации и Swagger  |

- У ресурса один основной файл типов. Группируйте связанные объявления в нём.
  Типы входа и результата публичной операции помещайте туда уже с первым потребителем.
  Не вводите псевдонимы для простого `boolean`, `void` или уже готового DTO.
  Для самостоятельного ресурса внутри большого модуля используйте его подпапку,
  например `user-lists/user-movies/user-movies.types.ts`. Не создавайте пустые файлы.
- Если два файла используют один и тот же контракт, вынесите его в тип владельца.
  Одного совпадения полей мало. У статистики книг и фильмов могут быть разные правила.
  Не собирайте все объявления проекта в корневом `types.ts` или глобальных `.d.ts`.
- Общий инфраструктурный контракт храните рядом с его реализацией в `common/`.
  Например, формат [ошибки REST API](api-contracts.md#ошибки-api) описывается один раз
  у обработчика ошибок. Отдельным модулям достаточно передать сведения о нарушении.
- В `*.types.ts` держите `type`, `interface` и импорты типов. Экспортируйте только то,
  что нужно за пределами файла. Другие модули импортируют лишь типы публичных
  операций владельца. Не выводите их из чужого сервиса, DTO или entity.
- Если варианты нужны только при проверке типов, используйте объединение литералов.
  Для общего набора значений в коде объявите массив `as const` в `*.constants.ts`
  и выведите тип в `*.types.ts` через `(typeof values)[number]`. Существующий `enum`
  используйте напрямую, без дублирующего списка строк.
- Используйте [`import type` и `export type`](https://www.typescriptlang.org/docs/handbook/modules/reference.html#type-only-imports-and-exports)
  для объявлений, которые нужны только компилятору. Обычным импортом подключайте
  классы DTO для `@Body()` и Swagger, классы для внедрения зависимостей Nest,
  сущности в `@InjectRepository()` и значения в декораторах. Эти ссылки нужны
  [во время выполнения](https://docs.nestjs.com/fundamentals/custom-providers).

## Как описывать операции

- Используйте [`interface` для формы объекта, `type` для объединений и производных типов](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html#differences-between-type-aliases-and-interfaces).
  Именуйте в PascalCase по назначению, например `UserListFilters`, `UpdateProfileInput`,
  `DeleteUserResult`. Суффикс `Dto` оставьте HTTP-классам. Префикс `I` и суффикс
  `Type` для обозначения синтаксиса не нужны.
- Явно задавайте параметры и результат публичных методов контроллера, action, query, сервиса,
  репозитория и экспортируемых функций. Для асинхронных операций указывайте `Promise<T>`,
  при отсутствии результата — `Promise<void>`. Для локальных переменных, простых
  приватных функций и колбэков используйте вывод типов.
- У каждого action с входными данными свой `<Действие>Input` в `<ресурс>.types.ts`.
  Например, `RegisterUserAction` принимает `RegisterUserInput` из `auth`, а вложенный
  `CreateUserAction` — `CreateUserInput` из `users`. Объявляйте их независимо, даже
  если поля совпадают. Контроллер собирает вход из проверенных данных запроса и контекста
  доступа. Технический `EntityManager` передавайте отдельным аргументом.
  Для действия без входных данных, как `LoginAsGuestAction`, достаточно `execute()`.
- Для `execute` описывайте [результат action](api-architecture.md#типы-результата-action)
  через `ActionResult`, [результат query](api-architecture.md#составное-чтение-через-query)
  через `QueryResult`. Указывайте только возможные для сценария статусы и данные.
- На границе модулей описывайте только необходимые поля и возможные исходы операции.
  Если отсутствие результата ожидаемо, отразите его в типе. Когда важно различить
  несколько причин, используйте варианты с полем `kind`, как в [`MovieMatch`](api-architecture.md#соблюдение-контрактов).
  Преобразуйте их в [ошибки HTTP](api-contracts.md#ошибки-api) на границе API.
- Там, где несколько ID имеют тип `string`, передавайте именованные поля, например
  `{ userId, movieId }`. Псевдоним `type MovieId = string` сам по себе не защищает
  от подстановки ID пользователя. Для входа, который операция только читает, используйте
  [`readonly`](https://www.typescriptlang.org/docs/handbook/2/objects.html#readonly-properties)
  и `readonly T[]`. Это поверхностное ограничение на этапе компиляции.
- Для локальных проекций в одном слое выбирайте нужные поля через [`Pick`](https://www.typescriptlang.org/docs/handbook/utility-types.html#picktype-keys).
  Применяйте `Partial` только если действительно можно опустить каждое поле.
  Не используйте `Partial<User>` для редактирования профиля или `Omit<User, 'passwordHash'>`
  для ответа. Новая колонка не должна автоматически расширять публичный контракт.
- Вводите параметр типа, когда он [связывает несколько значений](https://www.typescriptlang.org/docs/handbook/2/functions.html#type-parameters-should-appear-twice),
  например аргумент и результат. Вызов `parse<T>(value: unknown): T` без проверки
  конкретного `T` не даёт гарантий.

### Пример для каталога и личных списков

В `books/books.types.ts` опишите допустимые сочетания полей через
[объединение с общим признаком](https://www.typescriptlang.org/docs/handbook/2/narrowing.html#discriminated-unions).
В примере [подтверждения карточки](api-contracts.md#добавление-в-личный-список)
показан один внешний источник. Пока карточка ожидает подтверждения, во внутреннем
типе отсутствие идентификатора источника обозначено `null`.

```ts
export type BookOrigin =
  | { readonly status: 'PENDING'; readonly source: 'LOCAL'; readonly sourceId: null }
  | {
      readonly status: 'CONFIRMED'
      readonly source: 'LOCAL' | 'GOOGLE_BOOKS'
      readonly sourceId: string
    }

export interface BookForList {
  readonly id: string
  readonly status: BookOrigin['status']
}
```

Каталог проверяет происхождение и идентификатор. Для привязки в `user-lists`
достаточно постоянного ID и статуса из `BookForList`. Личная запись не хранит копию статуса.
Полноту таблицы видимости можно проверить через [`satisfies`](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html#the-satisfies-operator).

```ts
import type { BookForList } from '../books/books.types'

const visibleByStatus = {
  PENDING: false,
  CONFIRMED: true,
} as const satisfies Record<BookForList['status'], boolean>
```

Новый статус потребует явно определить видимость. Отдельно проверяйте права
и активность владельца. Для ветвлений по вариантам используйте исчерпывающий
`switch` с [проверкой через `never`](https://www.typescriptlang.org/docs/handbook/2/narrowing.html#exhaustiveness-checking).

## DTO и проверка данных

Группу выбирайте по [назначению DTO](api-architecture.md#файлы-и-папки).
Для `@Body()`, `@Param()` и `@Query()` используйте соответственно `body/`, `params/`
и `query/`. Классы ответов размещайте в `response/`, включая общие ответы об ошибках.

На входе HTTP согласуйте TypeScript, [валидаторы Nest](https://docs.nestjs.com/techniques/validation)
и [схему OpenAPI](https://docs.nestjs.com/openapi/types-and-parameters). `ApplicationValidationPipe`
использует классы и декораторы. Интерфейс, параметр типа и аннотация `@Query()`
сами не проверяют входные значения.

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
- Явно перечисляйте поля ответа [в маппере ресурса](api-architecture.md#преобразование-данных-в-dto-ответа).
  [Структурная типизация](https://www.typescriptlang.org/docs/handbook/type-compatibility.html)
  позволяет передать объект с дополнительными полями. Аннотация результата, `Pick`
  и `satisfies` не удаляют их из JSON. В DTO ответа описывайте данные в JSON,
  например строку ISO для даты, которую сервис хранит как `Date`.

## Неизвестные данные и хранилище

- Для непроверенных данных используйте `unknown`. Сужайте тип через `typeof`,
  `instanceof`, проверку ключей или валидатор до первого обращения к данным.
  В [`catch (error: unknown)`](https://www.typescriptlang.org/tsconfig/useUnknownInCatchVariables.html)
  проверяйте известные ошибки, остальные передавайте общей обработке.
  Приведение `as T` допустимо только при обоснованной гарантии, которую не видит компилятор.
  Не добавляйте `any`, двойные приведения `as unknown as T` и подавление ошибок компилятора
  для обхода несовпадения контрактов.
- Проверяйте форму данных внешнего API, значения из `process.env` и поля токена перед
  использованием. Различайте `JwtPayload` и `AuthUser`. На защищённых маршрутах
  используйте `RequestWithUser` из `auth/auth.types.ts` в guards и контроллерах.
  После глобального `AuthGuard` в `request.user` находится проверенный инициатор с актуальной ролью.
- В репозитории задавайте тип строки для [сырых результатов TypeORM](https://typeorm.io/docs/query-builder/select-query-builder/),
  например `getRawMany<AverageRatingRow>()`. Тип должен соответствовать выбранным полям
  и их именам. Проверяйте и преобразуйте строковые числа, даты и `null` до передачи
  результата сервису. Параметр типа не преобразует данные. Не обещайте полную entity
  после частичного `select` или наличие связи, которую запрос не загрузил.
- Учитывайте отсутствие результата у `Array.find`, `Map.get` и при обращении
  [по индексу или ключу словаря](https://www.typescriptlang.org/tsconfig/noUncheckedIndexedAccess.html).
  Выражение `value!` не служит проверкой. В объявлении поля класса
  [`id!: string`](https://www.typescriptlang.org/docs/handbook/2/classes.html#strictpropertyinitialization)
  допустимо только при гарантированном заполнении до чтения. Не объявляйте обязательные
  поля необязательными ради прохождения компиляции.

## Целевые проверки компилятора

Пишите новый код с расчётом на [`strict`](https://www.typescriptlang.org/tsconfig/strict.html)
и следующие дополнительные проверки, даже если в конфигурации API пока включена только часть из них.

- `exactOptionalPropertyTypes` различает пропущенное поле и явный `undefined` при записи.
- `noUncheckedIndexedAccess` требует учесть возможное отсутствие элемента при чтении по индексу.
- `noImplicitReturns` и `noFallthroughCasesInSwitch` помогают проверять ветвления.
  Для проверки полноты набора вариантов по-прежнему нужны `never` или `satisfies Record<…>`.
- [`noImplicitOverride`](https://www.typescriptlang.org/tsconfig/noImplicitOverride.html)
  требует явно отмечать переопределения. В DTO сначала проверьте, нужно ли повторно
  объявлять поле, уже унаследованное через `PartialType`.

## Проверка изменения

1. Убедитесь, что контракт принадлежит одному ресурсу, зависимости не образуют цикл,
   а внешнему потребителю доступны только необходимые поля.
2. Выполните `pnpm --filter api typecheck` и проверьте изменённые файлы через
   `pnpm --filter api exec eslint <путь от packages/api>` без автоисправления.
3. При изменении HTTP-контракта сверьте DTO, фактическую валидацию, сериализацию
   и сгенерированный OpenAPI. В [API E2E](tests.md) проверьте значимые для операции
   случаи, включая пропущенное поле, `null`, недопустимое значение и видимость полей.
