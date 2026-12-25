// @vitest-environment jsdom
// The sample workspace of the start page, as a visitor tries it out.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Workspace } from '@/components/landing/workspace/Workspace'
import { partOf } from './support/part'

let page: Awaited<ReturnType<typeof partOf>>
const toDesk = vi.fn()
beforeEach(async () => {
  toDesk.mockClear()
  Element.prototype.scrollIntoView = toDesk
  page = await partOf(Workspace, {})
})
afterEach(() => page.leave())

const hint = () => page.at.querySelector('[role=status]')?.textContent
const names = () => [...page.at.querySelectorAll('.entry b')].map(b => b.textContent)
/** The box under this label; with several of the same label the one at this place */
const box = (label: string, nth = 0) =>
  [...page.at.querySelectorAll('label')]
    .filter(l => l.firstChild?.textContent === label)
    [nth].querySelector<HTMLInputElement>('input,select,textarea')!
async function fill(label: string, value: string, nth = 0) {
  const at = box(label, nth)
  at.setAttribute('data-now', '')
  await page.type(value, '[data-now]')
  at.removeAttribute('data-now')
}

describe('the steps of the sample shipment', () => {
  it('are added at the end, and never twice under one name', async () => {
    await fill('New step', ' ')
    await page.press('Add step')
    expect(hint()).toBe('Enter a name to continue.')
    await fill('New step', 'receive GOODS')
    await page.press('Add step')
    expect(hint()).toBe('Choose a unique step name.')
    expect(names()).toHaveLength(4)
    await fill('New step', 'Pay the invoice')
    await fill('Assign to', 'OMAR')
    await page.press('Add step')
    expect(names()[4]).toBe('Pay the invoice')
    expect(page.text()).toContain('Omar · Finance · To do')
    expect(page.text()).toContain('1 of 5 done')
    expect(box('New step').value).toBe('')
  })

  it('are renamed, moved and removed', async () => {
    await page.press('Edit')
    await fill('Step name', 'Receive goods')
    await page.press('Save')
    expect(hint()).toBe('Choose a unique step name.')
    await fill('Step name', 'Check packing list')
    await page.press('Save')
    expect(names()[0]).toBe('Check packing list')
    await page.press('Edit')
    await page.press('Cancel')
    await page.press('Move later · Check packing list')
    expect(names().slice(0, 2)).toEqual(['Confirm vessel arrival', 'Check packing list'])
    await page.press('Move earlier · Check packing list')
    expect(names()[0]).toBe('Check packing list')
    await page.press('Remove')
    expect(names()).not.toContain('Check packing list')
    expect(page.text()).toContain('0 of 3 done')
  })

  it('come back after a second press on the reset button only', async () => {
    for (let i = 0; i < 4; i++) await page.press('Remove')
    expect(page.text()).toContain('0 of 0 done')
    await page.press('Reset demo')
    expect(hint()).toBe('Click again to clear all demo edits.')
    expect(names()).toEqual([])
    // another tool in between takes the question back
    await page.press('Custom tables')
    await page.press('Reset demo')
    expect(page.text()).toContain('0 of 0 done')
    await page.press('Confirm reset')
    expect(names()).toHaveLength(4)
    expect(hint()).toBe('Sample workspace restored.')
  })
})

describe('the tables of the visitor', () => {
  beforeEach(() => page.press('Custom tables'))
  const heads = () => [...page.at.querySelectorAll('th')].map(h => h.textContent)
  const cell = (name: string) => page.at.querySelector<HTMLInputElement>(`[aria-label="${name}"]`)

  it('get rows and typed columns; a cell keeps what is typed', async () => {
    await page.press('+ Add row')
    await page.type('Aswan', '[aria-label="Destination · 2"]')
    expect(cell('Destination · 1')?.value).toBe('Alexandria')
    expect(cell('Destination · 2')?.value).toBe('Aswan')
    await fill('Column name', ' ')
    await page.press('Add column')
    expect(hint()).toBe('Enter a name to continue.')
    await fill('Column name', 'units')
    await page.press('Add column')
    expect(hint()).toBe('Choose a unique column name.')
    await fill('Column name', 'Weight')
    await fill('Field type', 'number')
    await page.press('Add column')
    expect(heads()).toEqual(['Shipment', 'Destination', 'Units', 'ETA', 'Weight', 'Row'])
    expect(cell('Weight · 2')?.type).toBe('number')
    await page.press('Delete')
    expect(cell('Destination · 1')?.value).toBe('Aswan')
    expect(cell('Destination · 2')).toBeNull()
  })

  it('are created beside the first one, and chosen from the list', async () => {
    await fill('New table name', 'import REGISTER')
    await page.press('Create table')
    expect(hint()).toBe('Choose a unique table name.')
    await fill('New table name', 'Trucks')
    await fill('First column', ' ')
    await page.press('Create table')
    expect(hint()).toBe('Enter a name to continue.')
    await fill('First column', 'Plate')
    await page.press('Create table')
    expect(heads()).toEqual(['Plate', 'Row'])
    await fill('Current table', '0')
    expect(heads()).toContain('Destination')
  })

  it('are saved as a CSV file', async () => {
    const saved: Blob[] = []
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: (b: Blob) => (saved.push(b), 'blob:table'),
        revokeObjectURL: vi.fn(),
      }),
    )
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await page.press('Export CSV')
    expect(click.mock.contexts[0]).toMatchObject({ download: 'MyLogistics-table.csv' })
    expect(saved).toHaveLength(1)
    click.mockRestore()
    vi.unstubAllGlobals()
  })
})

describe('tasks, portals and incoming messages', () => {
  it('a task given to an external organization appears in its portal, which moves it on', async () => {
    await page.press('Manage tasks →')
    expect(toDesk).toHaveBeenCalledOnce()
    await fill('Owner', 'BROKER', 3)
    expect(hint()).toBe('Receive goods updated.')
    await fill('Due date', '', 3)
    await fill('Status', 'IN_PROGRESS', 3)
    const views = [...page.at.querySelectorAll('button')].filter(b => b.textContent === 'View portal →')
    expect(views).toHaveLength(4)
    await page.press('External portals')
    expect(names()).toEqual(['Review clearance file', 'Receive goods'])
    expect(page.text()).toContain('Due — · In progress')
    await page.press('Complete')
    expect(hint()).toBe('Receive goods · Done')
    expect(page.text()).toContain('2 of 4 done')
    await page.press('Reopen')
    expect(page.text()).toContain('1 of 4 done')
  })

  it('a task of the own team has no portal', async () => {
    await page.press('Task assignment')
    await page.press('View portal →')
    expect(box('Preview as').value).toBe('SUPPLIER')
    await page.press('Assign tasks')
    await fill('Owner', 'MAYA')
    await page.press('Edit workflow')
    expect(page.text()).toContain('Maya · Operations')
    await page.press('External portals')
    expect(page.text()).toContain('No tasks assigned to this external organization.')
    await page.press('Test integration →')
    expect(page.text()).toContain('Assign a task to this external organization first.')
  })

  it('a message is checked first, and changes the tasks only when it is applied', async () => {
    await page.press('Integrations')
    await page.press('Validate payload')
    expect(hint()).toBe('Valid payload · 1 matching tasks.')
    expect(page.text()).toContain('1 of 4 done')
    await fill('Sample payload', '{')
    await page.press('Apply sample update')
    expect(hint()).toContain('Invalid JSON')
    expect(page.text()).toContain('1 of 4 done')
    // another way of delivery starts with a fresh message
    await fill('Delivery method', 'WEBHOOK')
    await page.press('Apply sample update')
    expect(hint()).toBe('1 sample updates applied.')
    expect(page.text()).toContain('2 of 4 done')
    await page.press('View external portal')
    expect(page.text()).toContain('Confirm vessel arrival')
  })
})
