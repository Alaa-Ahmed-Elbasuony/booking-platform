import { createApp } from "./app.js";
import { db } from "./db.js";
import { env } from "./env.js";

const server = createApp().listen(env.PORT, (err) => {
  if (err) throw err;
  console.log(`API on http://localhost:${env.PORT}`);
});

// Finish the requests in progress before exiting, so a deploy drops nobody.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(async () => {
      await db.$disconnect();
      process.exit(0);
    });
  });
}
