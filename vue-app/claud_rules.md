# Инструкции для проекта vue-app (клиент MyHome)

Протокол обмена, права доступа и форматы сообщений задаёт сервер: `/webApp/server/rules.md`, раздел «Обмен данными по WebSocket». Этот документ описывает клиент и обязан с ним совпадать. При расхождении источник истины — сервер; расхождение исправлять в обоих местах сразу.

## Стек и окружение
- Vue 3 (Options API), Vuex 4 (все модули `namespaced`), Vue Router 4 (`createWebHistory('/app/')`), Vue CLI 5 (Babel 7, ESLint 8), Jest 29, pnpm.
- Сборка с `publicPath: '/app/'` (`vue.config.js`), dev-сервер на порту 3020. Пути к файлам из `public/` в `index.html` — только через `<%= BASE_URL %>`.
- Обмен с сервером только по WebSocket (нативный `WebSocket`, модуль `store/modules/websocket.js`). HTTP-запросов к серверу нет.
- Настройки сборки — переменные `VUE_APP_*` в `.env` (образец — `example.env`):

| Переменная | Назначение | По умолчанию |
|---|---|---|
| `VUE_APP_EXP` | Хост WS-сервера | обязательна |
| `VUE_APP_PORT` | Порт WS-сервера (`WSD_PORT_IN` сервера) | обязательна |
| `VUE_APP_WS_PROTOCOL` | `ws` / `wss` | `wss` на https-странице, иначе `ws` |
| `VUE_APP_LOG_LEVEL` | `dev` \| `info` \| `warn` \| `error` \| `silent` (`prod` = `warn`) | `info` |
| `VUE_APP_LIM_SCHEDULE_ITEM` / `_STATISTIC_ITEM` | Лимит элементов на пару комната+параметр | 8 / 1 |

- Новая переменная: читать в модуле, который её использует, задавать значение по умолчанию, описывать в таблице и в `example.env`.

## Стиль кода
- Компоненты только на Options API: `name`, `components`, `props`, `emits` (объявлять всегда), `data`, `computed`, `methods`. Composition API и `<script setup>` не использовать (исключение — `AppProfile.vue`, см. «Известные расхождения»).
- ES6+, `async/await`, отступ 2 пробела, одинарные кавычки, точки с запятой.
- Комментарии на русском и по делу: шапка модуля и неочевидные решения. Закомментированный код не оставлять — он в истории git.
- Компоненты читают состояние только через геттеры (`mapGetters`); `this.$store.state.*` в компонентах не использовать. Состояние меняется только мутациями.
- Навигация из store и утилит — только через `router` (динамический `import('@/router/routes.js')`); `window.location` не использовать.
- Обращения к `localStorage` — в `try/catch` (приватный режим, квота).
- Стили — только в `src/assets/mainStyle.css`, подключён один раз в `main.js`. `<style>` в компонентах и inline-стили не использовать.

## Логирование
- Логирование клиента — через `store/modules/logger.js`: `logger.dev`, `logger.info`, `logger.warn`, `logger.error`. Формат: `[Модуль] - метод - сообщение`.
- Уровень `VUE_APP_LOG_LEVEL`: каждый уровень включает более важные; `error` печатается всегда, кроме `silent`.
- Вызовы `console.*` (отладочный вывод) добавляет и удаляет только пользователь. Claude их не добавляет, не удаляет и не переводит на `logger.js`; при ревью и правках проверяет только корректность их работы (не роняют приложение, не выводят секреты). Собственные сообщения Claude пишет через `logger.js`.
- Не логировать секреты: пароли, JWT, `configData` мастера конфигурации.

## Структура проекта
- `main.js` — точка входа: `initializeStore` → `websocket/connect` → `websocket/whenSessionReady` → `app.use(router)` → `mount`.
- `App.vue` — корень: спрайт иконок, `router-view`, popup, dropdown, действия меню; при `isAuthenticated` — `initializeSetpointsManager` → `config/initialize`.
- `router/routes.js` — маршруты и `navigationGuard`.
- `store/index.js` — корневой стор: менеджер уставок (`settingsData`), выбор пользователя, `showSetpoint`.
- `store/modules/` — `auth`, `websocket`, `config`, `sortParams`, `settingsConfig`, `popup`, `dropdown`, `log`, `appearance` (тема фона), `video` (камеры, кадры по камерам, подписка), `notifications` (уведомления: конфигурация, статусы, экран, окно), `scenarios` (сценарии автоматизации: набор dID, правка с ожиданием ответа), `service` (демо-период и ТО из `loginSuccess.service`: после окончания демо — попап при каждом нажатии, слушатель `click` в `App.vue`; ТО — попап со ссылкой раз в месяц, отметка `maintenanceShown:<dID>:<логин>` в localStorage); `logger.js` — утилита, не модуль Vuex.
- `store/classes/manageSetpoints.js` — класс `ManageSetpoints` (объект `settingsData`).
- `utils/` — `timeUtils`, `timeFieldEditor`, `checkOverlap`, `jwt` (только `exp`), `sensorIcons`, `mainTabs` (вкладки главного экрана — единственный источник), `tone`, `scenarioModel` (сценарии: точки, черновик, проверка, текст), `scenarioTemplates` (шаблоны сценариев).
- `components/` — `MainView` (оболочка), `MainBody`, `MainBodyValue`, `MainBodySettings` (+ `MainBodySchedule`, `MainBodyStatistic`), `SetpointScreen`, `NotificationScreen` (настройка уведомления), `NotificationPopup` (окно уведомлений), `ScenarioList` (экран «Сценарии»), `ScenarioEditor` (+ `ScenarioCondition`, `ScenarioAction`, `ScenarioPointSelect`, `DurationInput`), `SensorIcon`, `SensorIconSprite`, `CameraGrid` (+ `CameraCard`, `CameraScreen`), `TopNav`, `MenuDropdown`, `PopupMenu`, `AppLogin`, `AppProfile`, `AppSettings`, `AccessDenied`.
- `tests/unit/` — Jest `<модуль>.spec.js`, общий `setup.js`; общие данные сценариев — `scenarioFixtures.js`.

## Обмен данными по WebSocket

### Соединение
- Одно соединение на вкладку, только через `websocket.js`; параллельные `connect()` разделяют один промис (таймаут открытия 8 с → `NO_CONNECTION`).
- Переподключение без лимита попыток: `1 с · 2ⁿ`, потолок 30 с, джиттер до 0,5 с; немедленная попытка при `online` и возврате на вкладку. Явное отключение — `websocket/disconnect`.
- Сервер держит сессию, пока открыто соединение. Поэтому **после каждого открытия сокета** (первого, повторного, первого удачного после недоступности сервера) `websocket/onConnected` при наличии токена делает `auth/resume`, затем в фоне: конфигурации нет — `initializeSetpointsManager` + `config/initialize`, есть — `config/refreshConfig`. Отдельный `resume` в другом месте не добавлять.
- При обрыве все ожидающие auth-запросы отклоняются с `NO_CONNECTION`.
- Сервер закрывает соединение, которое `AUTH_TIMEOUT_MS` (60 с) остаётся без входа, предварительно прислав `error/accessError` с `TIMEOUT` (код закрытия `4401`). На экране входа это штатно: клиент переподключится сам.

### Формат сообщений
```
{ "type": "...", "request": "...", "name": "<dID>", "payload": { ... } }
```
- `name` — `dID` пользователя (в `auth` до входа — `''`). `payload` — всегда объект, в том числе в `get` (`{}`).
- Отправка — только `dispatch('websocket/send', message)`. Для `auth` (`login`, `resume`, `refresh`, `changePassword`) возвращает промис с ответом (таймаут 15 с → `TIMEOUT`; новый запрос того же типа отменяет старый → `SUPERSEDED`), для остальных — `null`. Ответ сопоставляется по `request`: не отправлять параллельно два одинаковых запроса.
- Клиентские коды ошибок `TIMEOUT`, `NO_CONNECTION`, `SUPERSEDED` — сетевые, повод повторить, а не разлогинивать.

### Исходящие
| type | request | payload |
|---|---|---|
| `auth` | `login` | `{ username, password }` |
| `auth` | `resume` | `{ token }` |
| `auth` | `refresh`, `logout` | `{}` |
| `auth` | `changePassword` | `{ oldPassword, newPassword }` |
| `get` | `config`, `schedules`, `statistics` | `{}` — на `config` сервер отвечает ещё `notification` и `notificationStatus`, если они есть |
| `get` | `notificationSnapshot` | `{ id, cameraId }` — кадр камеры активного уведомления, через `notifications/requestSnapshot` |
| `post` | `notification` | `{ action: 'create' \| 'edit' \| 'delete', configData }` — через `notifications/save` (уровень 2); сервер рассылает всем вкладкам dID `response/notification` |
| `get` | `scenarios` | `{}` — через `scenarios/request` (уровень 2) |
| `post` | `scenarios` | `{ action: 'create' \| 'edit' \| 'delete' \| 'enable' \| 'settings', configData }` — через `scenarios/save` (уровень 2, промис ответа); сервер рассылает всем вкладкам dID `response/scenarios` |
| `get` | `videoCameras` | `{}` — список камер; сервер присылает `response/videoCameras` и без запроса, когда меняется `cameras.json` — сетка перестраивается |
| `post` | `videoSubscribe` | `{ cameras: [id…], full: id \| null }` — через `video/subscribe` |
| `post` | `setpoints` | `settingsData.payload` (`room`, `setKey`, `key`, `value`, …) — через `config/updateSetpointServer` |
| `post` | `add<тип>` | `{ room, param, configData }` |
| `post` | `del<тип>` | `{ room, param, Ids: [...] }` |
| `post` | `update<тип>` | `settingsData.payload` (`room`, `param`, `id`, `value_name`, `value`, `updated`, `value_type`) — через `config/updateSetpointServer`, `request` ставит компонент элемента (`updateSettingsData({ field: 'request', … })`) |

`<тип>` — `schedules` | `statistics`. Уведомления — отдельный протокол (`docs/notifications.md` в корне репозитория). Новый запрос добавлять одновременно на сервере (обработчик, `REQUIRED_LEVEL`) и здесь.

### Входящие (`websocket/handleMessage`, порядок проверок)
1. Ответ на ожидающий auth-запрос (`loginSuccess`, `loginError`, `resumeError`, `refreshSuccess`/`refreshError`, `changePasswordSuccess`/`changePasswordError`, `authError`) — резолвит/реджектит промис `send`.
2. `request === 'accessError'` → `auth/handleAccessError` (см. «Сессия»).
3. `type === 'error'` → `config/handleServerError`: сообщение `payload.message` во всплывающем окне и перезапрос затронутых данных (после ошибки записи значение на экране уже изменено, а сервер или устройство его не приняли). Ошибка get-запроса (`configError`, `<тип>Error`) данные не перезапрашивает; `configError` сразу отклоняет ожидание конфигурации. `notificationError` — сообщение и перезапрос `config` (с ним придут уведомления); `notificationSnapshotError` — молча (кадр уже удалён); `scenariosError` → `scenarios/handleError` (отклоняет ожидающую правку — текст покажет редактор; без ожидания — всплывающее окно; перезапрос `scenarios`).
4. `type === 'response'` → `video/handleResponse` (`videoCameras`, `videoSnapshot`, `videoSubscribeSuccess`), затем `notifications/handleResponse` (`notification`, `notificationStatus`, `notificationSnapshot`, `notificationSuccess`), затем `scenarios/handleResponse` (`scenarios`, `scenariosSuccess`), иначе `config/handleConfigResponse` (`config`, `schedules`, `statistics`; остальные ответы игнорируются).
5. `type === 'post'`, `request === 'videoSnapshot'` → `video/handleSnapshot` (кадр `{ cameraId, title, image, mimeType, size, timestamp }`, хранится по `cameraId`); `request === 'notificationEvent'` (своего `dID`) → `notifications/handleEvent` (событие ON / сброс OFF).
6. `type === 'post'` с `name === dID` → `config/handleValueUpdate`:
   - `{ room, item_name, item_value }` (NodeRED, мосты Modbus, данные датчиков) — обновляет элемент раздела `request` (`sensors`, `system`, `setpoints`, любой другой);
   - `{ room, setKey, value }` — уставка, пересланная сервером от другой вкладки того же `dID`: ключ берётся из сообщения, не из своего выбора.

Тип `info` (`serverConnected`, один раз при подключении) и `message` (оповещения) пока не обрабатываются.

## Сессия и авторизация
- Сессия хранится в `localStorage.authSession` (`{ token, user, dID, level, mustChangePassword }`); пароль не хранится.
- Продление токена — `auth/scheduleRefresh` (≈75 % срока, не чаще раза в минуту).
- `accessError`:
  - `NO_SESSION`, `TIMEOUT` — соединение не вошло; при наличии токена сначала `auth/resume` (успех → `config/refreshConfig`), выход только при отказе сервера; обрыв связи токен не трогает;
  - `TOKEN_REVOKED` — выход сразу;
  - `FORBIDDEN`, `DID_MISMATCH` — всплывающее сообщение.
- Выход (`auth/redirectToLogin` → `auth/clearSession`): чистит `authSession`, `authData`, `roomKey`, `paramKey`, `deviceKey`, `setpointKey`, `clearKey`, `RESET_SESSION_DATA`, `config/RESET`, `video/RESET`, `notifications/RESET`, `scenarios/RESET`, закрывает dropdown, переводит на `/login`. Новые данные пользователя сбрасывать там же.
- Права на клиенте — только UX: проверяет сервер.

## Store
- Корневые геттеры: `isAuthenticated`, `authStatus`, `user`, `level`, `dID`, `key`, `roomKey`, `paramKey`, `deviceKey`, `setpointKey`, `showSetpoint`, `typeSettingsKey`, `getSetpointsManager`, `settingsDataLimits`.
- `settingsData` (`ManageSetpoints`): `{ name: dID, type, request, payload: { config, room, param, key, setKey, device, clearKey, value, value_name, value_type, id, updated }, limits }`. Менеджер создаётся после входа (`initializeSetpointsManager`), пересоздаётся только при смене `dID`, уничтожается при выходе. Без него выбор и изменение уставок молча не работают.
- Менять `settingsData` только действиями `updateSettingsData`, `updatePayloadData`, `updateLimitsData`, `resetSettingsData`. Поля `room`, `param`, `device`, `setKey`, `clearKey` переживают перезагрузку (`localStorage`).
- Новые глобальные мутации/геттеры/действия — в `store/index.js`, модульные — в своём модуле. Новое поле `state` — с геттером. Сигнатуры существующих действий не менять, только расширять.

## Роутинг
| path | name | Компонент | meta |
|---|---|---|---|
| `/` | — | `MainView` (оболочка) | `requiresAuth`, `requiredLevel: 1` |
| `/` (`''`) | `Home` | `MainBody` | наследует |
| `/settings/:settingsType` | `DashboardSettings` | `MainBodySettings` (`setting_Type`) | `requiredLevel: 2` |
| `/scenarios` | `Scenarios` | `ScenarioList` | `requiredLevel: 2`, `title: 'Сценарии'` |
| `/scenarios/new?template=<ключ>` | `ScenarioNew` | `ScenarioEditor` (`template`) | `requiredLevel: 2` |
| `/scenarios/:id` | `ScenarioEditor` | `ScenarioEditor` (`scenarioId`) | `requiredLevel: 2` |
| `/preferences` | `AppSettings` | `AppSettings` (тема фона, режим устройства) | `requiredLevel: 2` |
| `/login` | `Login` | `AppLogin` | `public` |
| `/profile` | `AppProfile` | `AppProfile` | `requiresAuth`, `requiredLevel: 2` |
| `/access-denied` | `AccessDenied` | `AccessDenied` | — |
| `/:pathMatch(.*)*` | — | redirect `/` | — |

- `navigationGuard`: `public` → пропуск (авторизованного с `/login` — на `/`); нет `requiresAuth` → пропуск; не авторизован → `localStorage.redirectPath` + `/login`; `level` ниже максимального `requiredLevel` по matched → `/access-denied`.
- `redirectPath` перед использованием проверяется (`AppLogin.safeRedirect`: начинается с `/`, не с `//`).
- Меню шапки (`MainView.openMenu` → `App.onDropdownSelect`): `profile`, `scenarios` (`/scenarios`, только уровень ≥ 2), `settings` (`/preferences`), `logout`. Пункт меню без обработчика не добавлять.
- Заголовок шапки `MainView` на дочерних экранах — `meta.title` маршрута (иначе «Настройки» / «Панель управления»).

## Конфигурация устройства
- Комнаты — ключи `room01`, `room02`, … Служебные ключи корня: `init` (лимиты), `newConfigID`, `password`, `common` (вкладка «Общие», не комната).
- Комната: `id`, `title`, `group`, необязательный `_meta` (`'раздел|ключ': { title }`), разделы `sensors`, `system`, `setpoints` и др.: `{ <ключ>: { value, type: 'num' | 'bool', lastUpdate } }`.
- Префиксы: `d` — датчик/статус, `a` — актуатор, `s` — уставка. Числовой суффикс связывает датчик и уставку строго: `dTemp02 ↔ sTemp02`; нет пары — карточка только для чтения.
- Ключ с кириллической «С» (`dСurrent`) совпадает с серверным: не «исправлять» на латиницу.
- Очистка ключа — геттер `config/clearKeySync('dTemp02') === 'Temp'`.
- Нет данных → «—», а не `0` / `OFF`. Логические значения принимаются как `true`/`false`, `'ON'`/`'OFF'` и `0`/`1`.
- Время обмена с сервером — московская строка `DD.MM.YYYY, HH:MM:SS` (`nowMoscow`), разбор — `parseMoscowDate` независимо от часового пояса устройства; время суток — `HH:MM`.

## Компоненты: правила, которые легко нарушить
- `MainView`: экран изменения значения открывается событием `getComponentData`; `request` и поле (`valueTitle`) берутся из открывшего события — не подставлять жёстко `setpoints`/`value` (экраны настроек тоже его открывают). Отправка на сервер — debounce 300 мс; таймер обнуляется в момент срабатывания, `flushPendingUpdate` при закрытии отправляет только неотправленное.
- `MainBody`: `groupedView` — computed; вкладки — только из `utils/mainTabs.js`; карточка без уставки не выбирается и ничего не пишет в `payload`.
- `MainBodySettings`: удаление отложенное (`pendingDeletes`, отправка при закрытии); добавление — проверка лимита → подбор времени без пересечений (`checkOverlap`; `newStartTime === null` обязательно обработать) → оптимистично в store → отправка → откат при ошибке.
- `SetpointScreen`: свой `Teleport` в `<body>`; шаг и округление — по точности шага; выход за границу — зажим; центр кольца считается при каждом касании, а не в watcher на `visible`.
- Режим устройства — единственный источник `config/isMobile`; в `localStorage.deviceMode` пишется только явный выбор пользователя.
- Видеонаблюдение — вкладка `cameras` в `utils/mainTabs.js` (`cameras: true`), её показывает `CameraGrid`. Вкладка доступна, только если пользователю видна хотя бы одна камера (`availableTabKeys`, `MainView.tabKeys`/`shownTab`): список камер `websocket/onConnected` запрашивает сразу после входа (`video/requestCameras`), сервер присылает его заново при каждом изменении `cameras.json`. Пока список не получен, выбранная вкладка камер не скрывается; камер не осталось — `MainView` переключает на первую вкладку и запоминает её. Подписка (`video/subscribe`) следует за экраном: миниатюры — только карточки, видимые в окне (`IntersectionObserver`; без него — все), `full` — камера в `CameraScreen`; уход с вкладки — пустая подписка. Одинаковая подписка повторно не отправляется; после переподключения `websocket/onConnected` вызывает `video/resubscribe` (сервер помнит подписку в пределах соединения). Кадр старше `max(3 × previewIntervalMs, 15 с)` — карточка «нет сигнала»; время кадра — по МСК.
- Иконки — `<SensorIcon :name="ключ">`; новая иконка — `<g id="si-<имя>">` в `SensorIconSprite.vue` + запись в `utils/sensorIcons.js`; спрайт монтируется один раз.


## Уведомления (подробно — `docs/notifications.md` в корне репозитория)
- Модуль `store/modules/notifications.js`: `items` (конфигурация `{ "<room>:<section>:<item>": item }`), `statuses` (`{ id: { status, read, eventId, since, value, text, channel, attachments } }`), `editor`, `snapshots`. id уведомления строится только через `notificationId(room, section, item)` — так же, как на сервере.
- Плашка (`MainBodyValue`) — две зоны: иконка → `icon-click` (экран уведомления), название и значения → `content-click` (уставка: одиночный — экран уставки, двойной — настройки). Не вешать обработчик клика на всю плашку.
- Экран уведомления открывает `MainBody.openNotification` только для уровня ≥ 2 (уровень 1 — сообщение) и только при наличии значения параметра (нет данных — сообщение «Отсутствует значение параметра»); сам экран (`NotificationScreen`) смонтирован в `MainView` и читает цель из `notifications/editor`. По умолчанию при включении: условие `ne` (≠), значение — текущее значение параметра, канал `web`, интервалы/периоды/камеры пусты; условие и значение обязательны. Закрытие сохраняет: `create` / `edit` (только если форма изменилась) / `delete` (переключатель OFF у существующего). Статус клиент меняет **только** по событиям сервера (`notificationEvent`): после `delete` обводка и «прочитано» остаются до сброса `reason: 'removed'`, который переводит их в OFF.
- Статус ON — красная обводка плашки (`.has-notification`) независимо от прочтения и канала. Окно (`NotificationPopup` в `App.vue`) — только канал `web`/`both`, непрочитанные, свежие первыми, закрывает только пользователь → `notifications/markRead`.
- «Прочитано» — только на клиенте: сервер всегда шлёт `read: 'OFF'`, клиент сверяет `eventId` с `localStorage.notificationsRead:<dID>`. Сброс (OFF) обнуляет и статус, и прочтение.
## Сценарии (подробно — `docs/scenarios.md` в корне репозитория)
- Сценарии хранит и проверяет сервер, выполняет Node-RED (вкладка «4. Сценарии» репозитория `nRed`). Клиент только редактирует набор `<dID>_scenarios.json`.
- Модуль `store/modules/scenarios.js`: `data` (`{ settings, scenarios }`), `loaded`. `save` возвращает промис ответа (`scenariosSuccess` → `{ action, id, delivered }`, `scenariosError` → Error с `code`, 15 с → `TIMEOUT`); корреляционного id нет, поэтому правки идут строго по одной (цепочка промисов). `delivered: 0` — Node-RED не подключён: показывать предупреждение, сценарий применится при подключении.
- Формат совпадает с сервером (`services/scenarioStore.js`) и движком (`functions/_scenario.js` в `nRed`); ссылка на точку — `{ room, item }`, сравнение с другой точкой — `valueFrom` (не `valueOf`: это свойство любого объекта JS). Меняется формат — менять все три места и `docs/scenarios.md`.
- Редактор правит черновик (`toEditor` / `fromEditor`): корень условия — всегда группа (`all`/`any`), «НЕ» — обёртка `{ not }`, показывается переключателем у узла. `ScenarioCondition` рекурсивный и props не мутирует: каждое изменение — событие `update` с новым узлом.
- Точки для выбора — `pointOptions(config)`: комнаты `roomNN`, разделы `sensors`/`system`/`setpoints`; записывать — только `setpoints`/`system` (есть ли у точки `set` в `devices.json`, знает только Node-RED: иначе он отключит сценарий с предупреждением).
- Новый сценарий — из шаблона (`utils/scenarioTemplates.js`), всегда в режиме «Тест». Новый шаблон: `build(points)` подбирает точки и возвращает сценарий, тест «готов к сохранению» в `scenarioModel.spec.js` проверит его автоматически.

## localStorage
`authSession`, `roomKey`, `paramKey`, `deviceKey`, `setpointKey`, `clearKey` (чистятся при выходе); `redirectPath`; `mainViewTab`, `typeSettingsKey` (`schedules` | `statistics`), `notificationsRead:<dID>` (`{ id: eventId }` — прочитанные уведомления, при выходе не чистится: принадлежит dID), `deviceMode`, `appearance` (`{ theme, color }`) — настройки интерфейса, при выходе не чистятся; `authData`, `mobile_navigation` — устаревшие, только удаляются.

## Стили (`assets/mainStyle.css`)
- Секции: переменные · база · каркас · главный экран · иконки · экран уставки · popup/dropdown · формы · настройки · медиа-запросы · LEGACY. Новый стиль — в свою секцию; `@media` — только в секции медиа-запросов, порядок брейкпоинтов важен.
- Цвета и тени — только переменные `:root`. Тема фона — класс `bg-theme--<тема>` на `.app` (`appearance/bgThemeClass`), свой цвет — `--custom-bg-color`.
- Динамические классы (`popup-${type}`) и классы vue-router не удалять как «неиспользуемые».


## Версии
- Версия сборки показывается первой плашкой экрана «Настройки» (`AppSettings`, перед «Темой оформления»): `vue.config.js` встраивает `appVersion` из `package.json` и хеш коммита в `VUE_APP_VERSION` / `VUE_APP_COMMIT`.
- Номер выпуска — поле `appVersion` в `package.json` (формат `0.0.3.3`); поле `version` не трогать. Версия сборки = `appVersion` + короткий хеш коммита: им отличаются сборки между выпусками.
- Выпуск новой версии (по запросу пользователя «новая версия»):
  1. поднять `appVersion` в `package.json` **сервера и клиента** (одинаковый номер; следующий — последняя цифра +1, если пользователь не назвал другой);
  2. добавить в `README.md` раздел «История» → `### version_X_X_X_X — ДД.ММ.ГГ` со сгруппированными доработками и числом тестов;
  3. закоммитить в `review-fixes`, слить в `main` (fast-forward), поставить аннотированный тег `version_X_X_X_X` на `main`, отправить ветки и тег.
  Номер в `appVersion`, заголовке README и теге должен совпадать.

## Тесты
- Jest + `@vue/test-utils` + jsdom (`pnpm test`). На каждый новый или изменённый модуль создавать или обновлять тесты.
- Сеть не использовать: `WebSocket` мокается в `tests/unit/setup.js`; `logger` в тестах мокается целиком (`dev`, `info`, `warn`, `error`).
- `websocket.js` хранит состояние на уровне модуля (`pending`, `connectPromise`, таймеры): `jest.useFakeTimers()`, сброс состояния перед каждым тестом. Действия удобно проверять напрямую с подставным `context` (`{ state, rootState, rootGetters, dispatch, commit }`).
- CI (`.github/workflows/main.yml`, push в `main`/`review-fixes`, PR в `main`): Node 20, pnpm из `packageManager`, `pnpm install --frozen-lockfile` → `pnpm lint --no-fix` → `pnpm test` → `pnpm build`. Lint, тесты и сборка блокируют: падающий тест — повод чинить код или тест, а не отключать шаг. Новые зависимости — только с обновлённым `pnpm-lock.yaml`, иначе CI упадёт на установке.
- ESLint (`pnpm lint`) должен проходить без ошибок. Для `src/tests/**` в `eslintConfig.overrides` включена среда Jest (`test`, `expect`, `jest` — глобальные); в коде приложения её нет.
- Перед завершением работы прогонять весь набор и `pnpm lint`: падений быть не должно.
- Тест проверяет текущее поведение кода, а не прежнее. Удалили компонент или функцию — удалить и тест; поведение изменено намеренно — обновить тест в том же изменении. Снимки HTML (`toMatchSnapshot`) не использовать: они ломаются от любой правки разметки и ничего не проверяют — проверять видимый текст, ссылки, вызовы.
- Ловушки окружения:
  - `setup.js` задаёт глобальную заглушку `$store` (геттеры — функции, то есть всегда «истина»): она перекрывает store из `plugins`, поэтому настоящий store передавать и в `mocks: { $store: store }`;
  - `resetMocks: true` (`jest.config.js`) стирает реализации `jest.fn()`/`spyOn` перед каждым тестом — ставить их в `beforeEach`, не в `beforeAll`;
  - `resetModules: true`: компоненты импортировать на верхнем уровне файла теста, не `require` внутри теста — иначе загрузится вторая копия Vue (`withDirectives can only be used inside render functions`, `v-model` не работает);
  - `window.localStorage` в jsdom не подменяется присваиванием — только `Object.defineProperty(window, 'localStorage', …)` или `jest.spyOn(Storage.prototype, …)`.

## Известные расхождения
- Нет экрана смены пароля: маршрута `/change-password` и `ChangePassword.vue` нет, гард `mustChangePassword` не проверяет, сервер тоже не принуждает.
- Не реализованы возможности сервера: оповещения (`type: 'message'`, `get/messages`), профиль (`auth/profile`, `updateProfile`), Telegram (`telegramLinkCode`, `telegramUnlink`).
- `refreshError` с `TOKEN_REVOKED` не разлогинивает: `refresh` повторяется раз в минуту.
- Не используются: `MainSetpoint.vue`, `utils/transformConfigs.js`, `myhome_config.js`.
- Отложенные мажорные обновления: Jest 30 и Babel 8 (последний `@vue/vue3-jest` 29.x требует Jest 29 и Babel 7), ESLint 9+ (нужен flat-конфиг вместо `eslintConfig`; Vue CLI 5 рассчитан на ESLint 7–8), `vue-router` 5 (новая мажорная версия: переносить отдельно с проверкой гарда `next()`).
- `AppProfile.vue` — Composition API и `store.state` напрямую.
- `example.env` без обязательной `VUE_APP_EXP`, с неиспользуемыми `VUE_APP_DOMEN`, `VUE_APP_HOST`, `VUE_APP_SERVER_PORT`, `VUE_APP_LOG_DIRECTORY`.
