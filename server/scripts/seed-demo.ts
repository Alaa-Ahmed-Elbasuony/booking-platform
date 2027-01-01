import { db } from "../src/db.js";
import { seedDemo } from "../src/demo.js";

await seedDemo();
await db.$disconnect();
