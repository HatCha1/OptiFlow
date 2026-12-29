import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  ChartSpline,
  Boxes,
  ShoppingCart,
  FlaskConical,
  ChartColumn,
  Database,
  BookOpen,
  Download,
  SlidersHorizontal,
  ChevronDown,
  CalendarDays,
  X,
  Menu,
  Check,
  LoaderCircle,
  FileSpreadsheet,
  Layers3,
  TriangleAlert,
} from "lucide-react";
import "@fontsource-variable/inter";
import "./styles.css";
import { datasets, date, exportData } from "./lib";
import { Metrics, Health, DemandChart } from "./Charts";
import {
  Models,
  StockTable,
  Detail,
  Simulation,
  Resources,
  DataView,
} from "./Views";

const groups = [
  [
    "Planning",
    [
      ["Overview", LayoutDashboard],
      ["Demand forecast", ChartSpline],
      ["Inventory", Boxes],
      ["Purchasing", ShoppingCart],
    ],
  ],
  [
    "Analysis",
    [
      ["Simulations", FlaskConical],
      ["Model evaluation", ChartColumn],
      ["Data explorer", Database],
    ],
  ],
];
const settings = [
  ["budget", "Purchase budget ($)", 0, 1000000000, 1],
  ["capacity", "Capacity (units)", 1, 100000000, 1],
  ["supplier_limit", "Units per supplier", 0, 10000000, 1],
  ["lead_shift", "Extra lead days", -2, 14, 1],
  ["demand_factor", "Demand multiplier", 0.5, 2, 0.01],
  ["penalty", "Lost sale ($/unit)", 0.1, 100, 0.01],
  ["holding", "Annual holding rate", 0.01, 2, 0.01],
  ["order_fee", "Order fee ($/SKU)", 0, 500, 0.01],
  ["service", "Safety stock quantile", 0.5, 0.999, 0.001],
];
function Modal({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal-content">
        <div className="section-title">
          <h2>{title}</h2>
          <button aria-label="Close" className="plain" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Guide() {
  return (
    <article>
      <h3>Reading the overview</h3>
      <p>
        Forecast demand compares the next 28 days with the last 28. Service
        level is the fraction of units filled. Cost includes holding, order fees
        and lost sales. Both are simulated against the order-up-to baseline. A
        change in service is in percentage points (pp).
      </p>
      <h3>Inventory health</h3>
      <p>
        Critical items may sell out before delivery. Low stock is at or below
        the reorder point. Excess exceeds the 28-day forecast. Select a row to
        inspect supplier terms and recommended quantities.
      </p>
      <h3>Planning assumptions</h3>
      <p>
        One order per SKU can arrive after its lead time. No backorders are
        allowed. Stock and supplier terms are illustrative unless supplied by an
        inventory snapshot. Historical replay always uses assumed terms. The
        safety stock quantile affects reorder controls and the EOQ baseline. The
        optimizer minimizes expected cost without a service guarantee.
      </p>
      <h3>Data and scenarios</h3>
      <p>
        Choose an available dataset in the sidebar. Changing data starts a
        default plan. Run a scenario to save the result at a unique URL.
        Exported recommendations never place orders.
      </p>
    </article>
  );
}
function App() {
  const [page, setPage] = useState("Overview"),
    [filter, setFilter] = useState(),
    [r, setRun] = useState(null);
  const [modal, show] = useState(""),
    [detail, inspect] = useState(null),
    [menu, toggle] = useState(""),
    [nav, open] = useState(false);
  const [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [health, setHealth] = useState();
  function close() {
    show("");
    inspect(null);
    fail("");
  }
  function go(p, status) {
    setPage(p);
    setFilter(status);
    open(false);
    toggle("");
    window.scrollTo(0, 0);
  }
  async function run(dataset, config = {}, saved = null) {
    wait(true);
    fail("");
    toggle("");
    open(false);
    try {
      const res = await fetch(
        saved ? "/api/runs/" + saved : "/api/plan?dataset=" + dataset,
        saved
          ? {}
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(config),
            },
      );
      const value = await res.json();
      if (!res.ok)
        throw Error(
          typeof value.detail === "string"
            ? value.detail
            : value.detail?.[0]?.msg || "Calculation failed.",
        );
      setRun(value);
      close();
      window.history.replaceState(null, "", "?run=" + value.id);
      if (dataset !== r?.dataset) go("Overview");
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((h) => {
        setHealth(h);
        run(h.default, {}, new URLSearchParams(location.search).get("run"));
      })
      .catch(() => fail("Could not reach the OptiFlow API."));
    function clear(e) {
      if (!e.target.closest?.(".dropdown")) toggle("");
    }
    function esc(e) {
      if (e.key === "Escape") {
        toggle("");
        open(false);
      }
    }
    document.addEventListener("click", clear);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("click", clear);
      document.removeEventListener("keydown", esc);
    };
  }, []);
  if (!r)
    return (
      <div className="loading">
        <img src="/logo.svg" width="46" />
        <h2>OptiFlow</h2>
        {error ? (
          <>
            <p>{error}</p>
            <button onClick={() => location.assign("/")}>
              Load default plan
            </button>
            {health && (
              <button onClick={() => run("demo")}>Use synthetic demo</button>
            )}
          </>
        ) : (
          <>
            <LoaderCircle className="spin" />
            Preparing your forecast…
          </>
        )}
      </div>
    );
  const isOverview = page === "Overview";
  const problem = error && (
    <div className="error" role="alert">
      <TriangleAlert size={17} />
      {error}
      <button className="plain" onClick={() => fail("")}>
        <X size={16} />
      </button>
    </div>
  );
  return (
    <>
      {nav && <div className="shade" onClick={() => open(false)} />}
      <aside className={nav ? "visible" : ""}>
        <div className="brand">
          <img src="/logo.svg" width="35" alt="" />
          OptiFlow
        </div>
        {groups.map(([name, links]) => (
          <nav key={name}>
            <small>{name}</small>
            {links.map(([p, Icon]) => (
              <button
                key={p}
                className={p === page ? "current" : ""}
                onClick={() => go(p)}
              >
                <Icon />
                {p}
              </button>
            ))}
          </nav>
        ))}
        <div className="footer">
          <button
            className="plain help"
            onClick={() => {
              show("Planning guide");
              open(false);
            }}
          >
            <BookOpen size={18} />
            Planning guide
          </button>
          <div className="dropdown dataset">
            <button
              onClick={() => toggle(menu === "dataset" ? "" : "dataset")}
              aria-expanded={menu === "dataset"}
            >
              <span>
                <Database size={18} />
              </span>
              <div>
                <small>Dataset</small>
                {datasets[r.dataset]}
              </div>
              <ChevronDown size={15} />
            </button>
            {menu === "dataset" && (
              <div className="popup">
                {health.datasets.map((key) => (
                  <button
                    disabled={busy}
                    key={key}
                    onClick={() => (key === r.dataset ? toggle("") : run(key))}
                  >
                    {datasets[key]}
                    {key === r.dataset && <Check size={15} />}
                  </button>
                ))}
                <button onClick={() => go("Data explorer")}>
                  View data profile
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>
      <main>
        <div className="content">
          <header>
            <div>
              <div className="title">
                <button
                  className="plain hamburger"
                  aria-label="Navigation"
                  onClick={() => open(true)}
                >
                  <Menu />
                </button>
                <h1>{page}</h1>
              </div>
              <div className="subtitle">
                <CalendarDays size={15} />
                {date(r.timeline.at(-28).date)} –{" "}
                {date(r.timeline.at(-1).date, true)}
                <span />
                28-day simulation
              </div>
            </div>
            <div className="actions">
              <div className="dropdown">
                <button
                  onClick={() => toggle(menu === "export" ? "" : "export")}
                  aria-expanded={menu === "export"}
                >
                  <Download />
                  Export CSV
                  <ChevronDown size={14} />
                </button>
                {menu === "export" && (
                  <div className="popup">
                    {[
                      "Inventory plan",
                      "Demand forecast",
                      "Model scores",
                      "Simulations",
                    ].map((k) => (
                      <button
                        key={k}
                        onClick={() => {
                          exportData(r, k);
                          toggle("");
                        }}
                      >
                        <FileSpreadsheet size={16} />
                        {k}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                className="primary"
                disabled={busy}
                onClick={() => show("Adjust scenario")}
              >
                <SlidersHorizontal />
                Adjust scenario
              </button>
            </div>
          </header>
          {busy && !modal && (
            <div className="pending">
              <LoaderCircle className="spin" size={17} />
              Calculating plan…
            </div>
          )}
          {!modal && problem}
          {isOverview && (
            <>
              <Metrics r={r} />
              <div className="grid">
                <DemandChart r={r} />
                <Health r={r} go={go} />
              </div>
            </>
          )}
          {page === "Demand forecast" && (
            <>
              <DemandChart large r={r} />
              <Models r={r} />
            </>
          )}
          {page === "Purchasing" && <Resources r={r} />}
          {["Overview", "Inventory", "Purchasing"].includes(page) && (
            <StockTable
              key={page + filter + r.id}
              r={r}
              mode={page}
              initial={filter}
              go={go}
              detail={inspect}
            />
          )}
          {page === "Model evaluation" && <Models r={r} />}
          {page === "Simulations" && <Simulation r={r} />}
          {page === "Data explorer" && <DataView r={r} />}
          <footer>
            <Layers3 size={15} />
            {r.profile.source} · Inventory and business outcomes are simulated.
            Baseline uses the order-up-to policy.
          </footer>
        </div>
      </main>
      {detail && (
        <Modal title="SKU details" close={close}>
          <Detail item={detail} r={r} />
        </Modal>
      )}
      {modal && (
        <Modal title={modal} close={() => !busy && close()}>
          {modal === "Planning guide" ? (
            <Guide />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  r.dataset,
                  Object.fromEntries(
                    [...new FormData(e.currentTarget)].map(([k, v]) => [
                      k,
                      Number(v),
                    ]),
                  ),
                );
              }}
            >
              <p>
                Recalculate the 28-day plan for {r.profile.source}. Rates are
                fractions. The safety stock quantile controls the reorder
                policy.
              </p>
              <div className="fields">
                {settings.map(([k, label, min, max, step]) => (
                  <label key={k}>
                    {label}
                    <input
                      type="number"
                      name={k}
                      defaultValue={r.config[k]}
                      min={min}
                      max={max}
                      step={step}
                      required
                    />
                  </label>
                ))}
              </div>
              {problem}
              <div className="section-title">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(r.dataset)}
                >
                  Restore defaults
                </button>
                <button disabled={busy} className="primary">
                  {busy ? (
                    <>
                      <LoaderCircle className="spin" />
                      Calculating…
                    </>
                  ) : (
                    "Run scenario"
                  )}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
