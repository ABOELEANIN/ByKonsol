import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ShipmentTable } from '@/features/shipments/list'

const shown = (shipments: Parameters<typeof ShipmentTable>[0]['shipments']) =>
  renderToStaticMarkup(createElement(ShipmentTable, { shipments }))

describe('the list of shipments', () => {
  it('no answer is not shown as "no shipments"', () => {
    expect(shown(null)).toContain('role="alert"')
    expect(shown(null)).not.toContain('NO SHIPMENTS FOUND')
    expect(shown([])).toContain('NO SHIPMENTS FOUND')
    expect(shown([])).not.toContain('role="alert"')
  })
})
