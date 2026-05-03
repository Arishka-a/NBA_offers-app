import React, { useEffect, useState, useCallback } from 'react'
import { Tabs, Card, Button, Typography, Alert, Descriptions, Table, Tag, Space, Popconfirm, message, Empty, Tooltip, Select, Statistic, Row, Col, Divider, Input, DatePicker, Modal } from 'antd'
import { CloudUploadOutlined, ReloadOutlined, DatabaseOutlined, PlusOutlined, FileAddOutlined, DiffOutlined, SyncOutlined, EyeOutlined, FilterOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import api from '../api'

const { Title, Text } = Typography

// =====================================================
// Подключение
// =====================================================
function ConnectionTab() {
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(false)
  const [initializing, setInitializing] = useState(false)

  const refresh = async () => {
    setLoading(true)
    try {
      const r = await api.get('/oracle/status')
      setStatus({ ok: true, ...r.data })
    } catch (err) {
      setStatus({ ok: false, error: err.response?.data?.error || err.message })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refresh() }, [])

  const handleInit = async () => {
    setInitializing(true)
    try {
      const r = await api.post('/oracle/init-from-pg')
      message.success(`Скопировано таблиц: ${r.data.tables}, строк: ${r.data.totalRows}`)
      refresh()
    } catch (err) {
      message.error(err.response?.data?.error || 'Ошибка инициализации')
    } finally {
      setInitializing(false)
    }
  }

  return (
    <div>
      <Card size="small" style={{ marginBottom: 16 }}>
        <Descriptions size="small" column={1} bordered>
          <Descriptions.Item label="Адаптер">
            <Tag color="blue" icon={<DatabaseOutlined />}>{status?.label || '—'}</Tag>
            <Text type="secondary" style={{ marginLeft: 8 }}>
              {status?.label === 'mock-pg'
                ? 'макет на отдельном Postgres (порт 5433). В проде будет заменён на реальный Oracle.'
                : ''}
            </Text>
          </Descriptions.Item>
          <Descriptions.Item label="Состояние">
            {loading ? '…' : status?.ok && status?.connected
              ? <Tag color="green">подключение работает</Tag>
              : <Tag color="red">нет соединения</Tag>}
            {status && !status.ok && <Alert style={{ marginTop: 8 }} type="error" message={status.error} />}
          </Descriptions.Item>
          <Descriptions.Item label="Таблиц под учётом">
            {status?.tables?.length ?? '—'}
          </Descriptions.Item>
        </Descriptions>
        <Space style={{ marginTop: 16 }}>
          <Button icon={<ReloadOutlined />} onClick={refresh} loading={loading}>
            Обновить статус
          </Button>
          <Popconfirm
            title="Скопировать текущее состояние из PG в макет?"
            description="Все данные в макете будут перезаписаны. Операция атомарная (одна транзакция)."
            okText="Да, скопировать"
            cancelText="Отмена"
            onConfirm={handleInit}
          >
            <Button type="primary" icon={<CloudUploadOutlined />} loading={initializing}>
              Скопировать текущее состояние из PG
            </Button>
          </Popconfirm>
        </Space>
      </Card>

      {status?.counts && (
        <Card size="small" title="Количество строк в макете по таблицам">
          <Table
            size="small"
            rowKey="table"
            pagination={false}
            dataSource={status.tables.map(t => ({ table: t, count: status.counts[t] }))}
            columns={[
              { title: 'Таблица', dataIndex: 'table' },
              { title: 'Строк', dataIndex: 'count', width: 120, align: 'right',
                render: v => v == null ? <Text type="secondary">недоступно</Text> : v },
            ]}
          />
        </Card>
      )}
    </div>
  )
}

// =====================================================
// Схема — диф колонок и применение ALTER/CREATE
// =====================================================
const STATE_TAGS = {
  in_sync:        { color: 'green',  text: 'совпадает' },
  pg_only:        { color: 'gold',   text: 'только в PG' },
  oracle_only:    { color: 'red',    text: 'только в Oracle' },
  type_mismatch:  { color: 'orange', text: 'разные типы' },
  drift:          { color: 'orange', text: 'дрифт' },
  missing:        { color: 'red',    text: 'нет таблицы' },
}

function colTypeLabel(c) {
  if (!c) return '—'
  if (c.data_type === 'character varying' && c.character_maximum_length) {
    return `varchar(${c.character_maximum_length})`
  }
  if (c.data_type === 'numeric' && c.numeric_precision) {
    return c.numeric_scale
      ? `numeric(${c.numeric_precision}, ${c.numeric_scale})`
      : `numeric(${c.numeric_precision})`
  }
  return c.data_type
}

function ColumnDiffPanel({ table, onChanged }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const r = await api.get(`/oracle/schema/diff/${table}`)
      setData(r.data)
    } catch (err) {
      message.error(err.response?.data?.error || 'Ошибка загрузки дифа')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [table])

  const addColumn = async (columnNames) => {
    setBusy(true)
    try {
      const r = await api.post(`/oracle/schema/${table}/add-columns`, { columns: columnNames })
      message.success(`Добавлено колонок: ${r.data.added}`)
      await load()
      onChanged?.()
    } catch (err) {
      message.error(err.response?.data?.error || 'Ошибка добавления')
    } finally {
      setBusy(false)
    }
  }

  const createTable = async () => {
    setBusy(true)
    try {
      await api.post(`/oracle/schema/${table}/create`)
      message.success('Таблица создана в Oracle')
      await load()
      onChanged?.()
    } catch (err) {
      message.error(err.response?.data?.error || 'Ошибка создания')
    } finally {
      setBusy(false)
    }
  }

  if (loading || !data) return <div style={{ padding: 12 }}>Загрузка...</div>

  if (data.status === 'missing') {
    return (
      <div style={{ padding: 12 }}>
        <Alert type="warning" showIcon style={{ marginBottom: 12 }}
          message="Таблица отсутствует в Oracle"
          description="Создать таблицу можно одной кнопкой — структура копируется из PG. Данные не переносятся, для этого используйте «Данные» или «Скопировать текущее состояние из PG»." />
        <Button type="primary" icon={<FileAddOutlined />} loading={busy} onClick={createTable}>
          Создать таблицу в Oracle
        </Button>
      </div>
    )
  }

  const pgOnly = data.columns.filter(c => c.state === 'pg_only').map(c => c.name)

  const cols = [
    { title: 'Колонка', dataIndex: 'name', width: 220 },
    { title: 'Тип в PG',     width: 180,
      render: (_, r) => r.pg ? <code>{colTypeLabel(r.pg)}</code> : <Text type="secondary">—</Text> },
    { title: 'Тип в Oracle', width: 180,
      render: (_, r) => r.oracle ? <code>{colTypeLabel(r.oracle)}</code> : <Text type="secondary">—</Text> },
    { title: 'Статус', width: 160,
      render: (_, r) => {
        const s = STATE_TAGS[r.state] || { color: 'default', text: r.state }
        return <Tag color={s.color}>{s.text}</Tag>
      } },
    { title: '', width: 160,
      render: (_, r) => r.state === 'pg_only'
        ? <Button size="small" icon={<PlusOutlined />} loading={busy}
            onClick={() => addColumn([r.name])}>Добавить</Button>
        : null,
    },
  ]

  return (
    <div style={{ padding: 12 }}>
      {pgOnly.length > 1 && (
        <Space style={{ marginBottom: 8 }}>
          <Popconfirm
            title={`Добавить ${pgOnly.length} недостающих колонок в Oracle?`}
            onConfirm={() => addColumn(pgOnly)}
          >
            <Button type="primary" loading={busy} icon={<PlusOutlined />}>
              Добавить все недостающие ({pgOnly.length})
            </Button>
          </Popconfirm>
        </Space>
      )}
      <Table
        size="small"
        rowKey="name"
        pagination={false}
        dataSource={data.columns}
        columns={cols}
      />
    </div>
  )
}

function SchemaTab() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const r = await api.get('/oracle/schema/diff')
      setRows(r.data.tables)
    } catch (err) {
      message.error(err.response?.data?.error || 'Ошибка загрузки дифа')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const cols = [
    { title: 'Таблица', dataIndex: 'table', width: 240 },
    { title: 'Статус', dataIndex: 'status', width: 160,
      render: v => {
        const s = STATE_TAGS[v] || { color: 'default', text: v }
        return <Tag color={s.color}>{s.text}</Tag>
      },
    },
    { title: 'Колонок PG',     dataIndex: 'pgColumns',     width: 110, align: 'right' },
    { title: 'Колонок Oracle', dataIndex: 'oracleColumns', width: 130, align: 'right' },
    { title: <Tooltip title="Колонок только в PG (надо добавить в Oracle)">+ PG</Tooltip>,
      dataIndex: 'pgOnly', width: 80, align: 'right',
      render: v => v > 0 ? <Tag color="gold">{v}</Tag> : v },
    { title: <Tooltip title="Колонок только в Oracle (лишние)">+ Oracle</Tooltip>,
      dataIndex: 'oracleOnly', width: 90, align: 'right',
      render: v => v > 0 ? <Tag color="red">{v}</Tag> : v },
    { title: <Tooltip title="Колонок с разными типами">≠</Tooltip>,
      dataIndex: 'mismatched', width: 60, align: 'right',
      render: v => v > 0 ? <Tag color="orange">{v}</Tag> : v },
  ]

  const total = rows.length
  const drift = rows.filter(r => r.status === 'drift').length
  const missing = rows.filter(r => r.status === 'missing').length
  const inSync = rows.filter(r => r.status === 'in_sync').length

  return (
    <div>
      <Card size="small" style={{ marginBottom: 16 }}>
        <Space>
          <Tag color="green">в синке: {inSync}</Tag>
          <Tag color="orange">дрифт: {drift}</Tag>
          <Tag color="red">отсутствуют: {missing}</Tag>
          <Text type="secondary">из {total}</Text>
          <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>Обновить</Button>
        </Space>
      </Card>

      <Table
        size="small"
        rowKey="table"
        loading={loading}
        pagination={false}
        dataSource={rows}
        columns={cols}
        expandable={{
          expandedRowRender: (record) => (
            <ColumnDiffPanel table={record.table} onChanged={load} />
          ),
          rowExpandable: () => true,
        }}
      />
    </div>
  )
}

// =====================================================
// Данные — диф строк и применение
// =====================================================
function rowKeyFromIndex(prefix) {
  // each preview row needs a stable key; backend returns hash
  return (record, i) => `${prefix}-${record.hash || i}`
}

function PreviewTable({ title, color, rows, total, columns }) {
  const empty = total === 0
  return (
    <Card size="small"
      title={
        <Space>
          <Tag color={color}>{title}: {total}</Tag>
          {!empty && total > rows.length && (
            <Text type="secondary">(показаны первые {rows.length})</Text>
          )}
        </Space>
      }
    >
      {empty
        ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="нет расхождений" />
        : (
          <Table
            size="small"
            rowKey={rowKeyFromIndex(title)}
            pagination={false}
            scroll={{ x: 'max-content', y: 320 }}
            dataSource={rows}
            columns={columns}
          />
        )}
    </Card>
  )
}

function DataTab() {
  const [tables, setTables] = useState([])
  const [table, setTable] = useState(null)
  const [diff, setDiff] = useState(null)
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    api.get('/oracle/status').then(r => setTables(r.data.tables || [])).catch(() => {})
  }, [])

  const loadDiff = async (t = table) => {
    if (!t) return
    setLoading(true)
    try {
      const r = await api.get(`/oracle/data/diff/${t}`, { params: { preview: 50 } })
      setDiff(r.data)
    } catch (err) {
      setDiff(null)
      message.error(err.response?.data?.error || 'Ошибка загрузки дифа')
    } finally {
      setLoading(false)
    }
  }

  const handleTableChange = (t) => {
    setTable(t)
    setDiff(null)
    loadDiff(t)
  }

  const handleSync = async () => {
    setSyncing(true)
    try {
      const r = await api.post(`/oracle/data/${table}/sync`)
      message.success(`Применено: вставлено ${r.data.inserted}, удалено ${r.data.deleted}`)
      await loadDiff()
    } catch (err) {
      message.error(err.response?.data?.error || 'Ошибка синхронизации')
    } finally {
      setSyncing(false)
    }
  }

  // Preview columns: derive from first row dynamically. Cap at 8 columns
  // for compact preview (id + 7 most informative columns).
  const buildPreviewColumns = (rows) => {
    if (!rows || rows.length === 0) return []
    const sample = rows[0].row
    const allKeys = Object.keys(sample)
    // Put id first, then up to 7 others
    const keys = ['id', ...allKeys.filter(k => k !== 'id')].slice(0, 8)
    return keys.map(k => ({
      title: k, dataIndex: ['row', k], width: k === 'id' ? 60 : 140, ellipsis: true,
      render: v => v == null ? <Text type="secondary">∅</Text> : String(v),
    }))
  }

  return (
    <div>
      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap>
          <Select
            showSearch placeholder="Выберите таблицу" style={{ width: 280 }}
            value={table} onChange={handleTableChange}
            options={tables.map(t => ({ value: t, label: t }))}
          />
          <Button icon={<DiffOutlined />} onClick={() => loadDiff()}
            disabled={!table} loading={loading}>
            Посчитать диф
          </Button>
          {diff && (
            <Popconfirm
              title="Применить синхронизацию?"
              description={`В Oracle будет вставлено ${diff.totals.toInsert} и удалено ${diff.totals.toDelete} строк. Одна транзакция.`}
              okText="Применить" cancelText="Отмена"
              onConfirm={handleSync}
              disabled={diff.totals.toInsert === 0 && diff.totals.toDelete === 0}
            >
              <Button type="primary" icon={<SyncOutlined />} loading={syncing}
                disabled={diff.totals.toInsert === 0 && diff.totals.toDelete === 0}>
                Применить
              </Button>
            </Popconfirm>
          )}
        </Space>
      </Card>

      {!table && (
        <Empty description="Выберите таблицу для сравнения" style={{ padding: 60 }} />
      )}

      {diff && (
        <>
          <Card size="small" style={{ marginBottom: 16 }}>
            <Row gutter={32}>
              <Col><Statistic title="Строк в PG" value={diff.totals.pg} /></Col>
              <Col><Statistic title="Строк в Oracle" value={diff.totals.oracle} /></Col>
              <Col><Statistic title="К вставке в Oracle" value={diff.totals.toInsert}
                valueStyle={{ color: diff.totals.toInsert > 0 ? '#cf9700' : undefined }} /></Col>
              <Col><Statistic title="К удалению из Oracle" value={diff.totals.toDelete}
                valueStyle={{ color: diff.totals.toDelete > 0 ? '#cf1322' : undefined }} /></Col>
            </Row>
            {diff.totals.toInsert === 0 && diff.totals.toDelete === 0 && (
              <Alert style={{ marginTop: 12 }} type="success" showIcon
                message="Таблица в синке — расхождений нет" />
            )}
          </Card>

          {(diff.totals.toInsert > 0 || diff.totals.toDelete > 0) && (
            <Row gutter={16}>
              <Col span={12}>
                <PreviewTable
                  title="К вставке в Oracle"
                  color="gold"
                  rows={diff.toInsert}
                  total={diff.totals.toInsert}
                  columns={buildPreviewColumns(diff.toInsert)}
                />
              </Col>
              <Col span={12}>
                <PreviewTable
                  title="К удалению из Oracle"
                  color="red"
                  rows={diff.toDelete}
                  total={diff.totals.toDelete}
                  columns={buildPreviewColumns(diff.toDelete)}
                />
              </Col>
            </Row>
          )}
        </>
      )}
    </div>
  )
}

// =====================================================
// История — журнал операций
// =====================================================
const ACTION_LABELS = {
  INIT_FROM_PG:        { label: 'Полная заливка',          color: 'blue'   },
  SCHEMA_CREATE_TABLE: { label: 'Создание таблицы',        color: 'cyan'   },
  SCHEMA_ADD_COL:      { label: 'Добавление колонки',      color: 'gold'   },
  SCHEMA_DROP_COL:     { label: 'Удаление колонки',        color: 'volcano'},
  DATA_INSERT:         { label: 'Вставка строк',           color: 'green'  },
  DATA_DELETE:         { label: 'Удаление строк',          color: 'orange' },
  DATA_SYNC:           { label: 'Ошибка синхронизации',    color: 'red'    },
}

function HistoryTab() {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [pagination, setPagination] = useState({ current: 1, pageSize: 50, total: 0 })
  const [tables, setTables] = useState([])
  const [filters, setFilters] = useState({})
  const [payloadView, setPayloadView] = useState(null)

  useEffect(() => {
    api.get('/oracle/status').then(r => setTables(r.data.tables || [])).catch(() => {})
  }, [])

  const fetchData = useCallback(async (page = 1) => {
    setLoading(true)
    try {
      const params = { page, limit: 50 }
      if (filters.table_name) params.table_name = filters.table_name
      if (filters.action)     params.action = filters.action
      if (filters.status)     params.status = filters.status
      if (filters.username)   params.username = filters.username
      if (filters.dateRange?.[0]) params.date_from = filters.dateRange[0].toISOString()
      if (filters.dateRange?.[1]) params.date_to   = filters.dateRange[1].toISOString()

      const r = await api.get('/oracle/log', { params })
      setData(r.data.data)
      setPagination({
        current: r.data.pagination.page,
        pageSize: 50,
        total: r.data.pagination.total,
      })
    } catch (err) {
      message.error('Ошибка загрузки журнала')
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => { fetchData(1) }, [fetchData])

  const resetFilters = () => setFilters({})

  const cols = [
    { title: 'Дата', dataIndex: 'created_at', width: 170,
      render: v => dayjs(v).format('YYYY-MM-DD HH:mm:ss') },
    { title: 'Юзер', dataIndex: 'username', width: 120 },
    { title: 'Таблица', dataIndex: 'table_name', width: 200, ellipsis: true,
      render: v => v || <Text type="secondary">—</Text> },
    { title: 'Действие', dataIndex: 'action', width: 200,
      render: v => {
        const m = ACTION_LABELS[v] || { label: v, color: 'default' }
        return <Tag color={m.color}>{m.label}</Tag>
      } },
    { title: 'Строк', dataIndex: 'rows_count', width: 80, align: 'right',
      render: v => v ?? '—' },
    { title: 'Статус', dataIndex: 'status', width: 100,
      render: v => v === 'success'
        ? <Tag color="green">success</Tag>
        : <Tag color="red">{v}</Tag> },
    { title: 'Детали', width: 130,
      render: (_, r) => (
        <Space>
          {r.payload && (
            <Button size="small" icon={<EyeOutlined />}
              onClick={() => setPayloadView({ ...r })}>Payload</Button>
          )}
          {r.error && (
            <Tooltip title={r.error}>
              <Tag color="red">err</Tag>
            </Tooltip>
          )}
        </Space>
      ) },
  ]

  return (
    <div>
      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap>
          <Select
            allowClear placeholder="Таблица" style={{ width: 200 }}
            value={filters.table_name}
            onChange={v => setFilters(f => ({ ...f, table_name: v }))}
            options={tables.map(t => ({ value: t, label: t }))}
          />
          <Select
            allowClear placeholder="Действие" style={{ width: 220 }}
            value={filters.action}
            onChange={v => setFilters(f => ({ ...f, action: v }))}
            options={Object.entries(ACTION_LABELS).map(([value, m]) => ({ value, label: m.label }))}
          />
          <Select
            allowClear placeholder="Статус" style={{ width: 130 }}
            value={filters.status}
            onChange={v => setFilters(f => ({ ...f, status: v }))}
            options={[
              { value: 'success', label: 'success' },
              { value: 'error',   label: 'error'   },
            ]}
          />
          <Input
            allowClear placeholder="Юзер (содержит)" style={{ width: 180 }}
            value={filters.username || ''}
            onChange={e => setFilters(f => ({ ...f, username: e.target.value }))}
          />
          <DatePicker.RangePicker
            showTime
            value={filters.dateRange}
            onChange={v => setFilters(f => ({ ...f, dateRange: v }))}
          />
          <Button icon={<FilterOutlined />} onClick={() => fetchData(1)}>Применить</Button>
          <Button onClick={resetFilters}>Сбросить</Button>
          <Button icon={<ReloadOutlined />} onClick={() => fetchData(pagination.current)}>Обновить</Button>
        </Space>
      </Card>

      <Table
        size="small"
        rowKey="id"
        loading={loading}
        dataSource={data}
        columns={cols}
        pagination={{
          ...pagination,
          showSizeChanger: false,
          showTotal: t => `Всего: ${t}`,
        }}
        onChange={p => fetchData(p.current)}
        scroll={{ x: 'max-content' }}
      />

      <Modal
        open={!!payloadView}
        title={payloadView
          ? `${payloadView.action} • ${payloadView.table_name || '—'} • ${dayjs(payloadView.created_at).format('YYYY-MM-DD HH:mm:ss')}`
          : ''}
        onCancel={() => setPayloadView(null)}
        footer={<Button onClick={() => setPayloadView(null)}>Закрыть</Button>}
        width={720}
      >
        {payloadView && (
          <>
            {payloadView.error && (
              <Alert type="error" showIcon message={payloadView.error} style={{ marginBottom: 12 }} />
            )}
            <pre style={{
              background: '#fafafa', border: '1px solid #f0f0f0', borderRadius: 4,
              padding: 12, maxHeight: 480, overflow: 'auto', fontSize: 12,
            }}>
              {JSON.stringify(payloadView.payload, null, 2)}
            </pre>
          </>
        )}
      </Modal>
    </div>
  )
}

// =====================================================
// Корневая страница
// =====================================================
function Placeholder({ step }) {
  return <Empty description={`Реализуется в Шаге ${step}`} style={{ padding: 60 }} />
}

export default function OracleExportPage() {
  return (
    <div>
      <div className="page-header">
        <Title level={3} style={{ margin: 0 }}>Экспорт в Oracle</Title>
      </div>
      <Tabs
        defaultActiveKey="connection"
        items={[
          { key: 'connection', label: 'Подключение', children: <ConnectionTab /> },
          { key: 'schema',     label: 'Схема',       children: <SchemaTab /> },
          { key: 'data',       label: 'Данные',      children: <DataTab /> },
          { key: 'history',    label: 'История',     children: <HistoryTab /> },
        ]}
      />
    </div>
  )
}
