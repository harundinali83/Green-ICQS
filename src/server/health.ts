export type HealthReport =
  | { status: "ok"; database: "ok" }
  | { status: "error"; database: "unavailable" };

/**
 * Runs a trivial query and reports whether the database answered.
 * The failure reason is logged on the server and never returned, so a
 * connection string or driver detail cannot leak through the response.
 */
export async function checkDatabase(
  ping: () => Promise<unknown>,
  log: (message: string) => void = console.error,
): Promise<HealthReport> {
  try {
    await ping();
    return { status: "ok", database: "ok" };
  } catch (error) {
    const reason = error instanceof Error ? error.name : "UnknownError";
    log(`Health check: database unavailable (${reason}).`);
    return { status: "error", database: "unavailable" };
  }
}
