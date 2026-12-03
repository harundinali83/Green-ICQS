import { randomUUID } from "node:crypto";
import { toMs, type TimeWindow } from "../domain/time";
import {
  ComplexSchema,
  MeterSchema,
  PortfolioSchema,
  ReadingSchema,
  TeamSchema,
  WorkOrderEventSchema,
  WorkOrderNoteSchema,
  WorkOrderResolutionSchema,
  WorkOrderSchema,
  WorkOrderStepSchema,
  type Complex,
  type ComplexId,
  type ComplexWithMeters,
  type Meter,
  type Portfolio,
  type Reading,
  type Team,
  type WorkOrder,
  type WorkOrderEvent,
  type WorkOrderNote,
  type WorkOrderResolution,
  type WorkOrderStep,
} from "../domain/types";
import type { BuiltWorkOrder } from "../domain/workOrder";
import {
  ActiveWorkOrderExistsError,
  StaleWorkOrderError,
  WorkOrderNotFoundError,
  WorkOrderStepNotFoundError,
} from "./errors";
import {
  checkBuilt,
  checkChange,
  type ComplexRepository,
  type CreatedWorkOrder,
  type LocalDateRange,
  type ReadingRepository,
  type ResetResult,
  type StepUpdate,
  type WorkOrderChange,
  type WorkOrderFilter,
  type WorkOrderNoteDraft,
  type WorkOrderStore,
} from "./repositories";

// In-memory fakes of the repositories, for service unit tests only (ticket
// GI-12, ARCHITECTURE.md 8.4). They behave like the Postgres versions: the
// same ordering, the same errors, one active order per anomaly, numbers from
// a sequence, and a status change that only applies if the order is still in
// the status it was read in. Every value goes in and comes out through its
// zod schema, so a test cannot change stored data by mutating a result.
//
// The app never uses these: work orders must be shared by every viewer, and
// module state is lost on every cold start.

const byString = <T>(key: (t: T) => string) => (a: T, b: T) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
const byTime = <T>(key: (t: T) => string) => (a: T, b: T) => toMs(key(a)) - toMs(key(b));

// ------------------------------------------------------------- reference data

export interface ReferenceData {
  portfolio: Portfolio;
  complexes: readonly Complex[];
  meters: readonly Meter[];
}

export class InMemoryComplexRepository implements ComplexRepository {
  private readonly portfolio: Portfolio;
  private readonly complexes: Complex[];
  private readonly meters: Meter[];

  constructor(data: ReferenceData) {
    this.portfolio = PortfolioSchema.parse(data.portfolio);
    this.complexes = data.complexes.map((c) => ComplexSchema.parse(c)).sort(byString((c) => c.id));
    this.meters = data.meters.map((m) => MeterSchema.parse(m)).sort(byString((m) => m.id));
  }

  async getPortfolio(): Promise<Portfolio> {
    return PortfolioSchema.parse(this.portfolio);
  }

  async listComplexes(): Promise<Complex[]> {
    return this.complexes.map((c) => ComplexSchema.parse(c));
  }

  async getComplex(id: ComplexId): Promise<ComplexWithMeters | null> {
    const complex = this.complexes.find((c) => c.id === id);
    if (!complex) return null;
    return { ...ComplexSchema.parse(complex), meters: await this.listMeters(id) };
  }

  async listMeters(complexId?: ComplexId): Promise<Meter[]> {
    return this.meters
      .filter((m) => complexId === undefined || m.complexId === complexId)
      .map((m) => MeterSchema.parse(m));
  }

  async getMeter(id: string): Promise<Meter | null> {
    const meter = this.meters.find((m) => m.id === id);
    return meter ? MeterSchema.parse(meter) : null;
  }
}

export class InMemoryReadingRepository implements ReadingRepository {
  private readonly byMeter = new Map<string, Reading[]>();

  constructor(readings: readonly Reading[]) {
    for (const r of readings) {
      const reading = ReadingSchema.parse(r);
      const list = this.byMeter.get(reading.meterId) ?? [];
      list.push(reading);
      this.byMeter.set(reading.meterId, list);
    }
    for (const list of this.byMeter.values()) list.sort(byTime((r) => r.timestamp));
  }

  forMeter(meterId: string, window: TimeWindow): Promise<Reading[]> {
    return this.forMeters([meterId], window);
  }

  async forMeters(meterIds: readonly string[], window: TimeWindow): Promise<Reading[]> {
    const from = window.from.getTime();
    const to = window.to.getTime();
    return [...new Set(meterIds)]
      .sort()
      .flatMap((id) => this.byMeter.get(id) ?? [])
      .filter((r) => {
        const ms = toMs(r.timestamp);
        return ms >= from && ms < to;
      })
      .map((r) => ({ ...r }));
  }
}

// ---------------------------------------------------------------- work orders

/** A seeded work order with its parts, as in data/work-orders.json. */
export interface InMemoryWorkOrderSeed {
  workOrder: WorkOrder;
  steps: readonly WorkOrderStep[];
  notes: readonly WorkOrderNote[];
  events: readonly WorkOrderEvent[];
  resolution: WorkOrderResolution | null;
}

interface State {
  orders: WorkOrder[];
  steps: WorkOrderStep[];
  notes: WorkOrderNote[];
  events: WorkOrderEvent[];
  resolutions: WorkOrderResolution[];
  /** The last number the sequence gave (or was moved to). */
  lastNumber: number;
}

export class InMemoryWorkOrderStore implements WorkOrderStore {
  private readonly seed: readonly InMemoryWorkOrderSeed[];
  private readonly teamList: Team[];
  private state: State;

  constructor(data: { workOrders?: readonly InMemoryWorkOrderSeed[]; teams?: readonly Team[] } = {}) {
    this.seed = data.workOrders ?? [];
    this.teamList = (data.teams ?? []).map((t) => TeamSchema.parse(t)).sort(byString((t) => t.name));
    this.state = this.seeded();
  }

  /** The seeded state, as Reset demo leaves it: the next order is after the last seeded number. */
  private seeded(): State {
    return {
      orders: this.seed.map((s) => WorkOrderSchema.parse(s.workOrder)),
      steps: this.seed.flatMap((s) => s.steps.map((x) => WorkOrderStepSchema.parse(x))),
      notes: this.seed.flatMap((s) => s.notes.map((x) => WorkOrderNoteSchema.parse(x))),
      events: this.seed.flatMap((s) => s.events.map((x) => WorkOrderEventSchema.parse(x))),
      resolutions: this.seed.flatMap((s) => (s.resolution ? [WorkOrderResolutionSchema.parse(s.resolution)] : [])),
      lastNumber: this.seed.reduce((max, s) => Math.max(max, s.workOrder.number), 0),
    };
  }

  async list(filter: WorkOrderFilter = {}): Promise<WorkOrder[]> {
    return this.state.orders
      .filter(
        (o) =>
          (filter.status === undefined || filter.status.includes(o.status)) &&
          (filter.complexId === undefined || o.complexId === filter.complexId) &&
          (filter.severity === undefined || o.severity === filter.severity) &&
          (filter.anomalyId === undefined || o.anomalyId === filter.anomalyId),
      )
      .sort((a, b) => b.number - a.number)
      .map((o) => WorkOrderSchema.parse(o));
  }

  async get(id: string): Promise<WorkOrder | null> {
    const order = this.state.orders.find((o) => o.id === id);
    return order ? WorkOrderSchema.parse(order) : null;
  }

  async getByNumber(number: number): Promise<WorkOrder | null> {
    const order = this.state.orders.find((o) => o.number === number);
    return order ? WorkOrderSchema.parse(order) : null;
  }

  async create(built: BuiltWorkOrder, notes: readonly WorkOrderNoteDraft[] = []): Promise<CreatedWorkOrder> {
    checkBuilt(built, notes);
    const s = this.state;
    if (s.orders.some((o) => o.anomalyId === built.order.anomalyId && o.status !== "Resolved")) {
      throw new ActiveWorkOrderExistsError(built.order.anomalyId);
    }
    if (s.orders.some((o) => o.id === built.order.id)) {
      throw new RangeError(`Work order ${built.order.id} already exists.`);
    }
    // Parse everything before changing state, so a bad value writes nothing.
    const order = WorkOrderSchema.parse({ ...built.order, number: s.lastNumber + 1 });
    const steps = built.steps.map((x) => WorkOrderStepSchema.parse({ ...x, id: randomUUID() }));
    const event = WorkOrderEventSchema.parse({ ...built.event, id: randomUUID() });
    const added = notes.map((x) => WorkOrderNoteSchema.parse({ ...x, id: randomUUID() }));

    s.lastNumber = order.number;
    s.orders.push(order);
    s.steps.push(...steps);
    s.events.push(event);
    s.notes.push(...added);
    return {
      order: WorkOrderSchema.parse(order),
      steps: steps.sort((a, b) => a.position - b.position).map((x) => WorkOrderStepSchema.parse(x)),
      event: WorkOrderEventSchema.parse(event),
      notes: added.map((x) => WorkOrderNoteSchema.parse(x)),
    };
  }

  async transition(change: WorkOrderChange): Promise<{ order: WorkOrder; event: WorkOrderEvent }> {
    const from = checkChange(change, false);
    const { index, order, event } = this.prepareChange(change, from);
    this.state.orders[index] = order;
    this.state.events.push(event);
    return { order: WorkOrderSchema.parse(order), event: WorkOrderEventSchema.parse(event) };
  }

  async resolve(
    change: WorkOrderChange,
    resolution: WorkOrderResolution,
  ): Promise<{ order: WorkOrder; event: WorkOrderEvent; resolution: WorkOrderResolution }> {
    const from = checkChange(change, true);
    if (resolution.workOrderId !== change.order.id) {
      throw new RangeError("The resolution belongs to a different work order.");
    }
    const { index, order, event } = this.prepareChange(change, from);
    const stored = WorkOrderResolutionSchema.parse(resolution);
    if (this.state.resolutions.some((r) => r.workOrderId === stored.workOrderId)) {
      throw new RangeError(`Work order ${stored.workOrderId} already has a resolution.`);
    }
    this.state.orders[index] = order;
    this.state.events.push(event);
    this.state.resolutions.push(stored);
    return {
      order: WorkOrderSchema.parse(order),
      event: WorkOrderEventSchema.parse(event),
      resolution: WorkOrderResolutionSchema.parse(stored),
    };
  }

  /** Validates a change against the stored order without writing anything. */
  private prepareChange(change: WorkOrderChange, from: WorkOrder["status"]) {
    const index = this.state.orders.findIndex((o) => o.id === change.order.id);
    if (index === -1) throw new WorkOrderNotFoundError(change.order.id);
    const current = this.state.orders[index];
    if (current.status !== from) throw new StaleWorkOrderError(current.id, from);
    // Only the status and its times change; everything else stays as stored.
    const order = WorkOrderSchema.parse({
      ...current,
      status: change.order.status,
      startedAt: change.order.startedAt,
      resolvedAt: change.order.resolvedAt,
      updatedAt: change.order.updatedAt,
    });
    const event = WorkOrderEventSchema.parse({ ...change.event, id: randomUUID() });
    return { index, order, event };
  }

  async steps(workOrderId: string): Promise<WorkOrderStep[]> {
    return this.state.steps
      .filter((x) => x.workOrderId === workOrderId)
      .sort((a, b) => a.position - b.position)
      .map((x) => WorkOrderStepSchema.parse(x));
  }

  async updateStep(update: StepUpdate): Promise<WorkOrderStep> {
    const index = this.state.steps.findIndex((x) => x.id === update.stepId && x.workOrderId === update.workOrderId);
    if (index === -1) throw new WorkOrderStepNotFoundError(update.workOrderId, update.stepId);
    const step = WorkOrderStepSchema.parse({
      ...this.state.steps[index],
      doneAt: update.doneAt,
      doneByRole: update.doneByRole,
      note: update.note,
    });
    this.state.steps[index] = step;
    return WorkOrderStepSchema.parse(step);
  }

  async notes(workOrderId: string): Promise<WorkOrderNote[]> {
    return this.state.notes
      .filter((x) => x.workOrderId === workOrderId)
      .sort(byTime((x) => x.createdAt))
      .map((x) => WorkOrderNoteSchema.parse(x));
  }

  async addNote(note: WorkOrderNoteDraft): Promise<WorkOrderNote> {
    if (!this.state.orders.some((o) => o.id === note.workOrderId)) {
      throw new WorkOrderNotFoundError(note.workOrderId);
    }
    const stored = WorkOrderNoteSchema.parse({ ...note, id: randomUUID() });
    this.state.notes.push(stored);
    return WorkOrderNoteSchema.parse(stored);
  }

  async events(workOrderId: string): Promise<WorkOrderEvent[]> {
    return this.state.events
      .filter((x) => x.workOrderId === workOrderId)
      .sort(byTime((x) => x.at))
      .map((x) => WorkOrderEventSchema.parse(x));
  }

  async resolution(workOrderId: string): Promise<WorkOrderResolution | null> {
    const found = this.state.resolutions.find((r) => r.workOrderId === workOrderId);
    return found ? WorkOrderResolutionSchema.parse(found) : null;
  }

  async listResolutions(range?: LocalDateRange): Promise<WorkOrderResolution[]> {
    return this.state.resolutions
      .filter((r) => !range || (r.resolvedOn >= range.from && r.resolvedOn <= range.to))
      .sort((a, b) => byString<WorkOrderResolution>((r) => r.resolvedOn)(a, b) || byString<WorkOrderResolution>((r) => r.workOrderId)(a, b))
      .map((r) => WorkOrderResolutionSchema.parse(r));
  }

  async teams(): Promise<Team[]> {
    return this.teamList.map((t) => TeamSchema.parse(t));
  }

  async peekNextNumber(): Promise<number> {
    return this.state.lastNumber + 1;
  }

  async reset(): Promise<ResetResult> {
    this.state = this.seeded();
    return { workOrders: this.state.orders.length, nextNumber: this.state.lastNumber + 1 };
  }
}
