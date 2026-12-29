import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";

const button = (p, name) => p.getByRole("button", { name, exact: true });
async function capture(page, name) {
  if (!process.env.SCREENSHOTS) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: "../docs/" + name + ".png",
    animations: "disabled",
  });
}
test("plan, inspect, export and restore", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await capture(page, "overview");
  await page.locator("tbody tr").first().click();
  await expect(page.getByText("Economic order quantity")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Critical/ }).click();
  await expect(page.getByLabel("Stock status")).toHaveValue("Critical");
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await button(page, "Demand forecast").click();
  await page.getByLabel("Product", { exact: true }).selectOption("1");
  await page.getByLabel("History length").selectOption("84");
  await button(page, "Rolling validation").click();
  await button(page, "Model evaluation").click();
  await expect(page.getByText("Model comparison")).toBeVisible();
  await button(page, "Simulations").click();
  await capture(page, "simulation");
  await button(page, "Historical replay").click();
  await expect(page.getByText(/One replay/)).toBeVisible();
  await button(page, "Purchasing").click();
  await button(page, "Adjust scenario").click();
  await page.getByLabel("Capacity (units)").fill("10");
  await button(page, "Run scenario").click();
  await expect(page.getByRole("alert")).toContainText("opening inventory");
  await page.getByLabel("Capacity (units)").fill("12000");
  await page.getByLabel("Purchase budget ($)").fill("17500");
  await button(page, "Run scenario").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/\/ \$17,500/)).toBeVisible();
  await page.reload();
  await button(page, "Purchasing").click();
  await expect(page.getByText(/\/ \$17,500/)).toBeVisible();
  for (const kind of [
    "Inventory plan",
    "Demand forecast",
    "Model scores",
    "Simulations",
  ]) {
    await button(page, "Export CSV").click();
    const download = page.waitForEvent("download");
    await page.locator(".popup").getByText(kind, { exact: true }).click();
    const csv = await fs.readFile(await (await download).path(), "utf8");
    expect(csv).toContain("Synthetic demo");
    expect(csv.split("\n").length).toBeGreaterThan(4);
  }
  await button(page, "Data explorer").click();
  await expect(page.getByText("Demand profile")).toBeVisible();
  await page.getByRole("button", { name: /Dataset Synthetic demo/ }).click();
  if (await button(page, "M5 retail sales").count()) {
    await button(page, "M5 retail sales").click();
    await expect(page.getByText(/M5 · CA_1/)).toBeVisible();
    await button(page, "Model evaluation").click();
    await expect(page.locator(".chosen").locator("..")).toContainText(
      "Moving average",
    );
    await capture(page, "m5");
  }
  expect(errors).toEqual([]);
});
test("compact navigation and layout", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await button(page, "Navigation").click();
  await button(page, "Inventory").click();
  await expect(page.getByText("Stock by SKU", { exact: false })).toBeVisible();
  await button(page, "Navigation").click();
  await button(page, "Overview").click();
  await expect(page.locator("aside")).not.toHaveClass("visible");
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await capture(page, "mobile");
});
