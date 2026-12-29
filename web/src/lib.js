export const num = (v, n = 0) =>
  v == null
    ? "—"
    : Number(v).toLocaleString("en-US", {
        minimumFractionDigits: n,
        maximumFractionDigits: n,
      });
export const pct = (v) => (v == null ? "—" : num(v, 1) + "%");
export const money = (v, n = 0) => "$" + num(v, n);
export const date = (v, year = false) =>
  new Date(v + "T00:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(year ? { year: "numeric" } : {}),
  });
export const sum = (arr) => arr.reduce((s, a) => s + a, 0);
export const statuses = ["Healthy", "Low stock", "Critical", "Excess"];
export const colors = ["#19b987", "#f3ab38", "#ef6471", "#8c87ed"];
export const datasets = {
  demo: "Synthetic demo",
  m5: "M5 retail sales",
  custom: "Imported data",
};
export const rowsOf = (r) =>
  r.plan.items.map((x, i) => ({ ...r.profile.items[i], ...x, i }));
export const pointsOf = (r, sku = -1) =>
  r.timeline.map((t) => {
    const pick = (a) => (sku === -1 ? sum(a) : a[sku]);
    return t.actual
      ? {
          date: t.date,
          actual: pick(t.actual),
          imputed: sku === -1 ? t.imputed.some(Boolean) : t.imputed[sku],
        }
      : {
          date: t.date,
          forecast: pick(t.forecast),
          low: t.low[sku + 1],
          high: t.high[sku + 1],
        };
  });
export const policies = ["Optimized", "Order up to", "Reorder + EOQ"];
export function exportData(r, kind) {
  const base = {
    source: r.profile.source,
    run: r.id,
    inventory_outcomes_simulated: true,
  };
  let rows;
  if (kind === "Demand forecast")
    rows = r.timeline.flatMap((t) =>
      r.profile.items.map(({ sku }, i) => ({
        date: t.date,
        sku,
        actual: t.actual?.[i],
        imputed: t.imputed?.[i],
        forecast: t.forecast?.[i],
        p10: t.low?.[i + 1],
        p90: t.high?.[i + 1],
      })),
    );
  else if (kind === "Model scores")
    rows = Object.entries(r.scores).flatMap(([model, s]) =>
      Object.entries(s).map(([split, m]) => ({ model, split, ...m })),
    );
  else if (kind === "Simulations")
    rows = ["plan", "history"].flatMap((mode) =>
      policies.map((policy) => ({
        mode,
        policy,
        ...Object.fromEntries(
          Object.entries(r[mode].outcomes[policy]).filter(
            ([, v]) => !Array.isArray(v),
          ),
        ),
      })),
    );
  else
    rows = rowsOf(r).map(({ i, ...row }) => ({
      inventory_source: r.inventory_source,
      ...row,
      supplier: row.supplier + 1,
    }));
  const keys = Object.keys({ ...base, ...rows[0] });
  function escape(v) {
    let s = String(v ?? "");
    if (typeof v === "string" && /^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  }
  const csv = [
    keys.join(","),
    ...rows.map((row) =>
      keys.map((k) => escape({ ...base, ...row }[k])).join(","),
    ),
  ].join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
  );
  link.download =
    "optiflow-" +
    r.dataset +
    "-" +
    kind.toLowerCase().replaceAll(" ", "-") +
    ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
