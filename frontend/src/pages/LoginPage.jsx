import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Form, Input, Button, Card, Typography, message, Space } from 'antd'
import { UserOutlined, LockOutlined } from '@ant-design/icons'
import api from '../api'

const { Title, Text } = Typography

export default function LoginPage() {
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  const onFinish = async (values) => {
    setLoading(true)
    try {
      const res = await api.post('/auth/login', values)
      localStorage.setItem('nba_token', res.data.token)
      localStorage.setItem('nba_user', JSON.stringify(res.data.user))
      message.success('Добро пожаловать!')
      navigate('/')
    } catch (err) {
      message.error(err.response?.data?.error || 'Ошибка авторизации')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg, #001529 0%, #003a8c 100%)' }}>
      <Card style={{ width: 400, borderRadius: 12, boxShadow: '0 8px 40px rgba(0,0,0,0.3)' }}>
        <Space direction="vertical" size="large" style={{ width: '100%', textAlign: 'center' }}>
          <div>
            <Title level={2} style={{ margin: 0 }}>NBA <span style={{ color: '#1677ff' }}>Offers</span></Title>
            <Text type="secondary">Система управления офферами</Text>
          </div>
          <Form onFinish={onFinish} size="large" style={{ textAlign: 'left' }}>
            <Form.Item name="username" rules={[{ required: true, message: 'Введите логин' }]}>
              <Input prefix={<UserOutlined />} placeholder="Логин" />
            </Form.Item>
            <Form.Item name="password" rules={[{ required: true, message: 'Введите пароль' }]}>
              <Input.Password prefix={<LockOutlined />} placeholder="Пароль" />
            </Form.Item>
            <Form.Item>
              <Button type="primary" htmlType="submit" loading={loading} block>Войти</Button>
            </Form.Item>
          </Form>
          <Text type="secondary" style={{ fontSize: 12 }}>admin / admin123</Text>
        </Space>
      </Card>
    </div>
  )
}
