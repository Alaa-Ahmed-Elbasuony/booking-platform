import { randomUUID } from "node:crypto";
import { type Page, expect, test } from "@playwright/test";

/** The link in the newest email to this address. */
async function linkFor(page: Page, to: string, subject: RegExp) {
  let link = "";
  await expect
    .poll(async () => {
      const emails: { to: string; subject: string; text: string }[] = await (
        await page.request.get("http://localhost:4101/emails")
      ).json();
      const mail = emails.findLast((m) => m.to === to && subject.test(m.subject));
      link = mail?.text.match(/http\S+/)?.[0] ?? "";
      return link;
    })
    .not.toBe("");
  return link;
}

test("a new player confirms their email, then recovers a forgotten password", async ({ page }) => {
  const email = `${randomUUID()}@example.com`;
  await page.goto("/register");
  await page.getByLabel("Name").fill("Forgetful Player");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("correct-horse");
  await page.getByRole("button", { name: "Create account" }).click();

  const reminder = page.getByText(`We sent a link to ${email}`);
  await expect(reminder).toBeVisible();
  await page.goto(await linkFor(page, email, /Confirm/));
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page.getByText("your email is confirmed")).toBeVisible();
  await expect(reminder).toBeHidden();

  await page.getByRole("button", { name: "Log out" }).click();
  await page.getByRole("link", { name: "Log in" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByText("a link is on its way")).toBeVisible();

  const link = await linkFor(page, email, /Reset/);
  await page.goto(link);
  await page.getByLabel("New password").fill("short");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Your password is changed")).toBeHidden();
  await page.getByLabel("New password").fill("brand-new-horse");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Your password is changed")).toBeVisible();

  await page.getByRole("link", { name: "Log in with the new password" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("brand-new-horse");
  await page.getByRole("main").getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();

  // The link is used up.
  await page.goto(link);
  await page.reload();
  await page.getByLabel("New password").fill("another-horse");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("link", { name: "Get a new link" })).toBeVisible();
});

test("each page tells search engines what it is", async ({ page }) => {
  const court = {
    id: randomUUID(), ownerId: randomUUID(), name: "Nile Arena", city: "Cairo", pricePerHour: 40000, opensAt: 600, closesAt: 1560,
  };
  await page.route(`**/api/courts/${court.id}`, (route) => route.fulfill({ json: { court } }));
  await page.route(`**/api/courts/${court.id}/slots?*`, (route) => route.fulfill({ json: { slots: [] } }));
  const canonical = page.locator("link[rel=canonical]");
  const robots = page.locator("meta[name=robots]");

  await page.goto(`/courts/${court.id}?date=2030-01-01`);
  await expect(page).toHaveTitle("Nile Arena, football court in Cairo | Mal3ab");
  await expect(canonical).toHaveAttribute("href", new RegExp(`/courts/${court.id}$`));
  await expect(robots).toHaveCount(0);
  expect(JSON.parse((await page.locator("script[type='application/ld+json']").textContent())!).name).toBe("Nile Arena");

  // Moving inside the app replaces the tags instead of adding to them.
  await page.getByRole("link", { name: "Log in", exact: true }).click();
  await expect(page).toHaveTitle("Log in | Mal3ab");
  await expect(robots).toHaveAttribute("content", "noindex");
  await expect(canonical).toHaveCount(0);
  await page.getByRole("link", { name: "Courts", exact: true }).click();
  await expect(canonical).toHaveCount(1);
  await expect(robots).toHaveCount(0);
});
