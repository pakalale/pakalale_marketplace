const BASE = process.env.BENCH_BASE_URL || "http://localhost:3000";
const endpoints: Array<[string, string]> = [
  ["Feed", "/api/feed"],
  ["Shops", "/api/shops"],
  ["Locations", "/api/locations"],
  ["Products", "/api/products?limit=10"],
  ["Search: phone", "/api/search/v2?q=phone&limit=10"],
  ["Trending", "/api/search/trending?limit=4"],
];

async function benchmark(label: string, path: string) {
  const start = performance.now();
  try {
    const response = await fetch(new URL(path, BASE));
    await response.arrayBuffer();
    const elapsed = Math.round(performance.now() - start);
    console.log(`  ${response.ok ? "OK" : `HTTP ${response.status}`} ${label}: ${elapsed}ms`);
    return response.ok ? elapsed : -1;
  } catch (error) {
    console.log(`  ERROR ${label}: ${error instanceof Error ? error.message : "request failed"}`);
    return -1;
  }
}

async function main() {
  console.log(`API benchmark: ${BASE}`);
  for (const [phase, count] of [["Cold", 1], ["Warm", 2]] as const) {
    console.log(`\n${phase}`);
    for (const [label, path] of endpoints) {
      for (let attempt = 0; attempt < count; attempt += 1) await benchmark(label, path);
    }
  }
}

main().catch((error) => {
  console.error("API benchmark failed:", error);
  process.exitCode = 1;
});
