-- =====================================================
-- Oracle MOCK schema. Mirrors public schema of nba_offers
-- minus auth/audit tables. PK columns are plain INTEGER
-- (not SERIAL) and there are no FK constraints, because
-- this DB is a sync target — referential integrity is
-- enforced upstream and IDs are copied from PG verbatim.
-- =====================================================

-- Справочники
CREATE TABLE products (
    id              INTEGER PRIMARY KEY,
    code            VARCHAR(100) UNIQUE NOT NULL,
    name            VARCHAR(255),
    description     TEXT,
    is_active       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ownership_types (
    id              INTEGER PRIMARY KEY,
    code            VARCHAR(100) UNIQUE NOT NULL,
    name            VARCHAR(255) NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE channels (
    id              INTEGER PRIMARY KEY,
    code            VARCHAR(50) UNIQUE NOT NULL,
    name            VARCHAR(255) NOT NULL,
    external_id     VARCHAR(100),
    is_active       BOOLEAN NOT NULL DEFAULT true
);

-- Оборудование
CREATE TABLE hardware (
    id                      INTEGER PRIMARY KEY,
    name                    VARCHAR(255) UNIQUE NOT NULL,
    cost_price              NUMERIC(12,2),
    exchange_rate           NUMERIC(12,4),
    cost_price_no_vat       NUMERIC(12,2),
    price_purchase          NUMERIC(12,2),
    price_installment_6m    NUMERIC(12,2),
    price_installment_12m   NUMERIC(12,2),
    price_installment_24m   NUMERIC(12,2),
    price_installment_35m   NUMERIC(12,2),
    price_installment_36m   NUMERIC(12,2),
    price_installment_37m   NUMERIC(12,2),
    price_installment_38m   NUMERIC(12,2),
    price_discount_1        NUMERIC(12,2),
    is_active               BOOLEAN NOT NULL DEFAULT true,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Офферы
CREATE TABLE offers (
    id                              INTEGER PRIMARY KEY,
    economic_id                     INTEGER NOT NULL,
    product_id                      INTEGER,
    offer_name                      VARCHAR(255),
    economic_offer                  VARCHAR(500),
    hardware_internet_id            INTEGER,
    hardware_internet_ownership_id  INTEGER,
    hardware_tv_id                  INTEGER,
    hardware_tv_ownership_id        INTEGER,
    adv_action                      VARCHAR(500),
    internet_tv_discount_abs        NUMERIC(12,2),
    internet_tv_discount_pct        NUMERIC(5,2),
    internet_tv_discount_period     INTEGER,
    hardware_internet_discount_pct  NUMERIC(5,2),
    hardware_tv_discount_pct        NUMERIC(5,2),
    vas_names                       TEXT,
    vas_prolongation                VARCHAR(255),
    vas_discount_per                NUMERIC(5,2),
    vas_discount_duration           INTEGER,
    install_price_int               NUMERIC(12,2),
    install_price_tv                NUMERIC(12,2),
    segment_name                    VARCHAR(255),
    is_active                       BOOLEAN NOT NULL DEFAULT true,
    created_at                      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE offer_channel_status (
    id              INTEGER PRIMARY KEY,
    offer_id        INTEGER NOT NULL,
    channel_code    VARCHAR(50) NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT false,
    UNIQUE(offer_id, channel_code)
);

CREATE TABLE avp_rules (
    id              INTEGER PRIMARY KEY,
    field_name      VARCHAR(255) NOT NULL,
    sql_condition   TEXT NOT NULL,
    is_actual       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE vas_data (
    id              INTEGER PRIMARY KEY,
    vas_type        VARCHAR(100) NOT NULL,
    name            VARCHAR(255) NOT NULL,
    cost_no_vat     NUMERIC(12,2),
    is_active       BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE vas_offers (
    id                          INTEGER PRIMARY KEY,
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

CREATE TABLE vas_list (
    id                  INTEGER PRIMARY KEY,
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

CREATE TABLE multioffers (
    id                  INTEGER PRIMARY KEY,
    offer_name          VARCHAR(255) NOT NULL,
    base_econ_id_list   TEXT,
    vas_id_list         TEXT,
    comments            TEXT,
    is_active           BOOLEAN NOT NULL DEFAULT true,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE offer_restrictions (
    id                  INTEGER PRIMARY KEY,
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

CREATE TABLE product_offer (
    id              INTEGER PRIMARY KEY,
    product_code    VARCHAR(255) NOT NULL,
    offer_code      VARCHAR(255) NOT NULL,
    is_actual       BOOLEAN NOT NULL DEFAULT true,
    UNIQUE(product_code, offer_code)
);

CREATE TABLE product_channel (
    id              INTEGER PRIMARY KEY,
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

CREATE TABLE contact_policy (
    id              INTEGER PRIMARY KEY,
    pp              VARCHAR(500),
    category        VARCHAR(100),
    products_list   TEXT
);

CREATE TABLE contact_policy_channels (
    id              INTEGER PRIMARY KEY,
    channel_code    VARCHAR(50) NOT NULL,
    external_id     VARCHAR(255),
    is_actual       BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE packet_changes (
    id                  INTEGER PRIMARY KEY,
    economic_offer      VARCHAR(500) NOT NULL,
    internet            VARCHAR(255),
    internet_iktv       VARCHAR(255),
    internet_ktv        VARCHAR(255),
    other               VARCHAR(255)
);

CREATE TABLE offers_external (
    id                          INTEGER PRIMARY KEY,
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
