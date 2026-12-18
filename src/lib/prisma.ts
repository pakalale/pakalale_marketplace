import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
};

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to connect to PostgreSQL");
  }

  // Supabase's pooler sits in front of Postgres, so the client keeps its own
  // small pool and lets pgbouncer handle fan-out across serverless invocations.
  const adapter = new PrismaPg({ connectionString, max: 5 });
  const client = new PrismaClient({ adapter });

  // Wrap $transaction to add a default timeout (30s) because the pooled
  // connection has higher latency than a local database and 5s is too short.
  // $transaction is overloaded (array or callback), so call through one loose signature.
  const run = client.$transaction.bind(client) as (fn: unknown, options?: object) => Promise<unknown>;
  client.$transaction = ((fn: unknown, options?: object) => {
    if (Array.isArray(fn)) {
      return run(fn, options);
    }
    return run(fn, { maxWait: 10000, timeout: 30000, ...options });
  }) as typeof client.$transaction;

  return client;
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}