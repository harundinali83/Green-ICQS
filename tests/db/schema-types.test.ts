import { getTableColumns } from "drizzle-orm";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import { complexes, meters, readings, workOrders } from "@/db/schema";
import {
  ComplexSchema,
  MeterSchema,
  ReadingSchema,
  WorkOrderSchema,
  type Complex,
  type Meter,
  type Reading,
  type WorkOrder,
} from "@/domain/types";

// The Drizzle row types and the zod domain types must describe the same
// shape (GI-03). The one planned difference: `timestamptz` columns read back
// as Date, while the domain keeps ISO 8601 strings. The repositories (GI-12)
// do that conversion, so it is mapped here before comparing.

/** A Drizzle row with each Date turned into the ISO string the domain uses. */
type AsDomain<Row> = {
  [K in keyof Row]: Row[K] extends infer V ? (V extends Date ? string : V) : never;
};

describe("Drizzle rows match the zod domain types", () => {
  it("Complex", () => {
    expectTypeOf<AsDomain<typeof complexes.$inferSelect>>().toEqualTypeOf<Complex>();
  });

  it("Meter", () => {
    expectTypeOf<AsDomain<typeof meters.$inferSelect>>().toEqualTypeOf<Meter>();
  });

  it("Reading", () => {
    expectTypeOf<AsDomain<typeof readings.$inferSelect>>().toEqualTypeOf<Reading>();
  });

  it("WorkOrder", () => {
    expectTypeOf<AsDomain<typeof workOrders.$inferSelect>>().toEqualTypeOf<WorkOrder>();
  });

  // The same check at run time, so `vitest run` fails too (the type checks
  // above fail in `tsc --noEmit`).
  it.each([
    ["complexes", complexes, ComplexSchema],
    ["meters", meters, MeterSchema],
    ["readings", readings, ReadingSchema],
    ["work_orders", workOrders, WorkOrderSchema],
  ] as const)("%s has exactly the zod fields", (_name, table, schema) => {
    const columns = getTableColumns(table);
    const shape: Record<string, z.ZodType> = schema.shape;
    expect(Object.keys(columns).sort()).toEqual(Object.keys(shape).sort());

    for (const [key, column] of Object.entries(columns)) {
      const acceptsNull = shape[key].safeParse(null).success;
      expect(column.notNull, `${key} nullability`).toBe(!acceptsNull);
    }
  });
});
