import { forwardRef } from "react";
import type { SolutionOption } from "../../api/quotes";
import { SOLUTION_TYPES, formatKw } from "../../lib/solutionOptions";
import SolutionPowerFlow from "./SolutionPowerFlow";
import "./SolutionOptionsSection.css";

/** Customer-facing "choose your solution" block. Every option gets its own
 * panel -- description, highlights, power-flow diagram, installer notes and,
 * at the end, its own lump-sum price. Prices sit in the comparison table and at the end of each panel;
 * there is no single quote-wide price on top, each solution is priced independently. Rendered inside
 * QuoteDocument, so it's identical in the admin preview and the public page. */
const SolutionOptionsSection = forwardRef<
  HTMLElement,
  { options: SolutionOption[]; dailyYield?: number; formatINR: (n: number) => string; className?: string }
>(function SolutionOptionsSection({ options, dailyYield, formatINR, className = "" }, ref) {
  if (options.length === 0) return null;

  return (
    <section ref={ref} className={`qdoc-section qdoc-solutions ${className}`}>
      <h2>
        {options.length > 1 ? "Choose your solution" : "Your solution"}
        {options.length > 1 && <span className="qdoc-h2-sub"> {options.length} options compared</span>}
      </h2>

      {options.length > 1 && (
        <div className="qdoc-table-wrap">
          <table className="qdoc-table qsol-table">
            <thead>
              <tr>
                <th>Solution</th>
                <th>Solar</th>
                <th>Grid</th>
                <th>DG</th>
                <th>Battery</th>
                <th>Lump sum price</th>
              </tr>
            </thead>
            <tbody>
              {options.map((o) => {
                const meta = SOLUTION_TYPES[o.type];
                return (
                  <tr key={o.option_id}>
                    <td>{o.name}</td>
                    <td>{o.solar_kw != null ? formatKw(o.solar_kw) : "—"}</td>
                    <td>{meta.grid ? "Yes" : "—"}</td>
                    <td>{meta.dg ? (o.dg_kw != null ? formatKw(o.dg_kw) : "Yes") : "—"}</td>
                    <td>{meta.battery ? (o.battery_kwh != null ? `${o.battery_kwh} kWh` : "Yes") : "—"}</td>
                    <td className="qsol-table-price">{formatINR(o.lump_sum_price)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {options.map((o, i) => (
        <article key={o.option_id} className={`qsol-panel${o.recommended ? " recommended" : ""}`}>
          <header className="qsol-head">
            <div>
              <span className="qsol-type">
                Option {i + 1} · {SOLUTION_TYPES[o.type].short}
              </span>
              <h3>{o.name}</h3>
            </div>
            {o.recommended && <span className="qsol-badge">Recommended</span>}
          </header>
          {o.description && <p className="qsol-desc">{o.description}</p>}
          {o.highlights.length > 0 && (
            <ul className="qsol-highlights">
              {o.highlights.map((h, j) => (
                <li key={j}>{h}</li>
              ))}
            </ul>
          )}

          <SolutionPowerFlow option={o} dailyYield={dailyYield} />

          {o.notes && (
            <div className="qsol-notes">
              <strong>Note</strong>
              <p>{o.notes}</p>
            </div>
          )}

          <footer className="qsol-price-row">
            <span>Lump sum price</span>
            <strong>{formatINR(o.lump_sum_price)}</strong>
          </footer>
        </article>
      ))}
    </section>
  );
});

export default SolutionOptionsSection;
