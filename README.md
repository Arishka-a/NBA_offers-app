# NBA Offers Manager

Веб-приложение для управления офферами системы NBA (Next Best Action).

## Быстрый старт

### Требования
- Docker и Docker Compose

### Запуск

```bash
# Клонировать проект и перейти в директорию
cd nba-offers-app

# Запустить все сервисы
docker-compose up -d --build

# Дождаться запуска (30-60 сек)
docker-compose logs -f
```

Приложение будет доступно:
- **Frontend:** http://localhost:3000
- **Backend API:** http://localhost:3001
- **PostgreSQL:** localhost:5432

### Вход в систему

| Логин | Пароль | Роль |
|-------|--------|------|
| admin | admin123 | Администратор |

## Архитектура

```
nba-offers-app/
├── docker-compose.yml          # Оркестрация контейнеров
├── db/
│   ├── init/
│   │   ├── 01_schema.sql       # Схема БД + справочники
│   │   └── 02_seed.sql         # Данные из Excel
│   └── generate_seed.py        # Генератор seed из Excel
├── backend/                    # Node.js + Express API
│   ├── Dockerfile
│   ├── src/
│   │   ├── index.js            # Точка входа
│   │   ├── config/db.js        # Подключение к PostgreSQL
│   │   ├── middleware/auth.js   # JWT авторизация
│   │   ├── services/audit.js   # Логирование изменений
│   │   └── routes/
│   │       ├── auth.js         # Авторизация
│   │       ├── offers.js       # CRUD офферов
│   │       ├── crud.js         # Универсальный CRUD
│   │       ├── audit.js        # Лог изменений
│   │       ├── stats.js        # Статистика/дашборд
│   │       └── lookups.js      # Справочники
└── frontend/                   # React + Ant Design
    ├── Dockerfile
    ├── nginx.conf              # Проксирование API
    └── src/
        ├── App.jsx             # Роутинг + Layout
        ├── api.js              # Axios instance
        └── pages/
            ├── LoginPage.jsx
            ├── DashboardPage.jsx
            ├── OffersPage.jsx
            ├── HardwarePage.jsx
            ├── CrudPage.jsx    # Универсальная CRUD-страница
            └── AuditPage.jsx
```

## База данных

### Основные таблицы

| Таблица | Описание | Записей |
|---------|----------|---------|
| offers | Основные офферы NBA | 251 |
| offer_channel_status | Актуальность по каналам | ~1750 |
| hardware | Оборудование (роутеры, приставки) | ~40 |
| avp_rules | Правила доступности | 33 |
| vas_data | Справочник VAS | 5 |
| vas_offers | Офферы VAS | 14 |
| vas_list | Детальный список VAS | 55 |
| offer_restrictions | Ограничения по офферам | 95 |
| product_offer | Связка продукт-оффер | 106 |
| product_channel | Продукт-канал | 22 |
| contact_policy | Контактная политика | 13 |
| packet_changes | Пакетные изменения | 16 |
| offers_external | Офферы вне НБА | ~19 |
| multioffers | Мультиофферы | 2 |
| audit_log | Лог изменений | — |
| users | Пользователи | 1 |

### Роли пользователей

- **admin** — полный доступ: CRUD всех таблиц, управление пользователями, удаление записей
- **editor** — создание и редактирование записей
- **viewer** — только просмотр данных

## API

Все запросы требуют заголовок `Authorization: Bearer <token>`.

### Авторизация
- `POST /api/auth/login` — вход
- `POST /api/auth/register` — регистрация (admin)
- `GET /api/auth/me` — текущий пользователь

### Офферы
- `GET /api/offers?page=1&limit=50&search=...&product=ROUTER`
- `GET /api/offers/:id`
- `POST /api/offers`
- `PUT /api/offers/:id`
- `DELETE /api/offers/:id`

### Остальные таблицы (единый CRUD)
`GET|POST /api/{table}`, `GET|PUT|DELETE /api/{table}/:id`

Доступные endpoint: `hardware`, `avp-rules`, `vas-data`, `vas-offers`, `vas-list`, `multioffers`, `restrictions`, `product-offer`, `product-channel`, `contact-policy`, `packet-changes`, `offers-external`

### Лог изменений
- `GET /api/audit?table_name=offers&action=UPDATE&username=admin&date_from=...&date_to=...`

### Дашборд
- `GET /api/stats`

## Разработка (без Docker)

```bash
# БД
docker-compose up -d db

# Backend
cd backend
cp .env.example .env
npm install
npm run dev

# Frontend
cd frontend
npm install
npm run dev
```

## Обновление данных из Excel

```bash
cd db
python3 generate_seed.py /path/to/NBA_offers.xlsx
# Результат: 02_seed.sql
# Для применения: пересоздать контейнер БД
docker-compose down -v
docker-compose up -d --build
```
