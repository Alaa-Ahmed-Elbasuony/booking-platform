import { createApp } from "./app.js";
import { db } from "./db.js";
import { seedDemo } from "./demo.js";
import { env } from "./env.js";
import { closeStreams } from "./events.js";
import { startJobs } from "./jobs.js";

if (env.SEED_DEMO) await seedDemo();

const app = createApp({ trustProxy: env.TRUST_PROXY, webDist: env.WEB_DIST });
const server = app.listen(env.PORT, (err) => {
  if (err) throw err;
  console.log(`API on http://localhost:${env.PORT}`);
});

const stopJobs = startJobs();

// Finish the requests in progress before exiting, so a deploy drops nobody.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    const jobsDone = stopJobs();
    server.close(async () => {
      await jobsDone;
      await db.$disconnect();
      process.exit(0);
    });
    closeStreams();
  });
}
