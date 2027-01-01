import { hashPassword } from "./auth/service.js";
import { db } from "./db.js";

// Public on purpose: the login page offers these accounts to visitors.
const DEMO_PASSWORD = "demo-password";

const courts = [
  { name: "Nile Arena", city: "Cairo", pricePerHour: 40000, opensAt: 600, closesAt: 1560 },
  { name: "Delta Five-a-side", city: "Tanta", pricePerHour: 22000, opensAt: 540, closesAt: 1440 },
  { name: "Pyramids Court", city: "Giza", pricePerHour: 35000, opensAt: 960, closesAt: 1620 },
];

async function ensureUser(email: string, name: string, role: "OWNER" | "PLAYER") {
  const existing = await db.user.findUnique({ where: { email } });
  // These addresses have no inbox, so nobody could ever confirm them.
  const emailVerifiedAt = existing?.emailVerifiedAt ?? new Date();
  if (existing) return db.user.update({ where: { id: existing.id }, data: { emailVerifiedAt } });
  return db.user.create({
    data: { email, name, role, emailVerifiedAt, passwordHash: await hashPassword(DEMO_PASSWORD) },
  });
}

/** Safe to run on every start: it only adds what is missing. */
export async function seedDemo() {
  await ensureUser("player@demo.example", "Demo Player", "PLAYER");
  const owner = await ensureUser("owner@demo.example", "Demo Owner", "OWNER");
  if ((await db.court.count({ where: { ownerId: owner.id } })) === 0) {
    await db.court.createMany({ data: courts.map((court) => ({ ...court, ownerId: owner.id })) });
  }
}
