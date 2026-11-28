import { useEffect, useId, useMemo, useState } from "react";
import type { SolutionOption } from "../../api/quotes";
import {
  DAY_END_HOUR,
  DAY_START_HOUR,
  DG_MIN_LOAD_FRACTION,
  SOLUTION_TYPES,
  dispatchPower,
  formatKw,
  loadAt,
  solarAt,
  WEATHER_LABELS,
  type Weather,
  type PowerFlow,
} from "../../lib/solutionOptions";
import "./SolutionPowerFlow.css";

const COLORS = {
  solar: "#ffc233",
  grid: "#4da3ff",
  dg: "#ff7a7a",
  battery: "#3ddc97",
  load: "#f472b6",
};

type Node = {
  /** Power flows from the controller out to this node (grid export). */
  reverse?: boolean; key: "solar" | "grid" | "dg" | "battery"; label: string; kw: number; sub: string; off?: boolean; offText?: string };

function pad(h: number) {
  return `${String(h).padStart(2, "0")}:00`;
}

/** Power-flow diagram for one solution option -- who supplies the load (solar,
 * grid, DG, battery) at a chosen hour, plus a daytime profile chart. Purely
 * illustrative: derived from the option's kW inputs, not measured data. */
export default function SolutionPowerFlow({ option, dailyYield = 4.2 }: { option: SolutionOption; dailyYield?: number }) {
  const meta = SOLUTION_TYPES[option.type];
  const [gridUp, setGridUp] = useState(true);
  const [hour, setHour] = useState(12);
  const [weather, setWeather] = useState<Weather>("TYPICAL");
  // Phones get a narrower canvas so the text isn't scaled down to nothing.
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 560px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 560px)");
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const uid = useId().replace(/:/g, "");

  const solarPeak = option.solar_kw ?? 0;
  const baseLoad = option.load_kw ?? 0;
  const effectiveGridUp = meta.grid ? gridUp : false;

  const flowAt = (h: number): PowerFlow =>
    dispatchPower(meta, solarAt(solarPeak, dailyYield, weather, h), loadAt(baseLoad, h), effectiveGridUp);

  const now = flowAt(hour);

  const nodes: Node[] = [
    {
      key: "solar",
      label: "Solar",
      kw: now.solar + now.export,
      sub:
        now.curtailed > 0.05
          ? narrow
            ? `${formatKw(now.curtailed)} curtailed`
            : `${formatKw(solarPeak)} plant · ${formatKw(now.curtailed)} curtailed`
          : `of ${formatKw(solarPeak)} installed`,
      off: !meta.solarWorksInOutage && !effectiveGridUp && meta.grid,
      offText: "Shut down",
    },
  ];
  if (meta.grid) {
    const exporting = now.export > 0.05;
    nodes.push({
      key: "grid",
      label: "Grid",
      kw: exporting ? now.export : now.grid,
      sub: exporting ? "Exporting surplus" : "Importing",
      reverse: exporting,
      off: !effectiveGridUp,
      offText: "OUTAGE",
    });
  }
  if (meta.dg) {
    nodes.push({ key: "dg", label: "DG", kw: now.dg, sub: now.dg > 0 ? "Running" : "Standby" });
  }
  if (meta.battery) {
    nodes.push({ key: "battery", label: "Battery", kw: now.battery, sub: now.battery > 0 ? "Discharging" : "Idle" });
  }

  const W = narrow ? 400 : 640;
  const nodeW = narrow ? 112 : 160;
  const nodeH = 64;
  const gap = 20;
  const H = Math.max(200, nodes.length * (nodeH + gap) - gap + 20);
  const ctrl = narrow ? { x: 150, y: H / 2 - 40, w: 100, h: 80 } : { x: 255, y: H / 2 - 40, w: 130, h: 80 };
  const loadNode = { x: W - 10 - nodeW, y: H / 2 - nodeH / 2, w: nodeW, h: nodeH };
  const topPad = (H - (nodes.length * (nodeH + gap) - gap)) / 2;
  const srcY = (i: number) => topPad + i * (nodeH + gap);

  const shareNow = now.load > 0 ? Math.round((now.solar / now.load) * 100) : 0;

  const day = useMemo(() => {
    const pts: { h: number; load: number; solar: number; export: number; grid: number; dg: number; battery: number }[] = [];
    for (let h = DAY_START_HOUR; h <= DAY_END_HOUR; h += 0.5) {
      const f = dispatchPower(meta, solarAt(solarPeak, dailyYield, weather, h), loadAt(baseLoad, h), effectiveGridUp);
      pts.push({ h, load: f.load, solar: f.solar, export: f.export, grid: f.grid, dg: f.dg, battery: f.battery });
    }
    return pts;
  }, [meta, solarPeak, dailyYield, weather, baseLoad, effectiveGridUp]);

  const solarKwh = day.reduce((a, p) => a + p.solar * 0.5, 0);
  const exportKwh = day.reduce((a, p) => a + p.export * 0.5, 0);
  const loadKwh = day.reduce((a, p) => a + p.load * 0.5, 0);
  const daySharePct = loadKwh > 0 ? Math.round((solarKwh / loadKwh) * 100) : 0;

  // Chart geometry
  const CW = W;
  const CH = 200;
  const m = { l: 40, r: 12, t: 12, b: 26 };
  const yMax = Math.max(10, ...day.map((p) => Math.max(p.load, p.grid, p.dg, p.battery))) * 1.15;
  const x = (h: number) => m.l + ((h - DAY_START_HOUR) / (DAY_END_HOUR - DAY_START_HOUR)) * (CW - m.l - m.r);
  const y = (v: number) => CH - m.b - (v / yMax) * (CH - m.t - m.b);
  const line = (pick: (p: (typeof day)[number]) => number) =>
    day.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.h).toFixed(1)},${y(pick(p)).toFixed(1)}`).join(" ");
  const solarArea = `${line((p) => p.solar)} L${x(DAY_END_HOUR)},${y(0)} L${x(DAY_START_HOUR)},${y(0)} Z`;

  const secondary = meta.dg && !effectiveGridUp ? "dg" : meta.grid && effectiveGridUp ? "grid" : meta.battery ? "battery" : null;
  const secondaryLabel = secondary === "dg" ? "DG" : secondary === "grid" ? "Grid" : "Battery";
  const secondaryColor = secondary ? COLORS[secondary] : COLORS.grid;

  const caption = (() => {
    if (now.unmet > 0.05) return "No backup in this system: the load goes without power during a grid outage.";
    if (!effectiveGridUp && meta.dg) return `Solar and DG share the load; DG stays above its ${Math.round(DG_MIN_LOAD_FRACTION * 100)}% minimum loading.`;
    if (!effectiveGridUp && meta.battery) return "Solar serves the load first; the battery covers the rest.";
    if (now.export > 0.05) return "Solar covers the load and the surplus is exported to the grid.";
    if (meta.zeroExport) return "Solar output is held at or below the load, so nothing is exported to the grid.";
    if (now.solar === 0) return "No solar generation at this hour; the load is served by the grid.";
    return "Solar serves the load first; the grid tops up the remainder.";
  })();

  return (
    <div className="spf" role="group" aria-label={`Power flow for ${option.name}`}>
      <div className="spf-controls no-print">
        {meta.grid && (
          <div className="spf-toggle" role="group" aria-label="Grid status">
            <button type="button" className={gridUp ? "active" : ""} aria-pressed={gridUp} onClick={() => setGridUp(true)}>
              Grid available
            </button>
            <button type="button" className={!gridUp ? "active" : ""} aria-pressed={!gridUp} onClick={() => setGridUp(false)}>
              Grid outage
            </button>
          </div>
        )}
        <div className="spf-toggle" role="group" aria-label="Sky conditions">
          {(Object.keys(WEATHER_LABELS) as Weather[]).map((w) => (
            <button key={w} type="button" className={weather === w ? "active" : ""} aria-pressed={weather === w} onClick={() => setWeather(w)}>
              {WEATHER_LABELS[w]}
            </button>
          ))}
        </div>
        <label className="spf-hour">
          <span>Time of day: {pad(hour)}</span>
          <input
            type="range"
            min={DAY_START_HOUR}
            max={DAY_END_HOUR - 1}
            step={1}
            value={hour}
            onChange={(e) => setHour(Number(e.target.value))}
          />
        </label>
      </div>

      <svg className="spf-diagram" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Energy flow between sources and load">
        {nodes.map((n, i) => {
          const cy = srcY(i) + nodeH / 2;
          const active = n.kw > 0.05 && !n.off;
          const targetY = ctrl.y + ctrl.h / 2 + (i - (nodes.length - 1) / 2) * 14;
          const midX = 10 + nodeW + (ctrl.x - 10 - nodeW) / 2 + (i % 2) * 8;
          return (
            <path
              key={`l-${n.key}`}
              d={`M${10 + nodeW},${cy} H${midX} V${targetY} H${ctrl.x}`}
              className={`spf-link${active ? " active" : ""}${n.reverse ? " reverse" : ""}`}
              style={{ stroke: active ? COLORS[n.key] : undefined }}
              fill="none"
            />
          );
        })}
        <path
          d={`M${ctrl.x + ctrl.w},${H / 2} H${loadNode.x}`}
          className={`spf-link${now.load > 0 && now.unmet < now.load ? " active" : ""}`}
          style={{ stroke: COLORS.load }}
          fill="none"
        />
        {nodes.map((n, i) => (
          <g key={n.key} transform={`translate(10,${srcY(i)})`} opacity={n.off ? 0.55 : 1}>
            <rect width={nodeW} height={nodeH} rx={14} className="spf-node" />
            <circle cx={18} cy={18} r={6} fill={n.off ? "#64748b" : COLORS[n.key]} />
            <text x={32} y={22} className="spf-node-label">
              {n.label}
            </text>
            <text x={16} y={46} className="spf-node-value" fill={n.off ? "#64748b" : COLORS[n.key]}>
              {n.off ? n.offText : formatKw(n.kw)}
            </text>
            {!n.off && (
              <text x={16} y={60} className="spf-node-sub">
                {n.sub}
              </text>
            )}
          </g>
        ))}
        <g transform={`translate(${ctrl.x},${ctrl.y})`}>
          <rect width={ctrl.w} height={ctrl.h} rx={14} className="spf-ctrl" />
          <text x={ctrl.w / 2} y={36} textAnchor="middle" className="spf-ctrl-title">
            {meta.short}
          </text>
          <text x={ctrl.w / 2} y={58} textAnchor="middle" className="spf-ctrl-sub">
            CONTROLLER
          </text>
        </g>
        <g transform={`translate(${loadNode.x},${loadNode.y})`}>
          <rect width={loadNode.w} height={loadNode.h} rx={14} className="spf-node" />
          <circle cx={18} cy={18} r={6} fill={COLORS.load} />
          <text x={32} y={22} className="spf-node-label">
            Load
          </text>
          <text x={16} y={46} className="spf-node-value" fill={COLORS.load}>
            {formatKw(now.load)}
          </text>
          <text x={16} y={60} className="spf-node-sub">
            {now.unmet > 0.05 ? "Not supplied" : `${shareNow}% from solar`}
          </text>
        </g>
      </svg>

      <div className="spf-stats">
        <div>
          <span>Solar share (day)</span>
          <strong>{daySharePct}%</strong>
        </div>
        <div>
          <span>{secondary ? `${secondaryLabel} load now` : "Backup load now"}</span>
          <strong>{formatKw(secondary ? now[secondary] : 0)}</strong>
        </div>
        <div>
          <span>Solar used / day</span>
          <strong>{Math.round(solarKwh)} kWh</strong>
        </div>
        {exportKwh > 0.5 && (
          <div>
            <span>Exported to grid / day</span>
            <strong>{Math.round(exportKwh)} kWh</strong>
          </div>
        )}
      </div>
      <svg className="spf-chart" viewBox={`0 0 ${CW} ${CH}`} role="img" aria-label="Daytime power profile">
        <defs>
          <linearGradient id={`${uid}-sa`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={COLORS.solar} stopOpacity="0.35" />
            <stop offset="100%" stopColor={COLORS.solar} stopOpacity="0.05" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={m.l} x2={CW - m.r} y1={y(yMax * t)} y2={y(yMax * t)} className="spf-grid" />
            <text x={m.l - 6} y={y(yMax * t) + 4} textAnchor="end" className="spf-axis">
              {Math.round(yMax * t)}
            </text>
          </g>
        ))}
        {[6, 9, 12, 15, 18].map((h) => (
          <text key={h} x={x(h)} y={CH - 8} textAnchor="middle" className="spf-axis">
            {pad(h)}
          </text>
        ))}
        <path d={solarArea} fill={`url(#${uid}-sa)`} />
        <path d={line((p) => p.solar)} className="spf-series" stroke={COLORS.solar} />
        {secondary && <path d={line((p) => p[secondary])} className="spf-series" stroke={secondaryColor} />}
        <path d={line((p) => p.load)} className="spf-series" stroke={COLORS.load} />
        <line x1={x(hour)} x2={x(hour)} y1={m.t} y2={CH - m.b} className="spf-marker" />
      </svg>
      <ul className="spf-legend">
        <li style={{ ["--c" as string]: COLORS.load }}>Load</li>
        {secondary && <li style={{ ["--c" as string]: secondaryColor }}>{secondaryLabel}</li>}
        <li style={{ ["--c" as string]: COLORS.solar }}>Solar used</li>
      </ul>

      <p className="spf-caption">{caption}</p>

      <p className="spf-disclaimer">Illustrative. Typical day is scaled to this quote's daily yield ({dailyYield} kWh per kW per day); cloudy days produce less. Not a guaranteed output.</p>
    </div>
  );
}
