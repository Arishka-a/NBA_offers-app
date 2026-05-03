import React, { useEffect, useState, useCallback, useMemo } from 'react'
import { Table, Button, Input, Space, Tag, Modal, Form, InputNumber, message, Typography, Popconfirm, Switch, Select, Card } from 'antd'
import { PlusOutlined, EditOutlined, DeleteOutlined, SearchOutlined, ReloadOutlined } from '@ant-design/icons'
import api from '../api'
import FilterBuilder, { toBackendFilters } from '../components/FilterBuilder'
import StickyTable from '../components/StickyTable'

const { Title } = Typography

const CHANNEL_CODES = ['phone', 'push', 'mail', 'sms', 'lm', 'okc', 'ltv']
const CHANNEL_LABELS = { phone: 'Phone', push: 'Push', mail: 'Mail', sms: 'SMS', lm: 'LM', okc: 'OKC', ltv: 'LTV' }

export default function OffersPage() {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [pagination, setPagination] = useState({ current: 1, pageSize: 50, total: 0 })
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState([])
  const [logic, setLogic] = useState('AND')
  const [products, setProducts] = useState([])
  const [hardwareList, setHardwareList] = useState([])
  const [ownershipTypes, setOwnershipTypes] = useState([])
  const [modalOpen, setModalOpen] = useState(false)
  const [editRecord, setEditRecord] = useState(null)
  const [form] = Form.useForm()
  const user = JSON.parse(localStorage.getItem('nba_user') || '{}')

  const filterFields = useMemo(() => ([
    { key: 'economic_id',                   label: 'Economic ID',           type: 'number' },
    { key: 'product_id',                    label: 'Продукт',               type: 'select', lookup: 'products' },
    { key: 'offer_name',                    label: 'Название оффера',       type: 'string' },
    { key: 'economic_offer',                label: 'Economic Offer',        type: 'string' },
    { key: 'hardware_internet_id',          label: 'Оборуд. интернет',      type: 'select', lookup: 'hardware' },
    { key: 'hardware_internet_ownership_id',label: 'Тип владения (инт.)',   type: 'select', lookup: 'ownership' },
    { key: 'hardware_tv_id',                label: 'Оборуд. ТВ',            type: 'select', lookup: 'hardware' },
    { key: 'hardware_tv_ownership_id',      label: 'Тип владения (ТВ)',     type: 'select', lookup: 'ownership' },
    { key: 'adv_action',                    label: 'Рекламная акция',       type: 'string' },
    { key: 'internet_tv_discount_abs',      label: 'Скидка абс.',           type: 'number' },
    { key: 'internet_tv_discount_pct',      label: 'Скидка %',              type: 'number' },
    { key: 'internet_tv_discount_period',   label: 'Период скидки (мес.)',  type: 'number' },
    { key: 'hardware_internet_discount_pct',label: 'Скидка на оборуд. инт. %', type: 'number' },
    { key: 'hardware_tv_discount_pct',      label: 'Скидка на оборуд. ТВ %',   type: 'number' },
    { key: 'vas_names',                     label: 'VAS (текст)',           type: 'string' },
    { key: 'segment_name',                  label: 'Сегмент',               type: 'string' },
    { key: '_has_active_channel',           label: 'Активен',               type: 'boolean_virtual' },
    { key: '_active_in_channel',            label: 'Активен в канале',      type: 'channel_select', lookup: 'channels' },
  ]), [])

  const lookups = useMemo(() => ({
    products:  products.map(p => ({ value: p.id, label: `${p.code} — ${p.name || ''}` })),
    hardware:  hardwareList.map(h => ({ value: h.id, label: h.name })),
    ownership: ownershipTypes.map(o => ({ value: o.id, label: o.name })),
    channels:  CHANNEL_CODES.map(c => ({ value: c, label: CHANNEL_LABELS[c] })),
  }), [products, hardwareList, ownershipTypes])

  const fetchData = useCallback(async (page = 1, limit = 50) => {
    setLoading(true)
    try {
      const params = { page, limit, sort: 'o.economic_id', order: 'asc' }
      if (search) params.search = search
      const backendFilters = toBackendFilters(filters, filterFields)
      if (backendFilters.length > 0) {
        params.filters = JSON.stringify(backendFilters)
        params.logic = logic
      }
      const res = await api.get('/offers', { params })
      setData(res.data.data)
      setPagination({ current: res.data.pagination.page, pageSize: limit, total: res.data.pagination.total })
    } catch (err) {
      message.error('Ошибка загрузки офферов')
    } finally {
      setLoading(false)
    }
  }, [search, filters, logic, filterFields])

  useEffect(() => { fetchData() }, [fetchData])

  useEffect(() => {
    api.get('/lookups/products').then(r => setProducts(r.data))
    api.get('/lookups/hardware-list').then(r => setHardwareList(r.data))
    api.get('/lookups/ownership-types').then(r => setOwnershipTypes(r.data))
  }, [])

  const handleTableChange = (pag) => {
    fetchData(pag.current, pag.pageSize)
  }

  const openCreate = () => {
    setEditRecord(null)
    form.resetFields()
    setModalOpen(true)
  }

  const openEdit = (record) => {
    setEditRecord(record)
    form.setFieldsValue({
      ...record,
      ...Object.fromEntries(CHANNEL_CODES.map(c => [`ch_${c}`, record.channels?.[c] || false])),
    })
    setModalOpen(true)
  }

  const handleSave = async () => {
    try {
      const values = await form.validateFields()
      const channelMap = {}
      CHANNEL_CODES.forEach(c => {
        channelMap[c] = values[`ch_${c}`] || false
        delete values[`ch_${c}`]
      })
      const payload = { ...values, channels: channelMap }

      if (editRecord) {
        await api.put(`/offers/${editRecord.id}`, payload)
        message.success('Оффер обновлён')
      } else {
        await api.post('/offers', payload)
        message.success('Оффер создан')
      }
      setModalOpen(false)
      fetchData(pagination.current, pagination.pageSize)
    } catch (err) {
      if (err.errorFields) return
      message.error(err.response?.data?.error || 'Ошибка сохранения')
    }
  }

  const handleDelete = async (id) => {
    try {
      await api.delete(`/offers/${id}`)
      message.success('Оффер удалён')
      fetchData(pagination.current, pagination.pageSize)
    } catch (err) {
      message.error('Ошибка удаления')
    }
  }

  const columns = [
    { title: 'Econ ID', dataIndex: 'economic_id', width: 80, fixed: 'left', sorter: true },
    { title: 'Продукт', dataIndex: 'product_code', width: 140,
      render: v => v ? <Tag>{v}</Tag> : '-' },
    { title: 'Оффер', dataIndex: 'offer_name', width: 160, ellipsis: true },
    { title: 'Economic Offer', dataIndex: 'economic_offer', width: 260, ellipsis: true },
    { title: 'Оборуд. интернет', dataIndex: 'hardware_internet_name', width: 200, ellipsis: true,
      render: v => v || '-' },
    { title: 'Оборуд. ТВ', dataIndex: 'hardware_tv_name', width: 180, ellipsis: true,
      render: v => v || '-' },
    { title: 'Скидка абс.', dataIndex: 'internet_tv_discount_abs', width: 100,
      render: v => v != null ? `${v} ₽` : '-' },
    { title: 'Скидка %', dataIndex: 'internet_tv_discount_pct', width: 90,
      render: v => v != null ? `${v}%` : '-' },
    { title: 'Период', dataIndex: 'internet_tv_discount_period', width: 80,
      render: v => v != null ? `${v} мес` : '-' },
    { title: 'Каналы', width: 240,
      render: (_, record) => (
        <Space size={2} wrap>
          {CHANNEL_CODES.map(c => (
            <Tag key={c} color={record.channels?.[c] ? 'green' : 'default'} style={{ fontSize: 11 }}>
              {CHANNEL_LABELS[c]}
            </Tag>
          ))}
        </Space>
      ),
    },
    { title: 'Сегмент', dataIndex: 'segment_name', width: 180, ellipsis: true },
    { title: '', width: 90, fixed: 'right',
      render: (_, record) => (
        <Space size={4}>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(record)} />
          {user.role === 'admin' && (
            <Popconfirm title="Удалить оффер?" onConfirm={() => handleDelete(record.id)}>
              <Button size="small" danger icon={<DeleteOutlined />} />
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ]

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Title level={3} style={{ margin: 0 }}>Офферы</Title>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>Добавить</Button>
      </div>

      <Card size="small" style={{ marginBottom: 12 }}>
        <Space>
          <Input placeholder="Поиск по названию / economic_offer / сегменту"
            prefix={<SearchOutlined />} value={search}
            onChange={e => setSearch(e.target.value)} onPressEnter={() => fetchData(1)}
            style={{ width: 360 }} allowClear />
          <Button icon={<ReloadOutlined />} onClick={() => fetchData(1)}>Обновить</Button>
        </Space>
      </Card>

      <FilterBuilder
        fields={filterFields}
        lookups={lookups}
        loadDistinct={(field) => api.get(`/offers/_distinct`, { params: { field } }).then(r => r.data.values)}
        value={filters}
        onChange={setFilters}
        logic={logic}
        onLogicChange={setLogic}
        onApply={() => fetchData(1)}
        onReset={() => { setFilters([]); setLogic('AND'); setTimeout(() => fetchData(1), 0) }}
      />

      <StickyTable dataSource={data} columns={columns} loading={loading} rowKey="id"
        pagination={{ ...pagination, showSizeChanger: true, showTotal: (t) => `Всего: ${t}` }}
        onChange={handleTableChange} scroll={{ x: 1800 }} size="small" bordered />

      <Modal title={editRecord ? 'Редактировать оффер' : 'Новый оффер'} open={modalOpen}
        onCancel={() => setModalOpen(false)} onOk={handleSave} width={700} okText="Сохранить" cancelText="Отмена">
        <Form form={form} layout="vertical" size="small">
          <Space direction="vertical" style={{ width: '100%' }} size={0}>
            <Form.Item label="Economic ID" name="economic_id" rules={[{ required: true }]}>
              <InputNumber style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item label="Продукт" name="product_id">
              <Select allowClear>
                {products.map(p => <Select.Option key={p.id} value={p.id}>{p.code} — {p.name}</Select.Option>)}
              </Select>
            </Form.Item>
            <Form.Item label="Название оффера" name="offer_name">
              <Input />
            </Form.Item>
            <Form.Item label="Economic Offer" name="economic_offer">
              <Input />
            </Form.Item>
            <Form.Item label="Оборудование интернет" name="hardware_internet_id">
              <Select allowClear showSearch optionFilterProp="children">
                {hardwareList.map(h => <Select.Option key={h.id} value={h.id}>{h.name}</Select.Option>)}
              </Select>
            </Form.Item>
            <Form.Item label="Тип владения (инт.)" name="hardware_internet_ownership_id">
              <Select allowClear>
                {ownershipTypes.map(o => <Select.Option key={o.id} value={o.id}>{o.name}</Select.Option>)}
              </Select>
            </Form.Item>
            <Form.Item label="Оборудование ТВ" name="hardware_tv_id">
              <Select allowClear showSearch optionFilterProp="children">
                {hardwareList.map(h => <Select.Option key={h.id} value={h.id}>{h.name}</Select.Option>)}
              </Select>
            </Form.Item>
            <Form.Item label="Тип владения (ТВ)" name="hardware_tv_ownership_id">
              <Select allowClear>
                {ownershipTypes.map(o => <Select.Option key={o.id} value={o.id}>{o.name}</Select.Option>)}
              </Select>
            </Form.Item>
            <Form.Item label="Рекламная акция" name="adv_action"><Input /></Form.Item>
            <Space>
              <Form.Item label="Скидка абс." name="internet_tv_discount_abs"><InputNumber /></Form.Item>
              <Form.Item label="Скидка %" name="internet_tv_discount_pct"><InputNumber /></Form.Item>
              <Form.Item label="Период (мес.)" name="internet_tv_discount_period"><InputNumber /></Form.Item>
            </Space>
            <Form.Item label="Сегмент" name="segment_name"><Input /></Form.Item>
            <div style={{ marginTop: 8, marginBottom: 8, fontWeight: 600 }}>Каналы коммуникации:</div>
            <Space wrap>
              {CHANNEL_CODES.map(c => (
                <Form.Item key={c} name={`ch_${c}`} valuePropName="checked" style={{ marginBottom: 4 }}>
                  <Switch checkedChildren={CHANNEL_LABELS[c]} unCheckedChildren={CHANNEL_LABELS[c]} />
                </Form.Item>
              ))}
            </Space>
          </Space>
        </Form>
      </Modal>
    </div>
  )
}
