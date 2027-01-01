import { randomUUID } from "node:crypto";
import { type Browser, type Page, expect, test } from "@playwright/test";

const password = "correct-horse";

async function newPerson(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.on("dialog", (dialog) => dialog.accept());
  return page;
}

async function register(page: Page, name: string, role?: "I'm a player" | "I own a court") {
  const email = `${randomUUID()}@example.com`;
  if (role) await page.getByLabel(role).check();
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
  await register(page, "Omar Owner", "I own a court");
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
  await player.getByRole("radio", { name: "2 hours" }).check();
  await player.getByRole("link", { name: "Log in to book" }).click();
  await player.getByRole("main").getByRole("link", { name: "Create an account" }).click();
  // Already booking, so nobody asks whether this is a player.
  await expect(player.getByRole("radio")).toHaveCount(0);
  await register(player, "Salma Player");

  // Signing up leads back to the same court, date and time.
  await expect(player.getByLabel("Date")).toHaveValue(tomorrow());
  await expect(player.getByRole("radio", { name: "2 hours" })).toBeChecked();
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

  await slow.route("**/api/courts/*/events", (route) => route.abort());
  for (const page of [fast, slow]) {
    await page.goto("/register");
    await register(page, "Player", "I'm a player");
    await page.goto(`/courts/${id}?date=${tomorrow()}`);
    await slot(page, "8:00 pm").click();
  }
  // Without live updates, the slow player's page still shows the slot as free.
  await fast.getByRole("button", { name: "Book now" }).click();
  await expect(fast.getByText(/Booked for/)).toBeVisible();

  await slow.getByRole("button", { name: "Book now" }).click();
  await expect(slow.getByRole("alert")).toHaveText("Someone just booked this slot");
  await expect(slot(slow, "8:00 pm")).toBeDisabled();
});

test("a booking shows up live for everyone looking at the court", async ({ browser }) => {
  const people = await Promise.all([1, 2, 3].map(() => newPerson(browser)));
  const [owner, player, visitor] = people as [Page, Page, Page];
  const id = await createCourt(owner, "Giza");
  await owner.getByLabel("Day").fill(tomorrow());
  await expect(owner.getByText("No bookings on this day.")).toBeVisible();

  await player.goto("/register");
  await register(player, "Live Player", "I'm a player");
  for (const page of [player, visitor]) await page.goto(`/courts/${id}?date=${tomorrow()}`);
  await slot(visitor, "9:00 pm").click();
  await expect(visitor.getByLabel("Duration")).toBeVisible();

  await slot(player, "9:00 pm").click();
  await player.getByRole("button", { name: "Book now" }).click();
  // Well under the 30-second polling fallback.
  await expect(slot(visitor, "9:00 pm")).toBeDisabled();
  await expect(visitor.getByLabel("Duration")).toBeHidden();
  await expect(owner.getByText("Live Player")).toBeVisible();
});

// Stripe's own page is not ours to test, so its answers are faked here.
test("an unpaid booking leads to the payment page and back", async ({ browser }) => {
  const [owner, player] = await Promise.all([newPerson(browser), newPerson(browser)]);
  const id = await createCourt(owner, "Giza");
  await player.goto("/register");
  await register(player, "Paying Player", "I'm a player");

  let status = "PENDING";
  const booking = { id: "b1", courtId: id, totalPrice: 25050, refundedAt: null, startsAt: `${tomorrow()}T15:00:00Z`, endsAt: `${tomorrow()}T16:00:00Z` };
  const checkoutUrl = "https://checkout.test/pay";
  await player.route("https://checkout.test/pay", (route) => route.fulfill({ contentType: "text/html", body: "<h1>Pay here</h1>" }));
  await player.route("**/api/bookings/b1/checkout", (route) => route.fulfill({ json: { checkoutUrl } }));
  await player.route("**/api/bookings", (route) =>
    route.fulfill({
      json:
        route.request().method() === "POST"
          ? { booking: { ...booking, status }, checkoutUrl }
          : { bookings: [{ ...booking, status, court: { id, name: "Champions Court", city: "Giza" } }] },
    }),
  );

  await player.goto(`/courts/${id}?date=${tomorrow()}`);
  await slot(player, "5:00 pm").click();
  await player.getByRole("button", { name: "Book now" }).click();
  await expect(player.getByRole("heading", { name: "Pay here" })).toBeVisible();

  await player.goto("/bookings");
  await player.getByRole("button", { name: "Pay now" }).click();
  await expect(player.getByRole("heading", { name: "Pay here" })).toBeVisible();

  await player.goto("/bookings?paid=1");
  await expect(player.getByText("We are confirming your payment")).toBeVisible();
  await expect(player.getByRole("button", { name: "Pay now" })).toBeHidden();
  status = "CONFIRMED";
  await expect(player.getByText("We are confirming your payment")).toBeHidden();
});

test("the session survives reloads and several tabs opening at once", async ({ browser }) => {
  const page = await newPerson(browser);
  await page.goto("/register");
  await register(page, "Tab Player", "I'm a player");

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

test("the sign-up and login forms explain mistakes and keep what was typed", async ({ page }) => {
  await page.goto("/register");
  const email = await register(page, "Form Player", "I'm a player");
  await page.getByRole("button", { name: "Log out" }).click();
  await page.getByRole("link", { name: "Sign up" }).click();

  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Enter your name, at least 2 letters")).toBeVisible();
  await expect(page.getByLabel("Name")).toBeFocused();

  await page.getByLabel("Name").fill("Form Player");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Use at least 8 characters")).toBeVisible();
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  // The email is taken, so offer a login with it already filled in.
  await page.getByRole("link", { name: "Log in with this email" }).click();
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(page.getByLabel("Password")).toBeFocused();
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(page.getByLabel("Password")).toHaveAttribute("type", "text");
  await page.getByRole("main").getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Wrong email or password");
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Password").press("Enter");
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
});

test("an owner edits a court, and a player cannot open owner pages", async ({ browser }) => {
  const [owner, player] = await Promise.all([newPerson(browser), newPerson(browser)]);
  const id = await createCourt(owner, "Tanta");
  await owner.getByLabel("Price per hour").fill("19.99");
  await owner.getByRole("button", { name: "Save changes" }).click();
  await expect(owner.getByText("Saved")).toBeVisible();

  await player.goto("/register");
  await register(player, "Player", "I'm a player");
  await player.goto(`/owner/courts/${id}`);
  await expect(player.getByRole("heading", { name: "Find a court" })).toBeVisible();
  await player.goto(`/courts/${id}`);
  await expect(player.getByText("19.99 EGP per hour")).toBeVisible();
});

test("a page that crashes says so, and the rest of the site still works", async ({ browser }) => {
  const [owner, visitor] = await Promise.all([newPerson(browser), newPerson(browser)]);
  const id = await createCourt(owner, "Giza");

  // A date the page cannot format makes React throw while drawing it.
  const broken = { startsAt: "not a date", endsAt: "not a date", available: true };
  await visitor.route("**/api/courts/*/slots?*", (route) => route.fulfill({ json: { slots: [broken] } }));
  await visitor.goto(`/courts/${id}`);
  await expect(visitor.getByRole("heading", { name: "This page stopped working" })).toBeVisible();

  await visitor.getByRole("link", { name: "Courts", exact: true }).click();
  await expect(visitor.getByRole("heading", { name: "Find a court" })).toBeVisible();

  // Old browsers lack this, and it fails outside any page: the app itself.
  await visitor.addInitScript(() => Object.defineProperty(navigator, "locks", { value: undefined }));
  await visitor.reload();
  await expect(visitor.getByRole("button", { name: "Reload the page" })).toBeVisible();
});
