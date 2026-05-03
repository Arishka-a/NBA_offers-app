import React, { useEffect, useState, useCallback, useMemo } from 'react'
import { Table, Button, Input, Space, Modal, Form, message, Typography, Popconfirm, Card, InputNumber, Switch } from 'antd'
import { PlusOutlined, EditOutlined, DeleteOutlined, SearchOutlined, ReloadOutlined } from '@ant-design/icons'
import api from '../api'
import FilterBuilder, { toBackendFilters } from '../components/FilterBuilder'
import StickyTable from '../components/StickyTable'

const { Title } = Typography

// Module-level stable references — using `= []` / `= {}` in destructuring
// would create a fresh array/object on every render, which propagates through
// the filterFields useMemo and fetchData useCallback into an infinite loop.
const EMPTY_FIELDS = []
const EMPTY_LOOKUPS = {}

export default function CrudPage({ title, endpoint, columns: columnDefs, filterLookups = EMPTY_LOOKUPS, extraFilterFields = EMPTY_FIELDS }) {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [pagination, setPagination] = useState({ current: 1, pageSize: 50, total: 0 })
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState([])
  const [logic, setLogic] = useState('AND')
  const [metaFields, setMetaFields] = useState([])
  const [modalOpen, setModalOpen] = useState(false)
  const [editRecord, setEditRecord] = useState(null)
  const [form] = Form.useForm()
  const user = JSON.parse(localStorage.getItem('nba_user') || '{}')
  const canEdit = user.role === 'admin' || user.role === 'editor'

  // Load column metadata once per endpoint.
  useEffect(() => {
    let cancelled = false
    api.get(`${endpoint}/_meta`).then(res => {
      if (!cancelled) setMetaFields(res.data?.fields || [])
    }).catch(() => {})
    return () => { cancelled = true }
  }, [endpoint])

  // Filter fields: backend column list, enriched with labels/types/lookups from columnDefs.
  const filterFields = useMemo(() => {
    const overrides = {}
    for (const col of columnDefs) {
      if (!col.dataIndex) continue
      overrides[col.dataIndex] = {
        label: col.title || col.dataIndex,
        type: col.filterType,
        lookup: col.filterLookup,
      }
    }
    const base = metaFields.map(f => {
      const o = overrides[f.key] || {}
      return {
        key: f.key,
        label: o.label || f.key,
        type: o.type || f.type,
        lookup: o.lookup,
      }
    })
    return [...base, ...extraFilterFields]
  }, [metaFields, columnDefs, extraFilterFields])

  const fetchData = useCallback(async (page = 1) => {
    setLoading(true)
    try {
      const params = { page, limit: 50 }
      if (search) params.search = search
      const backendFilters = toBackendFilters(filters, filterFields)
      if (backendFilters.length > 0) {
        params.filters = JSON.stringify(backendFilters)
        params.logic = logic
      }
      const res = await api.get(endpoint, { params })
      setData(res.data.data)
      setPagination({
        current: res.data.pagination.page,
        pageSize: 50,
        total: res.data.pagination.total,
      })
    } catch (err) {
      message.error('Ошибка загрузки данных')
    } finally {
      setLoading(false)
    }
  }, [search, endpoint, filters, logic, filterFields])

  useEffect(() => { fetchData() }, [fetchData])

  const openCreate = () => {
    setEditRecord(null)
    form.resetFields()
    setModalOpen(true)
  }

  const openEdit = (record) => {
    setEditRecord(record)
    form.setFieldsValue(record)
    setModalOpen(true)
  }

  const handleSave = async () => {
    try {
      const values = await form.validateFields()
      if (editRecord) {
        await api.put(`${endpoint}/${editRecord.id}`, values)
        message.success('Запись обновлена')
      } else {
        await api.post(endpoint, values)
        message.success('Запись создана')
      }
      setModalOpen(false)
      fetchData(pagination.current)
    } catch (err) {
      if (err.errorFields) return
      message.error(err.response?.data?.error || 'Ошибка сохранения')
    }
  }

  const handleDelete = async (id) => {
    try {
      await api.delete(`${endpoint}/${id}`)
      message.success('Запись удалена')
      fetchData(pagination.current)
    } catch (err) {
      message.error(err.response?.data?.error || 'Ошибка удаления')
    }
  }

  const isBooleanField = (key) => {
    if (!data.length) return false
    const sample = data[0][key]
    return typeof sample === 'boolean'
  }

  const renderCell = (val) => {
    if (val === null || val === undefined) return '-'
    if (typeof val === 'boolean') return val ? '✓' : '✗'
    return String(val)
  }

  const tableColumns = [
    ...columnDefs.map(col => ({
      ...col,
      render: col.render || ((val) => renderCell(val)),
    })),
    ...(canEdit ? [{
      title: '', width: 80, fixed: 'right',
      render: (_, record) => (
        <Space size={4}>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(record)} />
          {user.role === 'admin' && (
            <Popconfirm title="Удалить запись?" onConfirm={() => handleDelete(record.id)}>
              <Button size="small" danger icon={<DeleteOutlined />} />
            </Popconfirm>
          )}
        </Space>
      ),
    }] : []),
  ]

  const editableFields = columnDefs.filter(c => c.editable)

  const getFormField = (col) => {
    const key = col.dataIndex
    if (isBooleanField(key)) {
      return (
        <Form.Item key={key} label={col.title} name={key} valuePropName="checked">
          <Switch />
        </Form.Item>
      )
    }
    const sample = data.length ? data[0][key] : null
    if (typeof sample === 'number') {
      return (
        <Form.Item key={key} label={col.title} name={key}>
          <InputNumber style={{ width: '100%' }} />
        </Form.Item>
      )
    }
    return (
      <Form.Item key={key} label={col.title} name={key}>
        <Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} />
      </Form.Item>
    )
  }

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Title level={3} style={{ margin: 0 }}>{title}</Title>
        {canEdit && <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>Добавить</Button>}
      </div>

      <Card size="small" style={{ marginBottom: 12 }}>
        <Space>
          <Input placeholder="Поиск..." prefix={<SearchOutlined />} value={search}
            onChange={e => setSearch(e.target.value)} onPressEnter={() => fetchData(1)}
            style={{ width: 300 }} allowClear />
          <Button icon={<ReloadOutlined />} onClick={() => fetchData(1)}>Обновить</Button>
        </Space>
      </Card>

      <FilterBuilder
        fields={filterFields}
        lookups={filterLookups}
        loadDistinct={(field) => api.get(`${endpoint}/_distinct`, { params: { field } }).then(r => r.data.values)}
        value={filters}
        onChange={setFilters}
        logic={logic}
        onLogicChange={setLogic}
        onApply={() => fetchData(1)}
        onReset={() => { setFilters([]); setLogic('AND'); setTimeout(() => fetchData(1), 0) }}
      />

      <StickyTable dataSource={data} columns={tableColumns} loading={loading} rowKey="id"
        pagination={{ ...pagination, showSizeChanger: true, showTotal: t => `Всего: ${t}` }}
        onChange={p => fetchData(p.current)} scroll={{ x: 'max-content' }} size="small" bordered />

      <Modal title={editRecord ? 'Редактировать' : 'Новая запись'} open={modalOpen}
        onCancel={() => setModalOpen(false)} onOk={handleSave} width={600}
        okText="Сохранить" cancelText="Отмена">
        <Form form={form} layout="vertical" size="small">
          {editableFields.length > 0
            ? editableFields.map(col => getFormField(col))
            : columnDefs.filter(c => c.dataIndex !== 'id').map(col => (
                <Form.Item key={col.dataIndex} label={col.title} name={col.dataIndex}>
                  <Input />
                </Form.Item>
              ))
          }
        </Form>
      </Modal>
    </div>
  )
}
