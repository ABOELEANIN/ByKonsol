import { useState } from 'react'
import { Btn, C, Td } from './kit'
import { num, Table, Value, Word } from './register'

/** One line of a calculation: what it is called, how it was worked out, and what came out */
type Step = { what: string; how: string; result: string }

/** VIEW CALCULATION: the same way on every page to show where a number comes from */
export function Calculation({ steps }: { steps: Step[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Btn small variant="ghost" onClick={() => setOpen(!open)}>
        {open ? 'HIDE CALCULATION' : 'VIEW CALCULATION'}
      </Btn>
      {open && (
        <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, marginTop: 8 }}>
          <Table heads={['STEP', 'CALCULATION', 'RESULT']}>
            {steps.map(s => (
              <tr key={s.what}>
                <Td>
                  <Word>{s.what}</Word>
                </Td>
                <Td>
                  <Value>{s.how}</Value>
                </Td>
                <Td style={num}>
                  <Value>{s.result}</Value>
                </Td>
              </tr>
            ))}
          </Table>
        </div>
      )}
    </>
  )
}
