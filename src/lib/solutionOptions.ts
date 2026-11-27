import type { SolutionOption, SolutionType } from "../api/quotes";

/** Which energy sources each kind of system has. Drives both the editor
 * (which kW fields to ask for) and the power-flow diagram (which nodes to
 * draw). */
export type SolutionTypeMeta = {
  label: string;
  short: string;
  grid: boolean;
  dg: boolean;
  battery: boolean;
  /** Zero-export: solar is throttled to the site load, never fed to the grid. */
  zeroExport: boolean;
  /** Runs solar when the grid is down (needs a battery or DG to form a grid). */
  solarWorksInOutage: boolean;
  blurb: string;
};

export const SOLUTION_TYPES: Record<SolutionType, SolutionTypeMeta> = {
  ONGRID: {
    label: "On-grid system",
    short: "On-grid",
    grid: true,
    dg: false,
    battery: false,
    zeroExport: false,
    solarWorksInOutage: false,
    blurb: "Lowest cost. Solar offsets your bill; shuts down when the grid is down.",
  },
  OFFGRID: {
    label: "Off-grid system",
    short: "Off-grid",
    grid: false,
    dg: false,
    battery: true,
    zeroExport: false,
    solarWorksInOutage: true,
    blurb: "Fully independent of the grid, with batteries for night and cloudy days.",
  },
  HYBRID: {
    label: "Hybrid system",
    short: "Hybrid",
    grid: true,
    dg: false,
    battery: true,
    zeroExport: false,
    solarWorksInOutage: true,
    blurb: "Grid plus battery backup: solar keeps running through power cuts.",
  },
  ONGRID_DG: {
    label: "On-grid with DG backup",
    short: "On-grid + DG",
    grid: true,
    dg: true,
    battery: false,
    zeroExport: false,
    solarWorksInOutage: true,
    blurb: "DG synchronisation: solar runs alongside your DG set, keeping it above minimum loading and saving diesel.",
  },
  OFFGRID_DG: {
    label: "Off-grid with DG backup",
    short: "Off-grid + DG",
    grid: false,
    dg: true,
    battery: true,
    zeroExport: false,
    solarWorksInOutage: true,
    blurb: "Solar and batteries first, DG as the fallback when the sun is not enough.",
  },
  ZERO_EXPORT: {
    label: "Solar with zero-export device",
    short: "Zero export",
    grid: true,
    dg: false,
    battery: false,
    zeroExport: true,
    solarWorksInOutage: false,
    blurb: "Zero export: solar output is curtailed to your own load, so nothing flows back to the grid.",
  },
};

export const SOLUTION_TYPE_ORDER = Object.keys(SOLUTION_TYPES) as SolutionType[];

/** While DG runs it carries at least this share of the load (its safe minimum
 * loading); solar covers the rest, and DG picks up any shortfall in solar. */
export const DG_MIN_LOAD_FRACTION = 0.3;

export function newSolutionOption(type: SolutionType, capacityKw: number): SolutionOption {
  const meta = SOLUTION_TYPES[type];
  const load = Math.max(1, Math.round(capacityKw * 1.5));
  return {
    option_id: `opt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    name: meta.label,
    lump_sum_price: 0,
    recommended: false,
    description: meta.blurb,
    notes: null,
    solar_kw: capacityKw || null,
    grid_kw: meta.grid ? load : null,
    dg_kw: meta.dg ? load : null,
    load_kw: load,
    battery_kwh: meta.battery ? Math.round(capacityKw * 2) : null,
    highlights: [],
  };
}

export type PowerFlow = {
  solar: number;
  grid: number;
  dg: number;
  battery: number;
  load: number;
  /** Surplus solar pushed to the grid (grid-tied systems that allow export). */
  export: number;
  /** Solar held back (zero-export limit or DG minimum loading). */
  curtailed: number;
  /** Load that nothing can serve (e.g. on-grid system during an outage). */
  unmet: number;
};

/** Instantaneous power split for a given solar output and load. Solar is used
 * first (never exceeding the load); whatever remains comes from the grid, or
 * the DG when the grid is out, or the battery as a last resort. */
export function dispatchPower(
  meta: SolutionTypeMeta,
  solarAvailable: number,
  load: number,
  gridUp: boolean,
): PowerFlow {
  const flow: PowerFlow = { solar: 0, grid: 0, dg: 0, battery: 0, load, unmet: 0, curtailed: 0, export: 0 };
  const gridServing = meta.grid && gridUp;
  const dgRunning = meta.dg && !gridServing;

  if (gridServing) {
    flow.solar = Math.min(solarAvailable, load);
    flow.grid = load - flow.solar;
    const surplus = solarAvailable - flow.solar;
    if (meta.zeroExport) flow.curtailed = surplus;
    else flow.export = surplus;
    return flow;
  }
  if (!meta.solarWorksInOutage) {
    // Grid-tied inverter: anti-islanding shuts solar off with the grid.
    flow.unmet = load;
    return flow;
  }
  if (dgRunning) {
    // DG always carries >= 30% of the load; if solar can't cover the other
    // 70% (night, cloud), DG makes up the difference. Its required rating is
    // therefore the peak load, which the editor derives (dg_kw = load_kw).
    flow.solar = Math.min(solarAvailable, load * (1 - DG_MIN_LOAD_FRACTION));
    flow.dg = load - flow.solar;
    flow.curtailed = solarAvailable - flow.solar;
    return flow;
  }
  flow.solar = Math.min(solarAvailable, load);
  flow.battery = load - flow.solar;
  return flow;
}

export const DAY_START_HOUR = 6;
export const DAY_END_HOUR = 19;

export type Weather = "TYPICAL" | "PARTLY_CLOUDY" | "OVERCAST";

export const WEATHER_LABELS: Record<Weather, string> = {
  TYPICAL: "Typical day",
  PARTLY_CLOUDY: "Partly cloudy",
  OVERCAST: "Overcast",
};

const shape = (hour: number) => {
  const x = (hour - 6) / 12;
  return x <= 0 || x >= 1 ? 0 : Math.pow(Math.sin(Math.PI * x), 1.3);
};

/** Area under the unit bell curve (kWh per kW of peak), integrated once. */
const SHAPE_AREA = (() => {
  let a = 0;
  for (let h = 6; h < 18; h += 0.05) a += shape(h + 0.025) * 0.05;
  return a;
})();

/** Sky multiplier for the weather scenario at a given hour. Partly cloudy
 * dips on a fixed, repeatable pattern so it reads as passing cloud. */
function weatherFactor(weather: Weather, hour: number): number {
  if (weather === "OVERCAST") return 0.25;
  if (weather === "PARTLY_CLOUDY") return 0.85 - 0.35 * (0.5 + 0.5 * Math.sin(hour * 2.7 + 1));
  return 1;
}

/** Solar output (kW) at an hour. On a typical day the curve is scaled so the
 * day's energy equals capacity x the quote's daily yield (kWh/kW/day) -- so
 * it agrees with the generation figures elsewhere in the quote. That puts
 * the noon peak realistically below nameplate. Cloudy scenarios scale down
 * from there. */
export function solarAt(capacityKw: number, yieldKwhPerKw: number, weather: Weather, hour: number): number {
  const peak = (capacityKw * yieldKwhPerKw) / SHAPE_AREA;
  return Math.min(capacityKw, peak * shape(hour)) * weatherFactor(weather, hour);
}

/** Site load is the constant kW the admin entered -- the diagram shows exactly
 * that at every hour, so the number on the Load node always matches the input. */
export function loadAt(baseKw: number, _hour: number): number {
  return baseKw;
}

export function formatKw(n: number): string {
  return `${Math.round(n * 10) / 10} kW`;
}
