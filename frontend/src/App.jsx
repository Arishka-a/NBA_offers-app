import React, { useState, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { Layout, Menu, Button, Avatar, Dropdown, Space } from 'antd'
import {
  DashboardOutlined, ShoppingOutlined, ToolOutlined, ApiOutlined,
  SafetyOutlined, HistoryOutlined, LogoutOutlined, UserOutlined,
  AppstoreOutlined, BranchesOutlined, StopOutlined, SwapOutlined,
  TeamOutlined, SettingOutlined, CloudUploadOutlined,
} from '@ant-design/icons'
import LoginPage from './pages/LoginPage'
import DashboardPage from './pages/DashboardPage'
import OffersPage from './pages/OffersPage'
import HardwarePage from './pages/HardwarePage'
import CrudPage from './pages/CrudPage'
import AuditPage from './pages/AuditPage'
import OracleExportPage from './pages/OracleExportPage'

const { Header, Sider, Content } = Layout

function AppLayout() {
  const [collapsed, setCollapsed] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const user = JSON.parse(localStorage.getItem('nba_user') || '{}')

  const handleLogout = () => {
    localStorage.removeItem('nba_token')
    localStorage.removeItem('nba_user')
    navigate('/login')
  }

  const menuItems = [
    { key: '/', icon: <DashboardOutlined />, label: 'Дашборд' },
    { key: '/offers', icon: <ShoppingOutlined />, label: 'Офферы' },
    { key: '/hardware', icon: <ToolOutlined />, label: 'Оборудование' },
    {
      key: 'vas-group', icon: <AppstoreOutlined />, label: 'VAS',
      children: [
        { key: '/vas-data', label: 'Справочник VAS' },
        { key: '/vas-offers', label: 'Офферы VAS' },
        { key: '/vas-list', label: 'Список VAS' },
      ],
    },
    { key: '/avp-rules', icon: <ApiOutlined />, label: 'Правила AVP' },
    { key: '/restrictions', icon: <StopOutlined />, label: 'Ограничения' },
    {
      key: 'refs-group', icon: <BranchesOutlined />, label: 'Справочники',
      children: [
        { key: '/product-offer', label: 'Продукт-Оффер' },
        { key: '/product-channel', label: 'Продукт-Канал' },
        { key: '/contact-policy', label: 'Контактная политика' },
        { key: '/packet-changes', label: 'Пакетные изменения' },
        { key: '/multioffers', label: 'Мультиофферы' },
        { key: '/offers-external', label: 'Офферы вне НБА' },
      ],
    },
    { key: '/audit', icon: <HistoryOutlined />, label: 'Лог изменений' },
    ...(user.role === 'admin'
      ? [{ key: '/oracle-export', icon: <CloudUploadOutlined />, label: 'Экспорт в Oracle' }]
      : []),
  ]

  const userMenu = {
    items: [
      { key: 'role', label: `Роль: ${user.role}`, disabled: true },
      { type: 'divider' },
      { key: 'logout', icon: <LogoutOutlined />, label: 'Выйти', onClick: handleLogout },
    ],
  }

  return (
    <Layout className="site-layout">
      <Sider collapsible collapsed={collapsed} onCollapse={setCollapsed} width={240}
        style={{ overflow: 'auto', height: '100vh', position: 'fixed', left: 0, top: 0, bottom: 0, zIndex: 10 }}>
        <div className="logo">{collapsed ? 'N' : <>NBA <span>Offers</span></>}</div>
        <Menu theme="dark" mode="inline" selectedKeys={[location.pathname]}
          items={menuItems} onClick={({ key }) => navigate(key)} />
      </Sider>
      <Layout style={{ marginLeft: collapsed ? 80 : 240, transition: 'margin-left 0.2s' }}>
        <Header className="app-header" style={{ background: '#fff', padding: '0 24px', display: 'flex', justifyContent: 'flex-end', alignItems: 'center', borderBottom: '1px solid #f0f0f0' }}>
          <Dropdown menu={userMenu} placement="bottomRight">
            <Space style={{ cursor: 'pointer' }}>
              <Avatar icon={<UserOutlined />} style={{ background: '#1677ff' }} />
              <span>{user.full_name || user.username}</span>
            </Space>
          </Dropdown>
        </Header>
        <Content className="content-wrapper">
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/offers" element={<OffersPage />} />
            <Route path="/hardware" element={<HardwarePage />} />
            <Route path="/vas-data" element={<CrudPage title="Справочник VAS" endpoint="/vas-data"
              columns={[
                { title: 'ID', dataIndex: 'id', width: 60 },
                { title: 'Тип VAS', dataIndex: 'vas_type', editable: true },
                { title: 'Наименование', dataIndex: 'name', editable: true },
                { title: 'Себестоимость без НДС', dataIndex: 'cost_no_vat', editable: true },
              ]} />} />
            <Route path="/vas-offers" element={<CrudPage title="Офферы VAS" endpoint="/vas-offers"
              columns={[
                { title: 'VAS ID', dataIndex: 'vas_id', width: 70 },
                { title: 'TMK', dataIndex: 'actual_tmk', width: 60 },
                { title: 'Online', dataIndex: 'actual_online', width: 70 },
                { title: 'AVP Оффер', dataIndex: 'avp_offer', editable: true },
                { title: 'Название', dataIndex: 'vas_name', editable: true },
                { title: 'Сервисы', dataIndex: 'vas_d_services', editable: true, ellipsis: true },
                { title: 'Акция', dataIndex: 'adv_action', editable: true, ellipsis: true },
                { title: 'АП с НДС', dataIndex: 'ap_with_nds', editable: true },
                { title: 'Trial (дней)', dataIndex: 'trial_days', editable: true },
              ]} />} />
            <Route path="/vas-list" element={<CrudPage title="Список VAS" endpoint="/vas-list"
              columns={[
                { title: 'ID', dataIndex: 'id', width: 60 },
                { title: 'Название', dataIndex: 'vas_name', editable: true },
                { title: 'Тип', dataIndex: 'vas_type_name', editable: true },
                { title: 'Сервис', dataIndex: 'service_name', editable: true, ellipsis: true },
                { title: 'Цена базовая', dataIndex: 'price_base_vas', editable: true },
                { title: 'Standalone', dataIndex: 'vas_cost_standalone', editable: true },
                { title: 'В пакете', dataIndex: 'vas_cost_package', editable: true },
              ]} />} />
            <Route path="/avp-rules" element={<CrudPage title="Правила доступности (AVP)" endpoint="/avp-rules"
              columns={[
                { title: 'ID', dataIndex: 'id', width: 60 },
                { title: 'Поле', dataIndex: 'field_name', editable: true, width: 250 },
                { title: 'SQL условие', dataIndex: 'sql_condition', editable: true, ellipsis: true },
                { title: 'Актуально', dataIndex: 'is_actual', editable: true, width: 100 },
              ]} />} />
            <Route path="/restrictions" element={<CrudPage title="Ограничения по офферам" endpoint="/restrictions"
              columns={[
                { title: 'ID', dataIndex: 'id', width: 60 },
                { title: 'Продукт', dataIndex: 'product_name', editable: true },
                { title: 'Оффер', dataIndex: 'offer_name', editable: true },
                { title: 'Условия', dataIndex: 'offer_conditions', editable: true, ellipsis: true },
                { title: 'Ограничения', dataIndex: 'restrictions', editable: true, ellipsis: true },
              ]} />} />
            <Route path="/product-offer" element={<CrudPage title="Продукт-Оффер" endpoint="/product-offer"
              columns={[
                { title: 'ID', dataIndex: 'id', width: 60 },
                { title: 'Продукт', dataIndex: 'product_code', editable: true },
                { title: 'Оффер', dataIndex: 'offer_code', editable: true },
                { title: 'Актуально', dataIndex: 'is_actual', editable: true },
              ]} />} />
            <Route path="/product-channel" element={<CrudPage title="Продукт-Канал" endpoint="/product-channel"
              columns={[
                { title: 'Продукт', dataIndex: 'product_code', editable: true },
                { title: 'SMS', dataIndex: 'sms' }, { title: 'Phone', dataIndex: 'phone' },
                { title: 'Viber', dataIndex: 'viber' }, { title: 'Email', dataIndex: 'email' },
                { title: 'LM', dataIndex: 'lm' }, { title: 'Movix', dataIndex: 'movix' },
                { title: 'My Дом.ru', dataIndex: 'my_domru' },
              ]} />} />
            <Route path="/contact-policy" element={<CrudPage title="Контактная политика" endpoint="/contact-policy"
              columns={[
                { title: 'ID', dataIndex: 'id', width: 60 },
                { title: 'ПП', dataIndex: 'pp', editable: true, ellipsis: true },
                { title: 'Категория', dataIndex: 'category', editable: true },
                { title: 'Продукты', dataIndex: 'products_list', editable: true, ellipsis: true },
              ]} />} />
            <Route path="/packet-changes" element={<CrudPage title="Пакетные изменения" endpoint="/packet-changes"
              columns={[
                { title: 'ID', dataIndex: 'id', width: 60 },
                { title: 'Economic Offer', dataIndex: 'economic_offer', editable: true },
                { title: 'Интернет', dataIndex: 'internet', editable: true },
                { title: 'Инт+ИКТВ', dataIndex: 'internet_iktv', editable: true },
                { title: 'Инт+КТВ', dataIndex: 'internet_ktv', editable: true },
                { title: 'Остальное', dataIndex: 'other', editable: true },
              ]} />} />
            <Route path="/multioffers" element={<CrudPage title="Мультиофферы" endpoint="/multioffers"
              columns={[
                { title: 'ID', dataIndex: 'id', width: 60 },
                { title: 'Название', dataIndex: 'offer_name', editable: true },
                { title: 'Economic IDs', dataIndex: 'base_econ_id_list', editable: true },
                { title: 'VAS IDs', dataIndex: 'vas_id_list', editable: true },
                { title: 'Комментарий', dataIndex: 'comments', editable: true },
              ]} />} />
            <Route path="/offers-external" element={<CrudPage title="Офферы вне НБА" endpoint="/offers-external"
              columns={[
                { title: 'Econ ID', dataIndex: 'economic_id', width: 80 },
                { title: 'Продукт', dataIndex: 'product_code', editable: true },
                { title: 'Оффер', dataIndex: 'offer_name', editable: true },
                { title: 'Economic Offer', dataIndex: 'economic_offer', editable: true, ellipsis: true },
                { title: 'Phone', dataIndex: 'actual_phone' },
                { title: 'Push', dataIndex: 'actual_push' },
                { title: 'Mail', dataIndex: 'actual_mail' },
              ]} />} />
            <Route path="/audit" element={<AuditPage />} />
            <Route path="/oracle-export" element={<OracleExportPage />} />
          </Routes>
        </Content>
      </Layout>
    </Layout>
  )
}

function PrivateRoute({ children }) {
  const token = localStorage.getItem('nba_token')
  return token ? children : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/*" element={<PrivateRoute><AppLayout /></PrivateRoute>} />
      </Routes>
    </BrowserRouter>
  )
}
