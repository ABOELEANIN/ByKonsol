// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { LoadPicks } from '@/features/my-map/components/top/LoadPicks'
import { LOAD_TYPES } from '@/shared/lib/loadTypes'

afterEach(cleanup)
const list = LOAD_TYPES.map((t): [string, string] => [t.code, t.label])

it('a picture chooses its load type and a second click shows all again', () => {
  const set = vi.fn()
  const { rerender } = render(<LoadPicks value="" set={set} list={list} />)
  const pick = () => screen.getByRole('button', { name: 'Consolidation in a full container (CNS)' })
  expect(pick().querySelector('[data-icon=load-cns]')).toBeTruthy()
  fireEvent.click(pick())
  expect(set).toHaveBeenLastCalledWith('CNS')
  rerender(<LoadPicks value="CNS" set={set} list={list} />)
  expect(pick().getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByText('Consolidation in a full container (CNS)')).toBeTruthy()
  fireEvent.click(pick())
  expect(set).toHaveBeenLastCalledWith('')
})
