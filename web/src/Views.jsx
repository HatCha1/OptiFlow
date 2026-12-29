import React, { useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  Search,
  Package,
  CheckCircle2,
} from "lucide-react";
import { Select, Levels } from "./Charts";
import {
  date,
  num,
  money,
  pct,
  colors,
  statuses,
  policies,
  rowsOf,
  sum,
} from "./lib";

function Product({ row: r, synthetic }) {
  const tint = [
    "#945630",
    "#649bda",
    "#1e9d94",
    "#769648",
    "#e89326",
    "#844d3e",
    "#c4975f",
    "#ce694e",
    "#4d9667",
    "#713c33",
    "#45b1bf",
    "#e79b25",
  ][r.i % 12];
  const carton = [1, 2, 5, 10].includes(r.i);
  return (
    <div className="product">
      <div style={{ background: tint + "18", color: tint }}>
        {synthetic ? (
          <svg width="28" height="31" viewBox="0 0 28 32" fill="currentColor">
            <path
              d={
                carton
                  ? "M9 3H19L22 9V29H6V9Z"
                  : "M5 3H23L21 10L24 28Q14 30 4 28L7 10Z"
              }
            />
            <path
              d={carton ? "M6 9H22L19 4H9Z" : "M6 5H22V7H6Z"}
              fill="#fff"
              opacity=".55"
            />
            <path d="M17 9L21 9L22 28L18 29Z" fill="#000" opacity=".12" />
            <rect x="7" y="12" width="12" height="10" rx="1" fill="#fff9eb" />
            <path d="M10 18Q9 13 16 14Q17 20 10 18Z" />
            <path d="M10 20H16" stroke="currentColor" />
          </svg>
        ) : (
          <Package size={20} />
        )}
      </div>
      <div>
        <b>{r.name}</b>
        <small>{r.sku}</small>
      </div>
    </div>
  );
}
export function StockTable({ r, mode, go, initial = "All statuses", detail }) {
  const [filter, set] = useState(initial),
    [query, search] = useState("");
  const overview = mode === "Overview",
    inventory = mode === "Inventory";
  const all = rowsOf(r);
  const list = all
    .filter(
      (i) =>
        (inventory || i.order > 0) &&
        (filter === "All statuses" || i.status === filter) &&
        (i.sku + " " + i.name).toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) => (a.cover ?? Infinity) - (b.cover ?? Infinity));
  return (
    <section className="table-section">
      <div className="section-title">
        <h2>
          {inventory ? "Stock by SKU" : "Purchase recommendations"}{" "}
          <em>{list.length}</em>
        </h2>
        {overview ? (
          <button className="plain link" onClick={() => go("Purchasing")}>
            View all <ArrowRight size={15} />
          </button>
        ) : (
          <div className="tools">
            <label className="search">
              <Search size={15} />
              <input
                placeholder="Search SKUs"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <Select label="Stock status" value={filter} set={set}>
              {["All statuses", ...statuses].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </div>
        )}
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Stock status</th>
              <th>On hand</th>
              <th>Days of cover</th>
              {inventory ? (
                <>
                  <th>Safety stock</th>
                  <th>Reorder point</th>
                  <th>EOQ</th>
                </>
              ) : (
                <>
                  <th>Order qty</th>
                  <th>Order cost</th>
                </>
              )}
              <th />
            </tr>
          </thead>
          <tbody>
            {list.slice(0, overview ? 5 : undefined).map((i) => (
              <tr className="clickable" key={i.sku} onClick={() => detail(i)}>
                <td>
                  <Product row={i} synthetic={r.dataset === "demo"} />
                </td>
                <td>
                  <span className={"status s" + statuses.indexOf(i.status)}>
                    <i
                      style={{ background: colors[statuses.indexOf(i.status)] }}
                    />
                    {i.status}
                  </span>
                </td>
                <td>{num(i.stock)}</td>
                <td>{num(i.cover, 1)}</td>
                {inventory ? (
                  <>
                    <td>{num(i.safety)}</td>
                    <td>{num(i.reorder)}</td>
                    <td>{num(i.eoq)}</td>
                  </>
                ) : (
                  <>
                    <td>
                      <b>{num(i.order)}</b>
                    </td>
                    <td>{money(i.spend)}</td>
                  </>
                )}
                <td>
                  <button
                    aria-label={"Details for " + i.name}
                    className="plain"
                  >
                    <ChevronRight size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && (
        <p className="empty">
          No {inventory ? "items" : "recommended orders"} match this view.
        </p>
      )}
    </section>
  );
}

export function Detail({ item: i, r }) {
  return (
    <>
      <Product row={i} synthetic={r.dataset === "demo"} />
      <div className="facts">
        {[
          ["Stock status", i.status],
          ["Units on hand", num(i.stock)],
          ["28-day forecast", num(i.forecast)],
          ["Days of cover", num(i.cover, 1)],
          ["Safety stock", num(i.safety)],
          ["Reorder point", num(i.reorder)],
          ["Economic order quantity", num(i.eoq)],
          ["Supplier", "Supplier " + (i.supplier + 1)],
          ["Lead time", i.lead + " days"],
          ["Case pack", i.pack + " units"],
          ["Order limits", i.minimum + " – " + i.maximum],
          ["Unit price", money(i.price, 2)],
          ["Recommended quantity", num(i.order)],
          ["Purchase spend", money(i.spend)],
        ].map(([k, v]) => (
          <div key={k}>
            {k}
            <b>{v}</b>
          </div>
        ))}
      </div>
      <p>
        {i.status === "Critical"
          ? "Demand before delivery exceeds stock. Even an immediate order may leave unmet demand. "
          : ""}
        {r.inventory_source} for stock and supplier terms. No orders have been
        placed.
      </p>
    </>
  );
}

function Table({ title, headers, rows, children }) {
  return (
    <section className="table-section">
      <div className="section-title">
        <h2>{title}</h2>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((v, j) => (
                  <td key={j}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {children}
    </section>
  );
}
export function Models({ r }) {
  const [split, set] = useState("test");
  const scores = Object.entries(r.scores).sort(
    (a, b) => a[1][split].mae - b[1][split].mae,
  );
  return (
    <>
      <div className="tabs">
        {["test", "validation"].map((v) => (
          <button
            key={v}
            onClick={() => set(v)}
            className={v === split ? "active" : ""}
          >
            {v === "test" ? "Holdout test" : "Rolling validation"}
          </button>
        ))}
      </div>
      <Table
        title="Model comparison"
        headers={["Forecast model", "MAE", "RMSE", "WAPE", "Observations"]}
        rows={scores.map(([name, m]) => [
          <>
            {name}{" "}
            {name === r.selected && (
              <span className="chosen">
                <CheckCircle2 size={13} />
                Selected
              </span>
            )}
          </>,
          num(m[split].mae, 3),
          num(m[split].rmse, 3),
          pct(m[split].wape),
          num(m[split].n),
        ])}
      >
        <p>
          Selected by lowest pooled validation MAE. Test scores use the final 28
          days, {date(r.timeline.at(-56).date)} – {date(r.profile.end, true)}.
          Lower errors are better. WAPE is undefined at zero total demand. The
          selected model’s 80% interval covered {pct(r.test_coverage)} of
          observed test SKU-days.
        </p>
      </Table>
      <Table
        title="Rolling validation · MAE"
        headers={[
          "Training window",
          "Validation window",
          ...scores.map(([m]) => m),
        ]}
        rows={r.folds.map((f) => [
          date(f.train_start) + " – " + date(f.train_end, true),
          date(f.start) + " – " + date(f.end, true),
          ...scores.map(([name]) => num(f.scores[name].mae, 3)),
        ])}
      />
    </>
  );
}
export function Simulation({ r }) {
  const [mode, set] = useState("plan");
  const group = r[mode],
    o = group.outcomes.Optimized;
  return (
    <>
      <div className="tabs">
        <button
          className={mode === "plan" ? "active" : ""}
          onClick={() => set("plan")}
        >
          Uncertain demand
        </button>
        <button
          className={mode === "history" ? "active" : ""}
          onClick={() => set("history")}
        >
          Historical replay
        </button>
      </div>
      <Table
        title="Simulated policy comparison"
        headers={[
          "Policy",
          "Total cost",
          "Fill rate",
          "Stockout rate",
          "Turnover",
          "Units lost",
          "Spend",
        ]}
        rows={policies.map((name) => {
          const v = group.outcomes[name];
          return [
            name,
            money(v.cost, 2),
            pct(v.service),
            pct(v.stockout_rate),
            v.turnover == null ? "—" : num(v.turnover, 2) + "×",
            num(v.lost, 1),
            money(v.spend),
          ];
        })}
      >
        <p>
          {mode === "plan"
            ? "Means over 512 new demand paths."
            : "One replay on the last 28 days with " +
              r.test_imputed +
              " filled SKU-days. Orders use only earlier data."}{" "}
          Turnover covers one cycle. Stockout rate counts SKU-days with lost
          sales.
        </p>
      </Table>
      <div className="grid">
        <Levels result={o} />
        <section>
          <h2>Optimized cost</h2>
          <div className="facts">
            {[
              ["Holding", o.holding],
              ["Ordering", o.ordering],
              ["Lost sales", o.stockout_cost],
              ["Total", o.cost],
              ["90th percentile", o.p90],
              ["Solver objective", group.objective],
            ].map(([k, v]) => (
              <div key={k}>
                {k}
                <b>{money(v, 2)}</b>
              </div>
            ))}
          </div>
          <p>The solver uses a separate 128-path sample.</p>
        </section>
      </div>
      {mode === "plan" && (
        <Table
          title="Sensitivity analysis"
          headers={[
            "Reoptimized scenario",
            "Cost",
            "Fill rate",
            "Stockout rate",
            "Purchase spend",
          ]}
          rows={r.sensitivity.map((s) => [
            s.label,
            money(s.cost, 2),
            pct(s.service),
            pct(s.stockout_rate),
            money(s.spend),
          ])}
        >
          <p>
            Each case varies one input within supported limits and uses the same
            random draws.
          </p>
        </Table>
      )}
    </>
  );
}

export function Resources({ r }) {
  const o = r.plan.outcomes.Optimized,
    c = r.config;
  return (
    <section>
      <h2>Allocation limits</h2>
      <div className="limits">
        {[
          ["Purchase budget", o.spend, c.budget, money],
          [
            "Reserved capacity",
            sum(r.plan.items.map((i) => i.stock)) + o.units,
            c.capacity,
            num,
          ],
          ...Array.from(new Set(r.plan.items.map((i) => i.supplier)))
            .sort((a, b) => a - b)
            .map((j) => [
              "Supplier " + (j + 1),
              sum(
                r.plan.items
                  .filter((i) => i.supplier === j)
                  .map((i) => i.order),
              ),
              c.supplier_limit,
              num,
            ]),
        ].map(([k, v, m, f]) => (
          <div key={k}>
            <strong>{k}</strong>
            <progress value={v} max={m || 1} />
            {f(v)} / {f(m)}
          </div>
        ))}
      </div>
      <p>
        Capacity reserves space for all purchases plus opening stock. Purchase
        spend is separate from holding, ordering and lost-sales costs.
      </p>
    </section>
  );
}

export function DataView({ r }) {
  const p = r.profile;
  return (
    <>
      <section>
        <h2>
          {p.source} · {num(p.days)} days
        </h2>
        <p>
          {date(p.start, true)} – {date(p.end, true)} · {num(p.observed)}{" "}
          observed SKU-days · {num(p.zeros)} zero sales · {num(p.missing)}{" "}
          filled gaps
        </p>
        <div className="week">
          {p.weekday.map((v, i) => (
            <div key={i}>
              <b>{num(v, 2)}</b>
              <div
                style={{
                  height: (100 * (v || 0)) / (Math.max(...p.weekday) || 1),
                }}
              />
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i]}
            </div>
          ))}
        </div>
        <p>Mean daily units per SKU by weekday, excluding missing records.</p>
      </section>
      <Table
        title="Demand profile"
        headers={[
          "SKU",
          "Product",
          "Daily mean",
          "Std. deviation",
          "Zero days",
          "Missing days",
        ]}
        rows={p.items.map((i) => [
          i.sku,
          i.name,
          num(i.mean, 2),
          num(i.sd, 2),
          i.zero_days,
          i.missing,
        ])}
      >
        <p>
          Gaps use the last known value, or zero before the first observation.
          Missing targets are excluded from forecast accuracy measures.
        </p>
      </Table>
    </>
  );
}
