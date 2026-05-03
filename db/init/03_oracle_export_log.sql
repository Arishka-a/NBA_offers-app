-- =====================================================
-- Журнал операций экспорта в Oracle (мок).
-- Каждое применённое действие — одна строка.
-- Жёсткая бизнес-логика статусов на стороне приложения.
-- =====================================================

CREATE TABLE oracle_export_log (
    id          BIGSERIAL PRIMARY KEY,
    user_id     INTEGER REFERENCES users(id),
    username    VARCHAR(100),
    table_name  VARCHAR(100),
    action      VARCHAR(40) NOT NULL,
        -- INIT_FROM_PG | SCHEMA_ADD_COL | SCHEMA_DROP_COL | SCHEMA_CREATE_TABLE
        -- DATA_INSERT  | DATA_DELETE
    direction   VARCHAR(10) NOT NULL DEFAULT 'TO_ORACLE',
    payload     JSONB,
    rows_count  INTEGER,
    status      VARCHAR(20) NOT NULL,   -- success | error
    error       TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_oracle_log_table   ON oracle_export_log(table_name);
CREATE INDEX idx_oracle_log_user    ON oracle_export_log(user_id);
CREATE INDEX idx_oracle_log_created ON oracle_export_log(created_at);
