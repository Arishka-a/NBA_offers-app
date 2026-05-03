import React, { useEffect, useState } from 'react'
import { Card, Row, Col, Statistic, Table, Tag, Spin, Typography } from 'antd'
import { ShoppingOutlined, ToolOutlined, AppstoreOutlined, StopOutlined } from '@ant-design/icons'
import api from '../api'

const { Title } = Typography

export default function DashboardPage() {
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get('/stats').then(r => setStats(r.data)).finally(() => setLoading(false))
  }, [])

  if (loading) return <Spin size="large" style={{ display: 'block', margin: '100px auto' }} />
  if (!stats) return null

  const channelColumns = [
    { title: 'Канал', dataIndex: 'channel_code', key: 'channel_code' },
    { title: 'Активных', dataIndex: 'active_count', key: 'active_count',
      render: v => <Tag color="green">{v}</Tag> },
    { title: 'Всего', dataIndex: 'total_count', key: 'total_count' },
  ]

  const productColumns = [
    { title: 'Продукт', dataIndex: 'code', key: 'code' },
    { title: 'Название', dataIndex: 'name', key: 'name' },
    { title: 'Офферов', dataIndex: 'count', key: 'count',
      render: v => <Tag color="blue">{v}</Tag> },
  ]

  const changeColumns = [
    { title: 'Таблица', dataIndex: 'table_name', key: 'table_name' },
    { title: 'Действие', dataIndex: 'action', key: 'action',
      render: v => <Tag color={v === 'INSERT' ? 'green' : v === 'UPDATE' ? 'orange' : 'red'}>{v}</Tag> },
    { title: 'Пользователь', dataIndex: 'username', key: 'username' },
    { title: 'ID записи', dataIndex: 'record_id', key: 'record_id' },
    { title: 'Дата', dataIndex: 'created_at', key: 'created_at',
      render: v => v ? new Date(v).toLocaleString('ru-RU') : '-' },
  ]

  return (
    <div>
      <div className="page-header">
        <Title level={3} style={{ margin: 0 }}>Дашборд</Title>
      </div>
      <Row gutter={[16, 16]}>
        <Col xs={12} sm={6}>
          <Card><Statistic title="Офферы" value={stats.total_offers} prefix={<ShoppingOutlined />} /></Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card><Statistic title="Оборудование" value={stats.total_hardware} prefix={<ToolOutlined />} /></Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card><Statistic title="VAS офферы" value={stats.total_vas} prefix={<AppstoreOutlined />} /></Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card><Statistic title="Ограничения" value={stats.total_restrictions} prefix={<StopOutlined />} /></Card>
        </Col>
      </Row>
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} md={12}>
          <Card title="Активность по каналам" size="small">
            <Table dataSource={stats.active_by_channel} columns={channelColumns}
              pagination={false} size="small" rowKey="channel_code" />
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card title="Офферы по продуктам" size="small">
            <Table dataSource={stats.by_product} columns={productColumns}
              pagination={false} size="small" rowKey="code" />
          </Card>
        </Col>
      </Row>
      <Row style={{ marginTop: 16 }}>
        <Col span={24}>
          <Card title="Последние изменения" size="small">
            <Table dataSource={stats.recent_changes} columns={changeColumns}
              pagination={false} size="small" rowKey={(r, i) => i} />
          </Card>
        </Col>
      </Row>
    </div>
  )
}
