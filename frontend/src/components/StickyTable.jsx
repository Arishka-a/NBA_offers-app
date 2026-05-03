import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Table } from 'antd'

// Drop-in replacement for antd's Table that adds:
//  1) a STICKY duplicate horizontal scrollbar above the table — pinned just
//     below .page-header, synced with the table's own bottom scrollbar;
//  2) AntD `sticky` table header offset under that scrollbar so when scrolling
//     long pages the chrome stays glued: page header → top scrollbar → column
//     names. Override `stickyOffset` if your page chrome differs.
//
// Top scrollbar uses `visibility: hidden` (not `display: none`) when the
// table fits — this keeps the layout offset stable so the table column
// header doesn't jump.

export default function StickyTable({ stickyOffset = 148, ...tableProps }) {
  const wrapRef = useRef(null)
  const topRef = useRef(null)
  const [scrollWidth, setScrollWidth] = useState(0)
  const [overflow, setOverflow] = useState(false)

  // Find the inner scroll container exposed by antd's Table.
  const findBody = () => {
    if (!wrapRef.current) return null
    return wrapRef.current.querySelector('.ant-table-body')
        || wrapRef.current.querySelector('.ant-table-content')
        || null
  }

  useLayoutEffect(() => {
    const body = findBody()
    if (!body || !topRef.current) return

    const update = () => {
      setScrollWidth(body.scrollWidth)
      setOverflow(body.scrollWidth > body.clientWidth + 1)
    }
    update()

    let syncing = false
    const onTop = () => {
      if (syncing) return
      syncing = true
      body.scrollLeft = topRef.current.scrollLeft
      requestAnimationFrame(() => { syncing = false })
    }
    const onBody = () => {
      if (syncing) return
      syncing = true
      if (topRef.current) topRef.current.scrollLeft = body.scrollLeft
      requestAnimationFrame(() => { syncing = false })
    }
    topRef.current.addEventListener('scroll', onTop)
    body.addEventListener('scroll', onBody)

    const ro = new ResizeObserver(update)
    ro.observe(body)
    if (body.firstElementChild) ro.observe(body.firstElementChild)

    return () => {
      topRef.current?.removeEventListener('scroll', onTop)
      body.removeEventListener('scroll', onBody)
      ro.disconnect()
    }
  }, [tableProps.dataSource, tableProps.columns])

  return (
    <div ref={wrapRef}>
      <div
        ref={topRef}
        className="sticky-table-top-scroll"
        style={{ visibility: overflow ? 'visible' : 'hidden' }}
      >
        <div style={{ width: scrollWidth }} />
      </div>
      <Table
        {...tableProps}
        sticky={{ offsetHeader: stickyOffset, offsetScroll: 0 }}
      />
    </div>
  )
}
