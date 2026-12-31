import { db } from "../src/db.js";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error("Usage: npm run make-admin -- someone@example.com");

const { count } = await db.user.updateMany({ where: { email }, data: { role: "ADMIN" } });
console.log(count ? `${email} is now an admin` : `No user with email ${email}`);
await db.$disconnect();
