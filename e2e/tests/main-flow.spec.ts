import { expect, test } from "@playwright/test";

test("Aoife orders the worked example with HOME15, a failed then a successful payment, and sees it as Paid", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /aoife\.murphy@example\.com/ }).click();
  await expect(page).toHaveURL(/\/products$/);
  await expect(page.getByRole("navigation", { name: "Main" })).toContainText("Shopping as Aoife Murphy");

  for (const product of ["Oak Dining Table", "Noise-Cancelling Headphones"]) {
    await page
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { name: product }) })
      .getByRole("button", { name: "Add to cart" })
      .click();
  }
  await page.getByRole("link", { name: "Cart, 2 products" }).click();
  await expect(page).toHaveURL(/\/cart$/);

  await page.getByRole("button", { name: /HOME15/ }).click();
  const summary = page.locator("aside");
  await expect(summary.getByText("HOME15 – 15% off furniture")).toBeVisible();
  await expect(summary.getByText("€1,035.22")).toBeVisible();

  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(/\/orders\/[^/]+\/pay$/);
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(/Order #\d+/);
  const orderNumber = (await heading.textContent())!.replace("Order ", "");
  await expect(page.getByRole("heading", { name: "Pay €1,035.22" })).toBeVisible();

  await page.getByRole("button", { name: "Simulate failed payment" }).click();
  await expect(page.getByRole("alert")).toContainText("Payment failed: Card declined (simulated).");
  await expect(page.getByRole("button", { name: "Simulate successful payment" })).toBeEnabled();

  await page.getByRole("button", { name: "Simulate successful payment" }).click();
  await expect(page.getByRole("heading", { name: `Payment confirmed – order ${orderNumber}` })).toBeVisible();

  await page.getByRole("link", { name: "My orders" }).first().click();
  await expect(page).toHaveURL(/\/orders$/);
  const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: orderNumber }) });
  await expect(row).toContainText("Paid");
  await expect(row).toContainText("€1,035.22");
});
