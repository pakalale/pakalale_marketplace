import { after } from "next/server";

/**
 * Work that shouldn't hold up the answer: alerts, live updates. On Vercel the
 * function is frozen once it has answered, so a promise nobody waits for may
 * never finish; after() keeps it alive until the work is done.
 */
export function afterReply(task: () => Promise<unknown>) {
  const run = () => task().catch((error) => console.error("Background work failed:", error));
  try {
    after(run);
  } catch {
    // Called from a script, where there is no request to outlive.
    void run();
  }
}
