import React, { useEffect, useState, useCallback, useMemo } from 'react'
import { Table, Button, Input, Space, Modal, Form, InputNumber, message, Typography, Popconfirm, Card } from 'antd'
import { PlusOutlined, EditOutlined, DeleteOutlined, SearchOutlined, ReloadOutlined } from '@ant-design/icons'
import api from '../api'
import FilterBuilder, { toBackendFilters } from '../components/FilterBuilder'
import StickyTable from '../components/StickyTable'

const { Title } = Typography

const HW_FIELD_LABELS = {
  id: 'ID',
  name: 'Название',
  cost_price: 'Себестоимость',
  exchange_rate: 'Курс доллара',
  cost_price_no_vat: 'Себестоимость без НДС',
  price_purchase: 'Продажа с НДС',
  price_installment_6m: 'Рассрочка 6М',
  price_installment_12m: 'Рассрочка 12М',
  price_installment_24m: 'Рассрочка 24М',
  price_installment_35m: 'Рассрочка 35М',
  price_installment_36m: 'Рассрочка 36М',
  price_installment_37m: 'Рассрочка 37М',
  price_installment_38m: 'Рассрочка 38М',
  price_discount_1: 'Продажа со скидкой',
  is_active: 'Активен',
}

export default function HardwarePage() {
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

  useEffect(() => {
    api.get('/hardware/_meta').then(r => setMetaFields(r.data?.fields || [])).catch(() => {})
  }, [])

  const filterFields = useMemo(() => metaFields.map(f => ({
    key: f.key,
    label: HW_FIELD_LABELS[f.key] || f.key,
    type: f.type,
  })), [metaFields])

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
      const res = await api.get('/hardware', { params })
      setData(res.data.data)
      setPagination({ current: res.data.pagination.page, pageSize: 50, total: res.data.pagination.total })
    } catch (err) {
      message.error('Ошибка загрузки')
    } finally {
      setLoading(false)
    }
  }, [search, filters, logic, filterFields])

  useEffect(() => { fetchData() }, [fetchData])

  const openEdit = (record) => {
    setEditRecord(record)
    form.setFieldsValue(record)
    setModalOpen(true)
  }

  const openCreate = () => {
    setEditRecord(null)
    form.resetFields()
    setModalOpen(true)
  }

  const handleSave = async () => {
    try {
      const values = await form.validateFields()
      if (editRecord) {
        await api.put(`/hardware/${editRecord.id}`, values)
        message.success('Обновлено')
      } else {
        await api.post('/hardware', values)
        message.success('Создано')
      }
      setModalOpen(false)
      fetchData(pagination.current)
    } catch (err) {
      if (err.errorFields) return
      message.error(err.response?.data?.error || 'Ошибка')
    }
  }

  const handleDelete = async (id) => {
    try {
      await api.delete(`/hardware/${id}`)
      message.success('Удалено')
      fetchData(pagination.current)
    } catch (err) {
      message.error('Ошибка удаления')
    }
  }

  const priceCol = (title, key) => ({
    title, dataIndex: key, width: 110, align: 'right',
    render: v => v != null ? `${Number(v).toLocaleString('ru-RU')} ₽` : '-',
  })

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 50 },
    { title: 'Название', dataIndex: 'name', width: 260, ellipsis: true },
    priceCol('Себестоим.', 'cost_price_no_vat'),
    priceCol('Продажа', 'price_purchase'),
    priceCol('6М', 'price_installment_6m'),
    priceCol('12М', 'price_installment_12m'),
    priceCol('24М', 'price_installment_24m'),
    priceCol('35М', 'price_installment_35m'),
    priceCol('36М', 'price_installment_36m'),
    priceCol('Скидка', 'price_discount_1'),
    { title: '', width: 80, fixed: 'right',
      render: (_, r) => (
        <Space size={4}>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)} />
          {user.role === 'admin' && (
            <Popconfirm title="Удалить?" onConfirm={() => handleDelete(r.id)}>
              <Button size="small" danger icon={<DeleteOutlined />} />
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ]

  const priceField = (label, name) => (
    <Form.Item label={label} name={name}><InputNumber style={{ width: '100%' }} /></Form.Item>
  )

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Title level={3} style={{ margin: 0 }}>Оборудование</Title>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>Добавить</Button>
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
        loadDistinct={(field) => api.get('/hardware/_distinct', { params: { field } }).then(r => r.data.values)}
        value={filters}
        onChange={setFilters}
        logic={logic}
        onLogicChange={setLogic}
        onApply={() => fetchData(1)}
        onReset={() => { setFilters([]); setLogic('AND'); setTimeout(() => fetchData(1), 0) }}
      />
      <StickyTable dataSource={data} columns={columns} loading={loading} rowKey="id"
        pagination={{ ...pagination, showSizeChanger: true, showTotal: t => `Всего: ${t}` }}
        onChange={p => fetchData(p.current)} scroll={{ x: 1500 }} size="small" bordered />

      <Modal title={editRecord ? 'Редактировать' : 'Новое оборудование'} open={modalOpen}
        onCancel={() => setModalOpen(false)} onOk={handleSave} width={600} okText="Сохранить" cancelText="Отмена">
        <Form form={form} layout="vertical" size="small">
          <Form.Item label="Название" name="name" rules={[{ required: true }]}><Input /></Form.Item>
          {priceField('Себестоимость без НДС', 'cost_price_no_vat')}
          {priceField('Продажа с НДС', 'price_purchase')}
          {priceField('Рассрочка 6М', 'price_installment_6m')}
          {priceField('Рассрочка 12М', 'price_installment_12m')}
          {priceField('Рассрочка 24М', 'price_installment_24m')}
          {priceField('Рассрочка 35М', 'price_installment_35m')}
          {priceField('Рассрочка 36М', 'price_installment_36m')}
          {priceField('Рассрочка 37М', 'price_installment_37m')}
          {priceField('Рассрочка 38М', 'price_installment_38m')}
          {priceField('Продажа со скидкой', 'price_discount_1')}
        </Form>
      </Modal>
    </div>
  )
}
