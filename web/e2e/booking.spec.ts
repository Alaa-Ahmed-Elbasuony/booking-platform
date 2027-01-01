import { randomUUID } from "node:crypto";
import { type Browser, type Page, expect, test } from "@playwright/test";

const password = "correct-horse";

async function newPerson(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.on("dialog", (dialog) => dialog.accept());
  return page;
}

async function register(page: Page, name: string, role: "Book courts" | "List my courts") {
  const email = `${randomUUID()}@example.com`;
  await page.getByLabel(role).check();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  return email;
}

/** Creates a court through the owner's screens and returns its id. */
async function createCourt(page: Page, city: string) {
  await page.goto("/register");
  await register(page, "Omar Owner", "List my courts");
  await page.getByRole("link", { name: "Add a court" }).click();
  await page.getByLabel("Name").fill("Champions Court");
  await page.getByLabel("City").fill(city);
  await page.getByLabel("Price per hour").fill("250.50");
  await page.getByRole("button", { name: "Add court" }).click();
  await expect(page.getByRole("heading", { name: "Champions Court" })).toBeVisible();
  return page.url().split("/").at(-1)!;
}

const tomorrow = () => new Date(Date.now() + 24 * 3600_000).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const slot = (page: Page, time: string) =>
  page.getByRole("list", { name: "Time slots" }).getByRole("button", { name: time, exact: true });

test("a player finds a court, signs up midway, books, and cancels", async ({ browser }) => {
  const [owner, player] = await Promise.all([newPerson(browser), newPerson(browser)]);
  const city = `City ${randomUUID().slice(0, 8)}`;
  await createCourt(owner, city);

  await player.goto("/");
  await player.getByLabel("City").fill(city);
  await player.getByRole("button", { name: "Search" }).click();
  // The previous results stay on screen until the search answers.
  const results = player.getByRole("link", { name: /Champions Court/ });
  await expect(results).toHaveCount(1);
  await results.click();
  await player.getByLabel("Date").fill(tomorrow());
  await slot(player, "5:00 pm").click();
  await player.getByRole("link", { name: "Log in to book" }).click();
  await player.getByRole("main").getByRole("link", { name: "Create an account" }).click();
  await register(player, "Salma Player", "Book courts");

  // Signing up leads back to the same court and date.
  await expect(player.getByLabel("Date")).toHaveValue(tomorrow());
  await slot(player, "5:00 pm").click();
  await player.getByLabel("Duration").selectOption("2");
  await expect(player.getByText("501 EGP")).toBeVisible();
  await player.getByRole("button", { name: "Book now" }).click();
  await expect(player.getByText(/Booked for .* 5:00 pm to 7:00 pm/)).toBeVisible();
  await expect(slot(player, "6:00 pm")).toBeDisabled();
  await expect(slot(player, "7:00 pm")).toBeEnabled();

  await owner.getByLabel("Day").fill(tomorrow());
  await expect(owner.getByText("Salma Player")).toBeVisible();

  await player.getByRole("link", { name: "See my bookings" }).click();
  await player.getByRole("button", { name: "Cancel booking" }).click();
  await expect(player.getByText("Cancelled")).toBeVisible();
});

test("the slower of two players is told the slot is gone", async ({ browser }) => {
  const people = await Promise.all([1, 2, 3].map(() => newPerson(browser)));
  const [owner, fast, slow] = people as [Page, Page, Page];
  const id = await createCourt(owner, "Giza");

  for (const page of [fast, slow]) {
    await page.goto("/register");
    await register(page, "Player", "Book courts");
    await page.goto(`/courts/${id}?date=${tomorrow()}`);
    await slot(page, "8:00 pm").click();
  }
  await fast.getByRole("button", { name: "Book now" }).click();
  await expect(fast.getByText(/Booked for/)).toBeVisible();

  await slow.getByRole("button", { name: "Book now" }).click();
  await expect(slow.getByRole("alert")).toHaveText("Someone just booked this slot");
  await expect(slot(slow, "8:00 pm")).toBeDisabled();
});

test("the session survives reloads and several tabs opening at once", async ({ browser }) => {
  const page = await newPerson(browser);
  await page.goto("/register");
  await register(page, "Tab Player", "Book courts");

  // Each new tab refreshes on load, all sharing one single-use cookie.
  const tabs = await Promise.all(Array.from({ length: 4 }, () => page.context().newPage()));
  await Promise.all(tabs.map((tab) => tab.goto("/bookings")));
  for (const tab of tabs) await expect(tab.getByRole("heading", { name: "My bookings" })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
  await page.goto("/bookings");
  await expect(page).toHaveURL(/\/login$/);
});

test("an owner edits a court, and a player cannot open owner pages", async ({ browser }) => {
  const [owner, player] = await Promise.all([newPerson(browser), newPerson(browser)]);
  const id = await createCourt(owner, "Tanta");
  await owner.getByLabel("Price per hour").fill("19.99");
  await owner.getByRole("button", { name: "Save changes" }).click();
  await expect(owner.getByText("Saved")).toBeVisible();

  await player.goto("/register");
  await register(player, "Player", "Book courts");
  await player.goto(`/owner/courts/${id}`);
  await expect(player.getByRole("heading", { name: "Find a court" })).toBeVisible();
  await player.goto(`/courts/${id}`);
  await expect(player.getByText("19.99 EGP per hour")).toBeVisible();
});
