-- =====================================================
-- NBA Offers Management System - Database Schema
-- =====================================================

-- Расширения
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =====================================================
-- 1. ПОЛЬЗОВАТЕЛИ И АВТОРИЗАЦИЯ
-- =====================================================

CREATE TABLE users (
    id              SERIAL PRIMARY KEY,
    username        VARCHAR(100) UNIQUE NOT NULL,
    email           VARCHAR(255) UNIQUE NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    full_name       VARCHAR(255),
    role            VARCHAR(50) NOT NULL DEFAULT 'editor',  -- admin, editor, viewer
    is_active       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =====================================================
-- 2. СПРАВОЧНИКИ
-- =====================================================

-- Продукты (ROUTER, STO_PLUS, TV_BOX, etc.)
CREATE TABLE products (
    id              SERIAL PRIMARY KEY,
    code            VARCHAR(100) UNIQUE NOT NULL,
    name            VARCHAR(255),
    description     TEXT,
    is_active       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Типы владения оборудованием (Продажа с НДС, Рассрочка 12М с НДС, etc.)
CREATE TABLE ownership_types (
    id              SERIAL PRIMARY KEY,
    code            VARCHAR(100) UNIQUE NOT NULL,
    name            VARCHAR(255) NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT true
);

-- Каналы коммуникации
CREATE TABLE channels (
    id              SERIAL PRIMARY KEY,
    code            VARCHAR(50) UNIQUE NOT NULL,
    name            VARCHAR(255) NOT NULL,
    external_id     VARCHAR(100),
    is_active       BOOLEAN NOT NULL DEFAULT true
);

-- =====================================================
-- 3. ОБОРУДОВАНИЕ (service_data)
-- =====================================================

CREATE TABLE hardware (
    id                      SERIAL PRIMARY KEY,
    name                    VARCHAR(255) UNIQUE NOT NULL,
    cost_price              NUMERIC(12,2),          -- Себестоимость
    exchange_rate           NUMERIC(12,4),          -- Курс доллара
    cost_price_no_vat       NUMERIC(12,2),          -- Себестоимость без НДС
    price_purchase          NUMERIC(12,2),          -- Продажа с НДС
    price_installment_6m    NUMERIC(12,2),          -- Рассрочка 6М с НДС
    price_installment_12m   NUMERIC(12,2),          -- Рассрочка 12М с НДС
    price_installment_24m   NUMERIC(12,2),          -- Рассрочка 24М с НДС
    price_installment_35m   NUMERIC(12,2),          -- Рассрочка 35М с НДС
    price_installment_36m   NUMERIC(12,2),          -- Рассрочка 36М с НДС
    price_installment_37m   NUMERIC(12,2),          -- Рассрочка 37М с НДС
    price_installment_38m   NUMERIC(12,2),          -- Рассрочка 38М с НДС
    price_discount_1        NUMERIC(12,2),          -- Продажа со скидкой 1 с НДС
    is_active               BOOLEAN NOT NULL DEFAULT true,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =====================================================
-- 4. ОСНОВНАЯ ТАБЛИЦА ОФФЕРОВ
-- =====================================================

CREATE TABLE offers (
    id                          SERIAL PRIMARY KEY,
    economic_id                 INTEGER NOT NULL,
    product_id                  INTEGER REFERENCES products(id),
    offer_name                  VARCHAR(255),           -- OFFER
    economic_offer              VARCHAR(500),           -- economic_offer (уникальный идентификатор)
    hardware_internet_id        INTEGER REFERENCES hardware(id),
    hardware_internet_ownership_id INTEGER REFERENCES ownership_types(id),
    hardware_tv_id              INTEGER REFERENCES hardware(id),
    hardware_tv_ownership_id    INTEGER REFERENCES ownership_types(id),
    adv_action                  VARCHAR(500),           -- Рекламная акция
    internet_tv_discount_abs    NUMERIC(12,2),          -- Скидка абсолютная
    internet_tv_discount_pct    NUMERIC(5,2),           -- Скидка в %
    internet_tv_discount_period INTEGER,                -- Период скидки (мес.)
    hardware_internet_discount_pct NUMERIC(5,2),        -- Скидка на оборуд. интернет %
    hardware_tv_discount_pct    NUMERIC(5,2),           -- Скидка на оборуд. ТВ %
    vas_names                   TEXT,                   -- Список VAS
    vas_prolongation            VARCHAR(255),
    vas_discount_per            NUMERIC(5,2),
    vas_discount_duration       INTEGER,
    install_price_int           NUMERIC(12,2),          -- Стоимость подключения инт.
    install_price_tv            NUMERIC(12,2),          -- Стоимость подключения ТВ
    segment_name                VARCHAR(255),           -- Имя сегмента
    is_active                   BOOLEAN NOT NULL DEFAULT true,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_offers_economic_id ON offers(economic_id);
CREATE INDEX idx_offers_product_id ON offers(product_id);
CREATE INDEX idx_offers_economic_offer ON offers(economic_offer);

-- =====================================================
-- 5. АКТУАЛЬНОСТЬ ОФФЕРОВ ПО КАНАЛАМ
-- =====================================================

CREATE TABLE offer_channel_status (
    id              SERIAL PRIMARY KEY,
    offer_id        INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
    channel_code    VARCHAR(50) NOT NULL,   -- phone, push, mail, sms, lm, okc, ltv
    is_active       BOOLEAN NOT NULL DEFAULT false,
    UNIQUE(offer_id, channel_code)
);

CREATE INDEX idx_offer_channel_offer ON offer_channel_status(offer_id);
CREATE INDEX idx_offer_channel_code ON offer_channel_status(channel_code);

-- =====================================================
-- 6. ПРАВИЛА ДОСТУПНОСТИ (AVP)
-- =====================================================

CREATE TABLE avp_rules (
    id              SERIAL PRIMARY KEY,
    field_name      VARCHAR(255) NOT NULL,
    sql_condition   TEXT NOT NULL,
    is_actual       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =====================================================
-- 7. VAS (Value Added Services)
-- =====================================================

-- Справочник типов VAS
CREATE TABLE vas_data (
    id              SERIAL PRIMARY KEY,
    vas_type        VARCHAR(100) NOT NULL,
    name            VARCHAR(255) NOT NULL,
    cost_no_vat     NUMERIC(12,2),
    is_active       BOOLEAN NOT NULL DEFAULT true
);

-- Офферы VAS
CREATE TABLE vas_offers (
    id                          SERIAL PRIMARY KEY,
    vas_id                      INTEGER UNIQUE NOT NULL,
    actual_tmk                  BOOLEAN NOT NULL DEFAULT false,
    actual_online               BOOLEAN NOT NULL DEFAULT false,
    avp_offer                   VARCHAR(255),
    vas_name                    VARCHAR(255),
    vas_d_services              VARCHAR(500),
    adv_action                  VARCHAR(500),
    communication_date          DATE,
    ap_with_nds                 NUMERIC(12,2),
    cost_stand_alone_no_vat     NUMERIC(12,2),
    trial_days                  INTEGER,
    communication_plan          VARCHAR(255),
    revenue_month               NUMERIC(12,2),
    is_active                   BOOLEAN NOT NULL DEFAULT true,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Детальный список VAS
CREATE TABLE vas_list (
    id                  SERIAL PRIMARY KEY,
    index_col           INTEGER,
    vas_name            VARCHAR(255),
    vas_name_calc       VARCHAR(255),
    vas_type_name       VARCHAR(255),
    service_name        VARCHAR(500),
    price_base_vas      NUMERIC(12,2),
    vas_cost_standalone NUMERIC(12,2),
    vas_cost_package    NUMERIC(12,2),
    is_active           BOOLEAN NOT NULL DEFAULT true
);

-- =====================================================
-- 8. МУЛЬТИОФФЕРЫ
-- =====================================================

CREATE TABLE multioffers (
    id                  SERIAL PRIMARY KEY,
    offer_name          VARCHAR(255) NOT NULL,
    base_econ_id_list   TEXT,           -- Список economic_id через запятую
    vas_id_list         TEXT,           -- Список vas_id через запятую
    comments            TEXT,
    is_active           BOOLEAN NOT NULL DEFAULT true,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =====================================================
-- 9. ОГРАНИЧЕНИЯ ПО ОФФЕРАМ
-- =====================================================

CREATE TABLE offer_restrictions (
    id                  SERIAL PRIMARY KEY,
    product_name        VARCHAR(255),
    offer_name          VARCHAR(255),
    offer_conditions    TEXT,
    restrictions        TEXT,
    product_offer_key   VARCHAR(500),
    product_code        VARCHAR(255),
    offer_code          VARCHAR(255),
    is_active           BOOLEAN NOT NULL DEFAULT true,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =====================================================
-- 10. PRODUCT-OFFER (связка)
-- =====================================================

CREATE TABLE product_offer (
    id              SERIAL PRIMARY KEY,
    product_code    VARCHAR(255) NOT NULL,
    offer_code      VARCHAR(255) NOT NULL,
    is_actual       BOOLEAN NOT NULL DEFAULT true,
    UNIQUE(product_code, offer_code)
);

-- =====================================================
-- 11. PRODUCT-CHANNEL (доступность по каналам)
-- =====================================================

CREATE TABLE product_channel (
    id              SERIAL PRIMARY KEY,
    product_code    VARCHAR(255) NOT NULL,
    sms             BOOLEAN NOT NULL DEFAULT false,
    phone           BOOLEAN NOT NULL DEFAULT false,
    equila          BOOLEAN NOT NULL DEFAULT false,
    viber           BOOLEAN NOT NULL DEFAULT false,
    movix           BOOLEAN NOT NULL DEFAULT false,
    movix_pro       BOOLEAN NOT NULL DEFAULT false,
    smart_tv        BOOLEAN NOT NULL DEFAULT false,
    movix_domru     BOOLEAN NOT NULL DEFAULT false,
    my_domru        BOOLEAN NOT NULL DEFAULT false,
    email           BOOLEAN NOT NULL DEFAULT false,
    lm              BOOLEAN NOT NULL DEFAULT false,
    UNIQUE(product_code)
);

-- =====================================================
-- 12. КОНТАКТНАЯ ПОЛИТИКА
-- =====================================================

CREATE TABLE contact_policy (
    id              SERIAL PRIMARY KEY,
    pp              VARCHAR(500),
    category        VARCHAR(100),
    products_list   TEXT
);

CREATE TABLE contact_policy_channels (
    id              SERIAL PRIMARY KEY,
    channel_code    VARCHAR(50) NOT NULL,
    external_id     VARCHAR(255),
    is_actual       BOOLEAN NOT NULL DEFAULT true
);

-- =====================================================
-- 13. PACKET CHANGES
-- =====================================================

CREATE TABLE packet_changes (
    id                  SERIAL PRIMARY KEY,
    economic_offer      VARCHAR(500) NOT NULL,
    internet            VARCHAR(255),
    internet_iktv       VARCHAR(255),
    internet_ktv        VARCHAR(255),
    other               VARCHAR(255)
);

-- =====================================================
-- 14. ОФФЕРЫ (вне НБА)
-- =====================================================

CREATE TABLE offers_external (
    id                          SERIAL PRIMARY KEY,
    economic_id                 INTEGER NOT NULL,
    actual_phone                BOOLEAN DEFAULT false,
    actual_push                 BOOLEAN DEFAULT false,
    actual_mail                 BOOLEAN DEFAULT false,
    actual_sms                  BOOLEAN DEFAULT false,
    actual_lm                   BOOLEAN DEFAULT false,
    actual_okc                  BOOLEAN DEFAULT false,
    product_code                VARCHAR(255),
    offer_name                  VARCHAR(255),
    economic_offer              VARCHAR(500),
    hardware_internet           VARCHAR(255),
    hardware_internet_ownership VARCHAR(255),
    hardware_tv                 VARCHAR(255),
    hardware_tv_ownership       VARCHAR(255),
    internet_tv_discount_abs    NUMERIC(12,2),
    internet_tv_discount_pct    NUMERIC(5,2),
    internet_tv_discount_period INTEGER,
    hardware_internet_discount  NUMERIC(12,2),
    hardware_tv_discount        NUMERIC(12,2),
    segment_name                VARCHAR(255),
    is_active                   BOOLEAN NOT NULL DEFAULT true,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =====================================================
-- 15. АУДИТ-ЛОГ (логирование изменений)
-- =====================================================

CREATE TABLE audit_log (
    id              BIGSERIAL PRIMARY KEY,
    user_id         INTEGER REFERENCES users(id),
    username        VARCHAR(100),
    table_name      VARCHAR(100) NOT NULL,
    record_id       INTEGER,
    action          VARCHAR(20) NOT NULL,       -- INSERT, UPDATE, DELETE
    old_values      JSONB,
    new_values      JSONB,
    changed_fields  TEXT[],                     -- Список измененных полей
    ip_address      VARCHAR(45),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_log_table ON audit_log(table_name);
CREATE INDEX idx_audit_log_user ON audit_log(user_id);
CREATE INDEX idx_audit_log_created ON audit_log(created_at);
CREATE INDEX idx_audit_log_record ON audit_log(table_name, record_id);

-- =====================================================
-- 16. ТРИГГЕР auto-update updated_at
-- =====================================================

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Навешиваем триггер на таблицы с updated_at
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_hardware_updated_at BEFORE UPDATE ON hardware
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_offers_updated_at BEFORE UPDATE ON offers
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_avp_rules_updated_at BEFORE UPDATE ON avp_rules
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_vas_offers_updated_at BEFORE UPDATE ON vas_offers
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_offer_restrictions_updated_at BEFORE UPDATE ON offer_restrictions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_offers_external_updated_at BEFORE UPDATE ON offers_external
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- =====================================================
-- 17. НАЧАЛЬНЫЕ ДАННЫЕ: Администратор
-- =====================================================
-- Пароль: admin123 (bcrypt hash)
INSERT INTO users (username, email, password_hash, full_name, role)
VALUES (
    'admin',
    'admin@nba-offers.local',
    '$2a$10$ohq67LDo6ZtsyrZOcxqgkOR7Qw6RztFsx9quh2hqOSr.MLfeGaJMW',
    'Администратор',
    'admin'
);

-- =====================================================
-- 18. НАЧАЛЬНЫЕ ДАННЫЕ: Справочники
-- =====================================================

-- Продукты
INSERT INTO products (code, name) VALUES
    ('ROUTER', 'Роутер'),
    ('STO_PLUS', 'СТО Плюс (Интернет)'),
    ('STO_PLUS_PLUS', 'СТО Плюс Плюс'),
    ('STO_PLUS_ROUTER', 'СТО Плюс + Роутер'),
    ('TV_BOX', 'ТВ-приставка'),
    ('TV_BOX_CIFR_DOPAKET', 'ТВ-приставка (цифр./допакет)');

-- Типы владения
INSERT INTO ownership_types (code, name) VALUES
    ('purchase', 'Продажа с НДС'),
    ('installment_6m', 'Рассрочка 6М с НДС'),
    ('installment_12m', 'Рассрочка 12М с НДС'),
    ('installment_24m', 'Рассрочка 24М с НДС'),
    ('installment_35m', 'Рассрочка 35М с НДС'),
    ('installment_36m', 'Рассрочка 36М с НДС'),
    ('installment_37m', 'Рассрочка 37М с НДС'),
    ('installment_38m', 'Рассрочка 38М с НДС'),
    ('discount_1', 'Продажа со скидкой 1 с НДС');

-- Каналы
INSERT INTO channels (code, name, external_id, is_active) VALUES
    ('SMS', 'СМС', '1, СМС', true),
    ('PHONE', 'Звонок по БП', '2, Звонок по БП', true),
    ('EQUILA', 'Эквила', '4, Эквила', false),
    ('VIBER', 'Viber', '17, Viber', true),
    ('MY_DOMRU', 'МП мой Дом.ru', '19, МП мой Дом.ru', true),
    ('MOVIX', 'Дом.ru Movix', '26, Дом.ru Movix', true),
    ('MOVIX_DOMRU', 'МП Дом.ru Movix', '27, МП Дом.ru Movix', true),
    ('MOVIX_PRO', 'Дом.ru Movix Pro', '33, Дом.ru Movix Pro', true),
    ('SMART_TV', 'Дом.ru Movix Smart-TV', '34, Дом.ru Movix Smart-TV', true),
    ('EMAIL', 'Dasha Mail Platform', '35, Dasha Mail Platform', true),
    ('LM', 'Заявки по БП', '25, Заявки по БП', true);
