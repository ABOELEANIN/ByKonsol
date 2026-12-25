// What V6 is expected to do, on sample data: the ports of a declaration and the cost of a settlement after 1, 3 or 6 months.
// Which part shows is chosen in the style sheet (landingStyle.ts), so it works before the page's code has loaded.
import { preview } from './preview'

const copy = preview.demo
const round = (n: number) => Math.round(n * 100) / 100
const money = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function settlement(months: number) {
  return copy.rows.map(line => {
    const charge = round(line.duty * copy.rate * months)
    const tax = round(charge * copy.vat)
    return [line.before, line.duty, charge, tax, round(line.before + line.duty + charge + tax)]
  })
}

function Report({ index }: { index: number }) {
  const rows = settlement(copy.months[index])
  const sums = rows[0].map((_, i) => round(rows.reduce((n, line) => n + line[i], 0)))
  return (
    <div className="v6-report">
      <div className="v6-figures">
        <div>
          {copy.asof}
          <strong>{copy.dates[index]}</strong>
        </div>
        <div>
          {copy.total}
          <strong dir="ltr">
            {copy.currency} {money.format(sums[4] - sums[0])}
          </strong>
        </div>
      </div>
      <div className="v6-sheet" tabIndex={0} role="region" aria-label={copy.finance}>
        <table>
          <caption>{copy.finance}</caption>
          <thead>
            <tr>
              {copy.columns.map(c => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...rows, sums].map((line, i) => (
              <tr key={i}>
                <th scope="row">{copy.rows[i]?.id ?? copy.sum}</th>
                {line.map((n, j) => (
                  <td key={j} dir="ltr">
                    {money.format(n)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function TradePreview() {
  return (
    <>
      <div className="v6-board">
        <div className="v6-ports">
          <p className="section-label">{copy.kicker}</p>
          <h3>{copy.title}</h3>
          <p>{copy.intro}</p>
          <div className="v6-options">
            {copy.flows.map((flow, i) => (
              <label key={flow.code}>
                <input type="radio" name="v6-direction" defaultChecked={i === 0} value={flow.code} />
                {flow.name}
              </label>
            ))}
          </div>
          <div className="v6-port">
            <b translate="no">{copy.filing[0]}</b>
            <span>
              {copy.filing[1]}
              <strong>{copy.filing[2]}</strong>
            </span>
          </div>
          {copy.flows.map(flow => (
            <div key={flow.code} className="v6-port" data-mode={flow.code}>
              <b translate="no">{flow.code}</b>
              <span>
                {flow.label}
                <strong>{flow.place}</strong>
              </span>
            </div>
          ))}
        </div>
        <div className="v6-finance">
          <h3>{copy.report}</h3>
          <p>{copy.doc}</p>
          <fieldset>
            <legend>{copy.period}</legend>
            <div className="v6-options">
              {copy.months.map((month, i) => (
                <label key={month}>
                  <input type="radio" name="v6-period" defaultChecked={i === 1} value={month} />
                  {month}
                </label>
              ))}
            </div>
          </fieldset>
          {copy.months.map((month, i) => (
            <div className="v6-period" data-month={month} key={month}>
              <Report index={i} />
            </div>
          ))}
          <p className="v6-note">{copy.note}</p>
        </div>
      </div>
      <h3 className="v6-heading">{copy.heading}</h3>
    </>
  )
}
