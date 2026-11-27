import { useState } from "react";
import type { SolutionOption, SolutionType } from "../../api/quotes";
import { SOLUTION_TYPES, SOLUTION_TYPE_ORDER, newSolutionOption } from "../../lib/solutionOptions";

/** Builder-side editor for a quote's alternative solutions. Each option is a
 * system design with a lump-sum price and the kW figures that feed its
 * power-flow diagram. String lists (highlights) use the standard
 * one-line-at-a-time chip editor. */
export default function SolutionOptionsEditor({
  options,
  onChange,
  capacityKw,
  locked,
  variant = "desktop",
}: {
  options: SolutionOption[];
  onChange: (next: SolutionOption[]) => void;
  capacityKw: number;
  locked: boolean;
  /** Mobile stepper uses the mobile-form-* / drawer button classes. */
  variant?: "desktop" | "mobile";
}) {
  const mobile = variant === "mobile";
  const F = mobile ? "mobile-form-field" : "quote-field";
  const R = mobile ? "mobile-form-row" : "quote-field-row";
  const R3 = mobile ? "mobile-form-row" : "quote-field-row quote-field-row--3";
  const BTN = mobile ? "drawer-action-btn" : "quote-btn";
  const BTN_PRIMARY = mobile ? "drawer-action-btn primary" : "quote-btn";
  const [addType, setAddType] = useState<SolutionType>("ONGRID");
  const [highlightDrafts, setHighlightDrafts] = useState<Record<string, string>>({});

  // DG is never typed in: it must be able to carry the whole load when solar
  // is short, so its rating is always the site load.
  const update = (id: string, patch: Partial<SolutionOption>) =>
    onChange(
      options.map((o) => {
        if (o.option_id !== id) return o;
        const next = { ...o, ...patch };
        if (SOLUTION_TYPES[next.type].dg) next.dg_kw = next.load_kw;
        return next;
      }),
    );
  const num = (v: string) => (v === "" ? null : Number(v));

  function changeType(o: SolutionOption, type: SolutionType) {
    const meta = SOLUTION_TYPES[type];
    const prevMeta = SOLUTION_TYPES[o.type];
    const load = o.load_kw ?? Math.max(1, Math.round(capacityKw * 1.5));
    update(o.option_id, {
      type,
      // Keep a custom name; only swap it when it was still the old default.
      name: o.name === prevMeta.label ? meta.label : o.name,
      description: o.description === prevMeta.blurb ? meta.blurb : o.description,
      grid_kw: meta.grid ? (o.grid_kw ?? load) : null,
      dg_kw: meta.dg ? (o.dg_kw ?? load) : null,
      battery_kwh: meta.battery ? (o.battery_kwh ?? Math.round(capacityKw * 2)) : null,
    });
  }

  function addHighlight(id: string) {
    const text = (highlightDrafts[id] ?? "").trim();
    if (!text) return;
    const o = options.find((x) => x.option_id === id);
    if (!o) return;
    update(id, { highlights: [...o.highlights, text] });
    setHighlightDrafts({ ...highlightDrafts, [id]: "" });
  }

  function setRecommended(id: string, on: boolean) {
    // At most one option carries the "Recommended" badge.
    onChange(options.map((o) => ({ ...o, recommended: o.option_id === id ? on : false })));
  }

  return (
    <div className="qsolopt">
      <p className="quote-status-msg" style={{ color: "var(--app-text-muted)", marginTop: 0 }}>
        Offer the customer several system designs side by side. Each has its own lump-sum price and a power-flow
        diagram. Leave empty for a single-solution quote.
      </p>

      {options.map((o, idx) => {
        const meta = SOLUTION_TYPES[o.type];
        const k = o.option_id;
        return (
          <fieldset key={k} className="qsolopt-card" disabled={locked}>
            <legend>Option {idx + 1}</legend>
            <div className={R}>
              <div className={F}>
                <label htmlFor={`so-type-${k}`}>System type</label>
                <select
                  id={`so-type-${k}`}
                  value={o.type}
                  onChange={(e) => changeType(o, e.target.value as SolutionType)}
                >
                  {SOLUTION_TYPE_ORDER.map((t) => (
                    <option key={t} value={t}>
                      {SOLUTION_TYPES[t].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={F}>
                <label htmlFor={`so-price-${k}`}>Lump sum price (₹)</label>
                <input
                  id={`so-price-${k}`}
                  type="number"
                  min="0"
                  step="any"
                  value={o.lump_sum_price || ""}
                  onChange={(e) => update(k, { lump_sum_price: Number(e.target.value) || 0 })}
                />
              </div>
            </div>
            <div className={F}>
              <label htmlFor={`so-name-${k}`}>Display name</label>
              <input id={`so-name-${k}`} type="text" value={o.name} onChange={(e) => update(k, { name: e.target.value })} />
            </div>
            <div className={F}>
              <label htmlFor={`so-desc-${k}`}>Short description</label>
              <input
                id={`so-desc-${k}`}
                type="text"
                value={o.description ?? ""}
                onChange={(e) => update(k, { description: e.target.value || null })}
              />
            </div>

            <div className={R3}>
              <div className={F}>
                <label htmlFor={`so-solar-${k}`}>Solar (kW)</label>
                <input id={`so-solar-${k}`} type="number" min="0" step="any" value={o.solar_kw ?? ""} onChange={(e) => update(k, { solar_kw: num(e.target.value) })} />
              </div>
              <div className={F}>
                <label htmlFor={`so-load-${k}`}>Site load (kW)</label>
                <input id={`so-load-${k}`} type="number" min="0" step="any" value={o.load_kw ?? ""} onChange={(e) => update(k, { load_kw: num(e.target.value) })} />
              </div>
              {meta.grid && (
                <div className={F}>
                  <label htmlFor={`so-grid-${k}`}>Grid (kW)</label>
                  <input id={`so-grid-${k}`} type="number" min="0" step="any" value={o.grid_kw ?? ""} onChange={(e) => update(k, { grid_kw: num(e.target.value) })} />
                </div>
              )}
              {meta.battery && (
                <div className={F}>
                  <label htmlFor={`so-bat-${k}`}>Battery (kWh)</label>
                  <input id={`so-bat-${k}`} type="number" min="0" step="any" value={o.battery_kwh ?? ""} onChange={(e) => update(k, { battery_kwh: num(e.target.value) })} />
                </div>
              )}
            </div>

            {meta.dg && (
              <p className="quote-status-msg" style={{ color: "var(--app-text-muted)", marginTop: 0 }}>
                DG is calculated: it carries at least 30% of the load, plus whatever solar can&apos;t cover. Required
                DG rating: {o.load_kw ?? 0} kW.
              </p>
            )}

            <div className={F}>
              <label htmlFor={`so-hl-${k}`}>Highlights</label>
              {!locked && (
                <div className="quote-terms-add-row">
                  <input
                    id={`so-hl-${k}`}
                    type="text"
                    value={highlightDrafts[k] ?? ""}
                    placeholder="e.g. Works during power cuts"
                    onChange={(e) => setHighlightDrafts({ ...highlightDrafts, [k]: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addHighlight(k);
                      }
                    }}
                  />
                  <button type="button" className={BTN} onClick={() => addHighlight(k)}>
                    + Add
                  </button>
                </div>
              )}
              {o.highlights.length > 0 && (
                <ul className="quote-terms-list">
                  {o.highlights.map((h, i) => (
                    <li key={i}>
                      <span>{h}</span>
                      {!locked && (
                        <button
                          type="button"
                          className="quote-terms-remove"
                          aria-label={`Remove highlight: ${h}`}
                          onClick={() => update(k, { highlights: o.highlights.filter((_, j) => j !== i) })}
                        >
                          ×
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className={F}>
              <label htmlFor={`so-notes-${k}`}>Notes / suggestion for the customer</label>
              <textarea
                id={`so-notes-${k}`}
                rows={3}
                value={o.notes ?? ""}
                placeholder="e.g. Best fit if you have frequent power cuts"
                onChange={(e) => update(k, { notes: e.target.value || null })}
              />
            </div>

            <div className="quote-checkbox-row">
              <input
                id={`so-reco-${k}`}
                type="checkbox"
                checked={o.recommended}
                onChange={(e) => setRecommended(k, e.target.checked)}
              />
              <label htmlFor={`so-reco-${k}`}>Mark as recommended</label>
            </div>
            {!locked && (
              <button type="button" className={BTN} onClick={() => onChange(options.filter((x) => x.option_id !== k))}>
                Remove option
              </button>
            )}
          </fieldset>
        );
      })}

      {!locked && (
        <div className={F}>
          <label htmlFor="so-add-type">Add a solution</label>
          <div className="quote-terms-add-row">
            <select id="so-add-type" value={addType} onChange={(e) => setAddType(e.target.value as SolutionType)}>
              {SOLUTION_TYPE_ORDER.map((t) => (
                <option key={t} value={t}>
                  {SOLUTION_TYPES[t].label}
                </option>
              ))}
            </select>
            <button type="button" className={BTN_PRIMARY} onClick={() => onChange([...options, newSolutionOption(addType, capacityKw)])}>
              + Add
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
