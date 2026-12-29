import React, { useId, useRef, useState, useLayoutEffect } from "react";
import {
  ChevronDown,
  ArrowUpRight,
  ArrowDownRight,
  ChartNoAxesCombined,
  Package,
  ShieldCheck,
  Wallet,
  ArrowRight,
} from "lucide-react";
import {
  date,
  num,
  pct,
  money,
  colors,
  statuses,
  pointsOf,
  sum,
  rowsOf,
} from "./lib";

export function Select({ label, value, set, children }) {
  return (
    <label className="select">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        {children}
      </select>
      <ChevronDown size={14} />
    </label>
  );
}
function line(points) {
  return points.reduce((d, [x, y], i) => {
    if (!i) return "M" + x + "," + y;
    const [a, b] = points[i - 1],
      dx = (x - a) * 0.4;
    return (
      d +
      " C" +
      (a + dx) +
      " " +
      b +
      " " +
      (x - dx) +
      " " +
      y +
      " " +
      x +
      " " +
      y
    );
  }, "");
}
function Spark({ values, color, label }) {
  const id = useId();
  const min = Math.min(...values),
    span = Math.max(...values) - min || 1;
  const path = line(
    values.map((v, i) => [
      (i * 96) / (values.length - 1),
      32 - (29 * (v - min)) / span,
    ]),
  );
  return (
    <svg role="img" aria-label={label} className="spark" viewBox="0 0 96 40">
      <title>{label}</title>
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".23" />
          <stop offset="1" stopColor={color} stopOpacity=".01" />
        </linearGradient>
      </defs>
      <path d={path + "L96 40H0Z"} fill={"url(#" + id + ")"} />
      <path d={path} fill="none" stroke={color} strokeWidth="1.9" />
    </svg>
  );
}

export function Metrics({ r }) {
  const o = r.plan.outcomes.Optimized,
    base = r.plan.outcomes["Order up to"];
  const demand = pointsOf(r)
      .slice(-28)
      .map((d) => d.forecast),
    prev = sum(
      pointsOf(r)
        .slice(-56, -28)
        .map((d) => d.actual),
    );
  const stock = sum(r.plan.items.map((i) => i.stock));
  const metrics = [
    [
      "Forecast demand",
      ChartNoAxesCombined,
      "#3766f4",
      num(sum(demand)),
      "units",
      demand,
      prev ? (sum(demand) / prev - 1) * 100 : null,
      "vs prior 28 days",
      "Daily demand forecast",
    ],
    [
      "On-hand inventory",
      Package,
      "#9061e9",
      num(stock),
      "units",
      o.levels,
      null,
      pct((100 * stock) / r.config.capacity) + " of capacity",
      "Projected closing units",
    ],
    [
      "Service level",
      ShieldCheck,
      "#0aaf81",
      pct(o.service),
      "",
      o.daily_service,
      o.service - base.service,
      "vs baseline",
      "Daily simulated fill rate",
    ],
    [
      "Inventory cost",
      Wallet,
      "#ee9435",
      money(o.cost),
      "",
      o.daily_cost,
      base.cost ? (o.cost / base.cost - 1) * 100 : null,
      "vs baseline",
      "Daily simulated costs",
    ],
  ];
  return (
    <div className="metrics">
      {metrics.map(
        ([title, Icon, color, value, unit, values, change, note, label], i) => {
          const Arrow = change < 0 ? ArrowDownRight : ArrowUpRight;
          return (
            <section key={title} className="metric">
              <div className="metric-title">
                <span style={{ color, background: color + "15" }}>
                  <Icon size={18} />
                </span>
                {title}
              </div>
              <div className="measure">
                {value} <small>{unit}</small>
              </div>
              <Spark values={values} color={color} label={label} />
              <div className="note">
                {change != null && (
                  <b
                    className={
                      (i === 3 ? change > 0 : change < 0)
                        ? "negative"
                        : "positive"
                    }
                  >
                    <Arrow size={14} />
                    {num(Math.abs(change), 1)}
                    {i === 2 ? " pp" : "%"}
                  </b>
                )}
                {note}
              </div>
            </section>
          );
        },
      )}
    </div>
  );
}

function Plot({ points, height = 232, inventory = false }) {
  const [width, resize] = useState(620),
    [hover, setHover] = useState(null);
  const ref = useRef(null),
    id = useId();
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([e]) => resize(e.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const left = 42,
    right = width - 14,
    top = 14,
    bottom = height - 32;
  const boundary = points.findIndex((d) => d.forecast != null);
  const max = Math.max(
    ...points.map((d) => Math.max(d.actual || 0, d.high || 0, d.forecast || 0)),
    1,
  );
  const step = Math.pow(10, Math.floor(Math.log10(max / 4)));
  const unit = (Math.ceil((max / 4 / step) * 2) * step) / 2;
  const x = (i) => left + (i * (right - left)) / (points.length - 1),
    y = (v) => bottom - (v / (unit * 4)) * (bottom - top);
  const split = boundary < 0 ? points.length : boundary;
  const actual = line(
    points.slice(0, split).map((d, i) => [x(i), y(d.actual)]),
  );
  const future = points.slice(split);
  const forecast = line([
    [x(split - 1), y(points[split - 1].actual)],
    ...future.map((d, i) => [x(i + split), y(d.forecast)]),
  ]);
  const band =
    line(future.map((d, i) => [x(i + split), y(d.high)])) +
    line(future.map((d, i) => [x(i + split), y(d.low)]).reverse()).replace(
      "M",
      "L",
    ) +
    "Z";
  const ticks = width < 440 ? 4 : 7;
  const d = points[hover];
  const blue = "#3569fa",
    purple = "#8956f6";
  return (
    <div
      className="plot"
      ref={ref}
      onPointerLeave={() => setHover(null)}
      onPointerMove={(e) =>
        setHover(
          Math.min(
            points.length - 1,
            Math.max(
              0,
              Math.round(
                ((e.clientX - ref.current.getBoundingClientRect().left - left) /
                  (right - left)) *
                  (points.length - 1),
              ),
            ),
          ),
        )
      }
    >
      <svg
        width="100%"
        height={height}
        role="img"
        aria-label={
          inventory ? "Simulated inventory levels" : "Demand in units by day"
        }
      >
        <defs>
          <linearGradient id={id} x2="0" y2="1">
            <stop stopColor={blue} stopOpacity=".16" />
            <stop offset="1" stopColor={blue} stopOpacity=".008" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((n) => (
          <g key={n}>
            <text textAnchor="end" x={left - 10} y={y(unit * n) + 4}>
              {unit * n >= 10000
                ? num((unit * n) / 1000) + "k"
                : num(
                    unit * n,
                    Number.isInteger(unit * n) ? 0 : unit < 1 ? 2 : 1,
                  )}
            </text>
            <line
              x1={left}
              x2={right}
              y1={y(n * unit)}
              y2={y(n * unit)}
              stroke="#e3e7f0"
              strokeDasharray={n ? "4 4" : "0"}
            />
          </g>
        ))}
        {Array.from({ length: ticks }, (_, i) =>
          Math.round((i * (points.length - 1)) / (ticks - 1)),
        ).map((n, i) => (
          <text
            key={i}
            textAnchor={i === ticks - 1 ? "end" : i === 0 ? "start" : "middle"}
            x={x(n)}
            y={height - 7}
          >
            {points[n].date ? date(points[n].date) : "Day " + (n + 1)}
          </text>
        ))}
        <path
          d={actual + " L" + x(split - 1) + " " + bottom + " H" + left + "Z"}
          fill={"url(#" + id + ")"}
        />
        <path d={actual} fill="none" stroke={blue} strokeWidth={2.35} />
        {!inventory && (
          <>
            <line
              x1={x(split - 1)}
              x2={x(split - 1)}
              y1={top}
              y2={bottom}
              stroke="#a2acca"
              strokeDasharray="4 4"
            />
            <path d={band} fill="#8956f6" fillOpacity=".15" />
            <path
              d={forecast}
              fill="none"
              stroke={purple}
              strokeLinecap="round"
              strokeDasharray="5 5"
              strokeWidth={2.4}
            />
            <circle
              cx={x(split - 1)}
              cy={y(points[split - 1].actual)}
              r={4.2}
              fill={blue}
              stroke="white"
              strokeWidth={1.5}
            />
          </>
        )}
        {d && (
          <>
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={top}
              y2={bottom}
              stroke="#9da7ba"
            />
            <circle
              r={4}
              cx={x(hover)}
              cy={y(d.actual ?? d.forecast)}
              fill={d.actual != null ? blue : purple}
              stroke="white"
            />
          </>
        )}
      </svg>
      {d && (
        <div
          className="tooltip"
          style={{ left: Math.max(0, Math.min(width - 175, x(hover) + 10)) }}
        >
          {inventory ? "Day " + (hover + 1) : date(d.date, true)}
          <strong>
            {inventory
              ? "On hand"
              : d.imputed
                ? "Filled demand"
                : d.actual != null
                  ? "Actual"
                  : "Forecast"}{" "}
            · {num(d.actual ?? d.forecast, 1)}
          </strong>
          {d.high != null && (
            <>
              P10–90 · {num(d.low)} – {num(d.high)}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function DemandChart({ r, large = false }) {
  const [days, set] = useState(42),
    [sku, select] = useState(-1);
  const points = pointsOf(r, sku).slice(-28 - days);
  return (
    <section className="chart">
      <div className="section-title">
        <h2>Demand forecast</h2>
        <div className="tools">
          <Select label="Product" value={sku} set={(v) => select(Number(v))}>
            <option value={-1}>All SKUs</option>
            {r.profile.items.map((s, i) => (
              <option key={i} value={i}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select
            label="History length"
            value={days}
            set={(v) => set(Number(v))}
          >
            {[14, 28, 42, 84, 168].map((n) => (
              <option key={n} value={n}>
                {n + 28} days
              </option>
            ))}
          </Select>
        </div>
      </div>
      <div className="legend">
        <span>
          <i />
          Actual demand
        </span>
        <span>
          <i />
          Forecast
        </span>
        <span>
          <i />
          80% interval
        </span>
      </div>
      <Plot points={points} height={large ? 320 : 233} />
      {large && (
        <p>
          Daily units · {days} historical days and 28 forecast days ·{" "}
          {r.selected}. The shaded band shows simulated 10th to 90th
          percentiles.
        </p>
      )}
    </section>
  );
}
export function Levels({ result }) {
  return (
    <section className="chart">
      <h2>Closing inventory</h2>
      <p>Average units on hand by day · Optimized policy</p>
      <Plot points={result.levels.map((actual) => ({ actual }))} inventory />
    </section>
  );
}
export function Health({ r, go }) {
  const items = rowsOf(r),
    counts = statuses.map((s) => items.filter((i) => i.status === s).length);
  let start = 0;
  return (
    <section className="health">
      <div className="section-title">
        <h2>Inventory health</h2>
        <button
          className="plain"
          aria-label="View inventory"
          onClick={() => go("Inventory")}
        >
          <ArrowRight size={18} />
        </button>
      </div>
      <div className="donut">
        <svg
          viewBox="0 0 120 120"
          role="img"
          aria-label="Inventory health by SKU"
        >
          {counts.map((v, i) => {
            const size = (v / items.length) * 100,
              offset = start;
            start += size;
            return v ? (
              <circle
                key={i}
                cx="60"
                cy="60"
                r="51"
                pathLength="100"
                strokeWidth="13"
                stroke={colors[i]}
                strokeDasharray={
                  Math.max(0.1, size - (size === 100 ? 0 : 0.7)) + " 100"
                }
                strokeDashoffset={-offset}
                fill="none"
                transform="rotate(-90 60 60)"
              />
            ) : null;
          })}
        </svg>
        <div>
          <strong>{items.length}</strong>Total SKUs
        </div>
      </div>
      <div className="health-list">
        {statuses.map((s, i) => (
          <button className="plain" key={s} onClick={() => go("Inventory", s)}>
            <i style={{ background: colors[i] }} />
            {s}
            <b>{counts[i]}</b>
          </button>
        ))}
      </div>
    </section>
  );
}
