import React, { useEffect, useState, useCallback } from 'react'
import { Input, Select, Space, Tag, Typography, Card, DatePicker, Button, Modal } from 'antd'
import StickyTable from '../components/StickyTable'
import { SearchOutlined, ReloadOutlined, EyeOutlined } from '@ant-design/icons'
import api from '../api'
import dayjs from 'dayjs'

const { Title, Text } = Typography
const { RangePicker } = DatePicker

const ACTION_COLORS = { INSERT: 'green', UPDATE: 'orange', DELETE: 'red' }
const ACTION_LABELS = { INSERT: 'Создание', UPDATE: 'Изменение', DELETE: 'Удаление' }

const TABLE_OPTIONS = [
  'offers', 'hardware', 'avp_rules', 'vas_data', 'vas_offers', 'vas_list',
  'multioffers', 'offer_restrictions', 'product_offer', 'product_channel',
  'contact_policy', 'packet_changes', 'offers_external',
]

export default function AuditPage() {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [pagination, setPagination] = useState({ current: 1, pageSize: 30, total: 0 })
  const [filters, setFilters] = useState({ table_name: '', action: '', username: '', dates: null })
  const [detailModal, setDetailModal] = useState(null)

  const fetchData = useCallback(async (page = 1) => {
    setLoading(true)
    try {
      const params = { page, limit: 30 }
      if (filters.table_name) params.table_name = filters.table_name
      if (filters.action) params.action = filters.action
      if (filters.username) params.username = filters.username
      if (filters.dates && filters.dates[0]) {
        params.date_from = filters.dates[0].startOf('day').toISOString()
        params.date_to = filters.dates[1].endOf('day').toISOString()
      }
      const res = await api.get('/audit', { params })
      setData(res.data.data)
      setPagination({ current: res.data.pagination.page, pageSize: 30, total: res.data.pagination.total })
    } catch {
      // silent
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => { fetchData() }, [fetchData])

  const columns = [
    { title: 'Дата', dataIndex: 'created_at', width: 170,
      render: v => v ? dayjs(v).format('DD.MM.YYYY HH:mm:ss') : '-' },
    { title: 'Пользователь', dataIndex: 'username', width: 130 },
    { title: 'Таблица', dataIndex: 'table_name', width: 160,
      render: v => <Tag>{v}</Tag> },
    { title: 'Действие', dataIndex: 'action', width: 110,
      render: v => <Tag color={ACTION_COLORS[v]}>{ACTION_LABELS[v] || v}</Tag> },
    { title: 'ID записи', dataIndex: 'record_id', width: 90 },
    { title: 'Изменённые поля', dataIndex: 'changed_fields', width: 250, ellipsis: true,
      render: v => v ? v.join(', ') : '-' },
    { title: 'IP', dataIndex: 'ip_address', width: 130 },
    { title: '', width: 50,
      render: (_, record) => (
        <Button size="small" icon={<EyeOutlined />} onClick={() => setDetailModal(record)} />
      ),
    },
  ]

  const renderJsonDiff = (old_values, new_values) => {
    if (!old_values && !new_values) return <Text type="secondary">Нет данных</Text>

    if (!old_values) {
      return (
        <div>
          <Text strong style={{ color: 'green' }}>Новые значения:</Text>
          <pre style={{ fontSize: 12, maxHeight: 400, overflow: 'auto', background: '#f6ffed', padding: 12, borderRadius: 6, marginTop: 8 }}>
            {JSON.stringify(new_values, null, 2)}
          </pre>
        </div>
      )
    }

    if (!new_values) {
      return (
        <div>
          <Text strong style={{ color: 'red' }}>Удалённые значения:</Text>
          <pre style={{ fontSize: 12, maxHeight: 400, overflow: 'auto', background: '#fff2f0', padding: 12, borderRadius: 6, marginTop: 8 }}>
            {JSON.stringify(old_values, null, 2)}
          </pre>
        </div>
      )
    }

    const allKeys = [...new Set([...Object.keys(old_values), ...Object.keys(new_values)])]
    const changed = allKeys.filter(k => JSON.stringify(old_values[k]) !== JSON.stringify(new_values[k]))

    return (
      <div>
        {changed.length > 0 ? (
          <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#fafafa' }}>
                <th style={{ padding: '6px 8px', border: '1px solid #f0f0f0', textAlign: 'left' }}>Поле</th>
                <th style={{ padding: '6px 8px', border: '1px solid #f0f0f0', textAlign: 'left' }}>Было</th>
                <th style={{ padding: '6px 8px', border: '1px solid #f0f0f0', textAlign: 'left' }}>Стало</th>
              </tr>
            </thead>
            <tbody>
              {changed.map(key => (
                <tr key={key}>
                  <td style={{ padding: '4px 8px', border: '1px solid #f0f0f0', fontWeight: 600 }}>{key}</td>
                  <td style={{ padding: '4px 8px', border: '1px solid #f0f0f0', background: '#fff2f0', wordBreak: 'break-all' }}>
                    {JSON.stringify(old_values[key])}
                  </td>
                  <td style={{ padding: '4px 8px', border: '1px solid #f0f0f0', background: '#f6ffed', wordBreak: 'break-all' }}>
                    {JSON.stringify(new_values[key])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Text type="secondary">Изменений не обнаружено</Text>
        )}
      </div>
    )
  }

  return (
    <div>
      <div className="page-header">
        <Title level={3} style={{ margin: 0 }}>Лог изменений</Title>
      </div>
      <Card size="small" style={{ marginBottom: 16 }}>
        <Space wrap>
          <Select placeholder="Таблица" value={filters.table_name || undefined} allowClear
            onChange={v => setFilters(f => ({ ...f, table_name: v || '' }))} style={{ width: 180 }}>
            {TABLE_OPTIONS.map(t => <Select.Option key={t} value={t}>{t}</Select.Option>)}
          </Select>
          <Select placeholder="Действие" value={filters.action || undefined} allowClear
            onChange={v => setFilters(f => ({ ...f, action: v || '' }))} style={{ width: 140 }}>
            <Select.Option value="INSERT">Создание</Select.Option>
            <Select.Option value="UPDATE">Изменение</Select.Option>
            <Select.Option value="DELETE">Удаление</Select.Option>
          </Select>
          <Input placeholder="Пользователь" prefix={<SearchOutlined />}
            value={filters.username} onChange={e => setFilters(f => ({ ...f, username: e.target.value }))}
            style={{ width: 160 }} allowClear />
          <RangePicker value={filters.dates}
            onChange={dates => setFilters(f => ({ ...f, dates }))} />
          <Button icon={<ReloadOutlined />} onClick={() => fetchData(1)}>Обновить</Button>
        </Space>
      </Card>
      <StickyTable dataSource={data} columns={columns} loading={loading} rowKey="id"
        pagination={{ ...pagination, showTotal: t => `Всего: ${t}` }}
        onChange={p => fetchData(p.current)} scroll={{ x: 1100 }} size="small" bordered />

      <Modal title="Детали изменения" open={!!detailModal} onCancel={() => setDetailModal(null)}
        footer={null} width={700}>
        {detailModal && (
          <Space direction="vertical" style={{ width: '100%' }} size="middle">
            <Space wrap>
              <Tag color={ACTION_COLORS[detailModal.action]}>{ACTION_LABELS[detailModal.action]}</Tag>
              <Text>Таблица: <Text strong>{detailModal.table_name}</Text></Text>
              <Text>ID: <Text strong>{detailModal.record_id}</Text></Text>
              <Text>Пользователь: <Text strong>{detailModal.username}</Text></Text>
              <Text>{dayjs(detailModal.created_at).format('DD.MM.YYYY HH:mm:ss')}</Text>
            </Space>
            {renderJsonDiff(detailModal.old_values, detailModal.new_values)}
          </Space>
        )}
      </Modal>
    </div>
  )
}
