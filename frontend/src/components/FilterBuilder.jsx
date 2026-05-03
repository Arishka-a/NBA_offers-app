import React, { useState, useRef } from 'react'
import { Button, Card, AutoComplete, InputNumber, Select, Space, Radio, Tag, Checkbox } from 'antd'
import { PlusOutlined, CloseOutlined, FilterOutlined, ReloadOutlined } from '@ant-design/icons'

const NUMBER_OPS = [
  { value: 'eq',      label: '=' },
  { value: 'neq',     label: '≠' },
  { value: 'gt',      label: '>' },
  { value: 'gte',     label: '≥' },
  { value: 'lt',      label: '<' },
  { value: 'lte',     label: '≤' },
  { value: 'between', label: 'между' },
]

function isPrimaryIdField(field) {
  return field?.key === 'id'
}

function NumberValue({ field, value, op = 'eq', onValueChange, onOpChange }) {
  if (isPrimaryIdField(field)) {
    return (
      <InputNumber value={value} onChange={onValueChange}
        placeholder="значение" style={{ width: 220 }} />
    )
  }
  if (op === 'between') {
    const [a, b] = Array.isArray(value) ? value : [null, null]
    return (
      <>
        <Select value={op} onChange={onOpChange} options={NUMBER_OPS} style={{ width: 95 }} />
        <InputNumber placeholder="от" value={a}
          onChange={v => onValueChange([v, b])} style={{ width: 110 }} />
        <InputNumber placeholder="до" value={b}
          onChange={v => onValueChange([a, v])} style={{ width: 110 }} />
      </>
    )
  }
  return (
    <>
      <Select value={op} onChange={onOpChange} options={NUMBER_OPS} style={{ width: 95 }} />
      <InputNumber value={value} onChange={onValueChange}
        placeholder="значение" style={{ width: 200 }} />
    </>
  )
}

function StringValue({ field, value, exact, onValueChange, onExactChange, loadDistinct }) {
  const [options, setOptions] = useState([])
  const [loading, setLoading] = useState(false)
  const cacheKey = useRef(null)

  const ensureLoaded = async () => {
    if (!loadDistinct) return
    if (cacheKey.current === field.key) return
    setLoading(true)
    try {
      const values = await loadDistinct(field.key)
      const list = Array.isArray(values) ? values : []
      setOptions(list.map(v => ({ value: String(v), label: String(v) })))
      cacheKey.current = field.key
    } catch {
      setOptions([])
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <AutoComplete
        value={value || ''}
        onChange={onValueChange}
        onFocus={ensureLoaded}
        onDropdownVisibleChange={(open) => { if (open) ensureLoaded() }}
        options={options}
        filterOption={(input, opt) =>
          String(opt?.label ?? '').toLowerCase().includes(String(input || '').toLowerCase())
        }
        placeholder="значение"
        style={{ width: 260 }}
        allowClear
        notFoundContent={loading ? 'загрузка...' : null}
      />
      <Checkbox
        checked={!!exact}
        onChange={e => onExactChange?.(e.target.checked)}
        title="Сравнивать целиком, без поиска подстроки"
      >
        точное
      </Checkbox>
    </>
  )
}

function FilterValue({ field, filter, lookups, loadDistinct, onChange }) {
  if (!field) return null
  const items = (field.lookup && lookups?.[field.lookup]) || []

  switch (field.type) {
    case 'number':
      return (
        <NumberValue
          field={field}
          value={filter.value}
          op={filter.op || 'eq'}
          onValueChange={v => onChange({ ...filter, value: v })}
          onOpChange={newOp => {
            let nextValue = filter.value
            if (newOp === 'between' && !Array.isArray(filter.value)) nextValue = [null, null]
            if (newOp !== 'between' && Array.isArray(filter.value)) nextValue = undefined
            onChange({ ...filter, op: newOp, value: nextValue })
          }}
        />
      )
    case 'boolean':
    case 'boolean_virtual':
      return (
        <Select
          style={{ width: 140 }}
          placeholder="да / нет"
          value={filter.value}
          onChange={v => onChange({ ...filter, value: v })}
          allowClear
          options={[
            { value: true,  label: 'да'  },
            { value: false, label: 'нет' },
          ]}
        />
      )
    case 'select':
      return (
        <Select
          mode="multiple"
          showSearch optionFilterProp="label"
          style={{ minWidth: 240, maxWidth: 420 }}
          placeholder="одно или несколько значений"
          value={filter.value}
          onChange={v => onChange({ ...filter, value: v })}
          options={items}
          allowClear
        />
      )
    case 'channel_select':
      return (
        <Select
          showSearch optionFilterProp="label"
          style={{ minWidth: 200 }}
          placeholder="канал"
          value={filter.value}
          onChange={v => onChange({ ...filter, value: v })}
          options={items}
          allowClear
        />
      )
    case 'string':
    default:
      return (
        <StringValue
          field={field}
          value={filter.value}
          exact={filter.exact}
          onValueChange={v => onChange({ ...filter, value: v })}
          onExactChange={ex => onChange({ ...filter, exact: ex })}
          loadDistinct={loadDistinct}
        />
      )
  }
}

function FilterRow({ index, filter, fields, lookups, loadDistinct, onChange, onRemove }) {
  const field = fields.find(f => f.key === filter.field)

  const handleFieldChange = (key) => {
    onChange({ id: filter.id, field: key, value: undefined })
  }

  return (
    <Space wrap style={{ width: '100%', marginBottom: 8 }}>
      <Tag color="blue" style={{ minWidth: 28, textAlign: 'center' }}>{index + 1}</Tag>
      <Select
        showSearch optionFilterProp="label"
        placeholder="поле"
        style={{ width: 260 }}
        value={filter.field}
        onChange={handleFieldChange}
        options={fields.map(f => ({ value: f.key, label: f.label }))}
      />
      {field && (
        <FilterValue
          field={field}
          filter={filter}
          lookups={lookups}
          loadDistinct={loadDistinct}
          onChange={onChange}
        />
      )}
      <Button type="text" size="small" danger icon={<CloseOutlined />} onClick={onRemove} />
    </Space>
  )
}

export default function FilterBuilder({
  fields = [],
  lookups = {},
  loadDistinct,
  value = [],
  onChange,
  logic = 'AND',
  onLogicChange,
  onApply,
  onReset,
}) {
  const addRow = () => {
    const first = fields[0]
    if (!first) return
    onChange([
      ...value,
      { id: Date.now() + Math.random(), field: first.key, value: undefined },
    ])
  }

  const updateRow = (idx, next) => {
    const arr = value.slice()
    arr[idx] = next
    onChange(arr)
  }

  const removeRow = (idx) => {
    onChange(value.filter((_, i) => i !== idx))
  }

  return (
    <Card size="small" style={{ marginBottom: 16 }}>
      {value.length > 1 && (
        <div style={{ marginBottom: 8 }}>
          <Space>
            <span style={{ color: '#888' }}>Совпадение:</span>
            <Radio.Group
              size="small"
              value={logic}
              onChange={e => onLogicChange?.(e.target.value)}
              optionType="button"
              options={[
                { value: 'AND', label: 'все условия (И)' },
                { value: 'OR',  label: 'любое условие (ИЛИ)' },
              ]}
            />
          </Space>
        </div>
      )}

      {value.map((f, i) => (
        <FilterRow
          key={f.id}
          index={i}
          filter={f}
          fields={fields}
          lookups={lookups}
          loadDistinct={loadDistinct}
          onChange={(next) => updateRow(i, next)}
          onRemove={() => removeRow(i)}
        />
      ))}

      <Space>
        <Button icon={<PlusOutlined />} onClick={addRow} disabled={fields.length === 0}>
          Добавить фильтр
        </Button>
        <Button type="primary" icon={<FilterOutlined />} onClick={onApply}>
          Применить
        </Button>
        {value.length > 0 && (
          <Button icon={<ReloadOutlined />} onClick={onReset}>Сбросить</Button>
        )}
      </Space>
    </Card>
  )
}

/**
 * Convert UI filters [{field, value, exact?}] → backend filters [{field, operator, value}].
 * Operator is auto-picked from field type. Skips rows with empty value.
 */
export function toBackendFilters(filters, fields) {
  const result = []
  for (const f of filters) {
    if (!f || !f.field) continue
    const meta = fields.find(x => x.key === f.field)
    if (!meta) continue
    const v = f.value

    switch (meta.type) {
      case 'boolean':
      case 'boolean_virtual':
        if (v === true)  result.push({ field: f.field, operator: 'is_true' })
        else if (v === false) result.push({ field: f.field, operator: 'is_false' })
        break
      case 'select':
        if (Array.isArray(v) && v.length > 0) {
          result.push({ field: f.field, operator: 'in', value: v })
        }
        break
      case 'channel_select':
        if (v !== undefined && v !== null && v !== '') {
          result.push({ field: f.field, operator: 'eq', value: v })
        }
        break
      case 'number': {
        const op = f.op || 'eq'
        if (op === 'between') {
          if (Array.isArray(v) && v.length === 2 && v[0] != null && v[1] != null) {
            result.push({ field: f.field, operator: 'between', value: v })
          }
        } else if (v !== undefined && v !== null && v !== '') {
          result.push({ field: f.field, operator: op, value: v })
        }
        break
      }
      case 'string':
      default:
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          const op = f.exact ? 'equals' : 'contains'
          result.push({ field: f.field, operator: op, value: v })
        }
        break
    }
  }
  return result
}
