// Errors the repositories throw, so services can tell an expected outcome
// (the order is gone, someone else moved it first) from a real failure.
// Messages name ids and statuses only, never row contents.

/** No work order (or step) with that id. */
export class WorkOrderNotFoundError extends Error {
  constructor(readonly id: string) {
    super(`Work order ${id} was not found.`);
    this.name = "WorkOrderNotFoundError";
  }
}

/** No checklist step with that id on that work order. */
export class WorkOrderStepNotFoundError extends Error {
  constructor(
    readonly workOrderId: string,
    readonly stepId: string,
  ) {
    super(`Step ${stepId} was not found on work order ${workOrderId}.`);
    this.name = "WorkOrderStepNotFoundError";
  }
}

/**
 * The order's status changed after it was read (another viewer moved it
 * first), so the status change was not saved.
 */
export class StaleWorkOrderError extends Error {
  constructor(
    readonly id: string,
    readonly expectedStatus: string,
  ) {
    super(`Work order ${id} is no longer ${expectedStatus}; reload it and try again.`);
    this.name = "StaleWorkOrderError";
  }
}

/** The anomaly already has an Open or InProgress work order. */
export class ActiveWorkOrderExistsError extends Error {
  constructor(readonly anomalyId: string) {
    super(`Anomaly ${anomalyId} already has an active work order.`);
    this.name = "ActiveWorkOrderExistsError";
  }
}

/** A row read from the database failed its zod schema. */
export class InvalidRowError extends Error {
  constructor(
    readonly table: string,
    issues: readonly string[],
  ) {
    super(`A ${table} row failed validation: ${issues.join("; ")}`);
    this.name = "InvalidRowError";
  }
}
