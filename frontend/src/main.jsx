import React from 'react'
import ReactDOM from 'react-dom/client'
import { ConfigProvider } from 'antd'
import ruRU from 'antd/locale/ru_RU'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <ConfigProvider locale={ruRU} theme={{
    token: {
      colorPrimary: '#1677ff',
      borderRadius: 6,
    },
  }}>
    <App />
  </ConfigProvider>
)
