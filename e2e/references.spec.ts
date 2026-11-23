import { expect, test } from "@playwright/test";
import { diskFiles, freshLibrary, newPresentation, save } from "./helpers";

const SRC = "flowchart LR\n  A --> B --> C --> D";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await freshLibrary(page);
});

test("references: add, validate, edit, open safely, remove, persist", async ({ page }) => {
  await newPresentation(page, "refs", SRC);
  await page.getByRole("tab", { name: "References" }).click();

  await page.getByLabel("Reference URL").fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Only http and https");
  await page.getByLabel("Reference URL").fill("example.com");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("full URL");
  await expect(page.getByTestId("reference")).toHaveCount(0);

  await page.getByLabel("Reference URL").fill("https://docs.example.com/guide");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("reference")).toHaveCount(1);
  await expect(page.getByLabel("Label of docs.example.com")).toHaveValue("docs.example.com");

  await page.getByLabel("Reference label").fill("Runbook");
  await page.getByLabel("Reference URL").fill("https://wiki.example.com/runbook");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("reference")).toHaveCount(2);

  const link = page.getByRole("link", { name: "Open Runbook" });
  await expect(link).toHaveAttribute("href", "https://wiki.example.com/runbook");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");

  // editing: a bad URL shows an error and the last valid link is kept
  const url = page.getByLabel("URL of Runbook");
  await url.fill("javascript:alert(1)");
  await expect(page.getByRole("alert")).toContainText("last valid link is kept");
  await expect(link).toHaveAttribute("href", "https://wiki.example.com/runbook");
  await url.fill("https://wiki.example.com/runbook-v2");
  await expect(link).toHaveAttribute("href", "https://wiki.example.com/runbook-v2");
  await page.getByLabel("Label of Runbook").fill("Runbook v2");

  await page.getByRole("button", { name: "Remove docs.example.com" }).click();
  await expect(page.getByTestId("reference")).toHaveCount(1);

  await save(page);
  expect(JSON.parse((await diskFiles(page))["refs.json"]).references).toMatchObject([
    { label: "Runbook v2", url: "https://wiki.example.com/runbook-v2" },
  ]);
  await page.reload();
  await page.getByRole("tab", { name: /References/ }).click();
  await expect(page.getByLabel("URL of Runbook v2")).toHaveValue("https://wiki.example.com/runbook-v2");
});
