import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/database.types";
import { RECORD_DELETE_FAILED_MESSAGE } from "@/lib/records";
import { deleteClientRecord, deleteServiceRecord, deleteVehicleRecord } from "@/lib/record-deletions";

type SupabaseClientStub = SupabaseClient<Database>;

const CLIENT_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const VEHICLE_ID = "b1c2d3e4-0000-4000-8000-000000000002";
const SERVICE_ID = "c1d2e3f4-0000-4000-8000-000000000003";

interface DeleteOutcome {
  data: Record<string, string> | null;
  error: { code: string; message: string; details?: string } | null;
}

interface DeleteCapture {
  table: string | null;
  deleteCalled: boolean;
  columns: string | null;
  eqColumn: string | null;
  eqValue: string | null;
}

interface DeleteBuilderStub {
  delete(): DeleteBuilderStub;
  eq(column: string, value: string): DeleteBuilderStub;
  select(columns: string): DeleteBuilderStub;
  maybeSingle(): Promise<DeleteOutcome>;
}

function createDeleteCapture(): DeleteCapture {
  return { table: null, deleteCalled: false, columns: null, eqColumn: null, eqValue: null };
}

function stubDelete(outcome: DeleteOutcome, capture: DeleteCapture): SupabaseClientStub {
  const builder: DeleteBuilderStub = {
    delete() {
      capture.deleteCalled = true;
      return builder;
    },
    eq(column, value) {
      capture.eqColumn = column;
      capture.eqValue = value;
      return builder;
    },
    select(columns) {
      capture.columns = columns;
      return builder;
    },
    maybeSingle() {
      return Promise.resolve(outcome);
    },
  };

  return {
    from(table: string) {
      capture.table = table;
      return builder;
    },
  } as unknown as SupabaseClientStub;
}

function expectDeleteQuery(capture: DeleteCapture, table: string, id: string): void {
  expect(capture.table).toBe(table);
  expect(capture.deleteCalled).toBe(true);
  expect(capture.eqColumn).toBe("id");
  expect(capture.eqValue).toBe(id);
  expect(capture.columns).toBe("id");
}

describe("deleteClientRecord", () => {
  it("deletes the client by id", async () => {
    const capture = createDeleteCapture();
    const supabase = stubDelete({ data: { id: CLIENT_ID }, error: null }, capture);

    await expect(deleteClientRecord(supabase, CLIENT_ID)).resolves.toEqual({ status: "deleted" });

    expectDeleteQuery(capture, "clients", CLIENT_ID);
  });

  it("reports a missing row as not_found", async () => {
    const supabase = stubDelete({ data: null, error: null }, createDeleteCapture());

    await expect(deleteClientRecord(supabase, CLIENT_ID)).resolves.toEqual({ status: "not_found" });
  });

  it("maps an unknown error to the delete failure message", async () => {
    const supabase = stubDelete(
      { data: null, error: { code: "XX000", message: "database unavailable" } },
      createDeleteCapture(),
    );

    await expect(deleteClientRecord(supabase, CLIENT_ID)).resolves.toEqual({
      status: "failed",
      message: RECORD_DELETE_FAILED_MESSAGE,
      errorCode: "XX000",
    });
  });

  it.each(["42501", "23503"])("maps the %s error without leaking details", async (code) => {
    const supabase = stubDelete(
      { data: null, error: { code, message: `delete error ${code}`, details: `Key (id)=(${CLIENT_ID})` } },
      createDeleteCapture(),
    );
    const result = await deleteClientRecord(supabase, CLIENT_ID);

    expect(result).toEqual({ status: "failed", message: RECORD_DELETE_FAILED_MESSAGE, errorCode: code });
    expect(result).not.toHaveProperty("details");
  });
});

describe("deleteVehicleRecord", () => {
  it("deletes the vehicle by id", async () => {
    const capture = createDeleteCapture();
    const supabase = stubDelete({ data: { id: VEHICLE_ID }, error: null }, capture);

    await expect(deleteVehicleRecord(supabase, VEHICLE_ID)).resolves.toEqual({ status: "deleted" });

    expectDeleteQuery(capture, "vehicles", VEHICLE_ID);
  });

  it("reports a missing row as not_found", async () => {
    const supabase = stubDelete({ data: null, error: null }, createDeleteCapture());

    await expect(deleteVehicleRecord(supabase, VEHICLE_ID)).resolves.toEqual({ status: "not_found" });
  });

  it("maps an unknown error to the delete failure message", async () => {
    const supabase = stubDelete(
      { data: null, error: { code: "XX000", message: "database unavailable" } },
      createDeleteCapture(),
    );

    await expect(deleteVehicleRecord(supabase, VEHICLE_ID)).resolves.toEqual({
      status: "failed",
      message: RECORD_DELETE_FAILED_MESSAGE,
      errorCode: "XX000",
    });
  });

  it.each(["42501", "23503"])("maps the %s error without leaking details", async (code) => {
    const supabase = stubDelete(
      { data: null, error: { code, message: `delete error ${code}`, details: `Key (id)=(${VEHICLE_ID})` } },
      createDeleteCapture(),
    );
    const result = await deleteVehicleRecord(supabase, VEHICLE_ID);

    expect(result).toEqual({ status: "failed", message: RECORD_DELETE_FAILED_MESSAGE, errorCode: code });
    expect(result).not.toHaveProperty("details");
  });
});

describe("deleteServiceRecord", () => {
  it("deletes the service by id", async () => {
    const capture = createDeleteCapture();
    const supabase = stubDelete({ data: { id: SERVICE_ID }, error: null }, capture);

    await expect(deleteServiceRecord(supabase, SERVICE_ID)).resolves.toEqual({ status: "deleted" });

    expectDeleteQuery(capture, "services", SERVICE_ID);
  });

  it("reports a missing row as not_found", async () => {
    const supabase = stubDelete({ data: null, error: null }, createDeleteCapture());

    await expect(deleteServiceRecord(supabase, SERVICE_ID)).resolves.toEqual({ status: "not_found" });
  });

  it("maps an unknown error to the delete failure message", async () => {
    const supabase = stubDelete(
      { data: null, error: { code: "XX000", message: "database unavailable" } },
      createDeleteCapture(),
    );

    await expect(deleteServiceRecord(supabase, SERVICE_ID)).resolves.toEqual({
      status: "failed",
      message: RECORD_DELETE_FAILED_MESSAGE,
      errorCode: "XX000",
    });
  });

  it.each(["42501", "23503"])("maps the %s error without leaking details", async (code) => {
    const supabase = stubDelete(
      { data: null, error: { code, message: `delete error ${code}`, details: `Key (id)=(${SERVICE_ID})` } },
      createDeleteCapture(),
    );
    const result = await deleteServiceRecord(supabase, SERVICE_ID);

    expect(result).toEqual({ status: "failed", message: RECORD_DELETE_FAILED_MESSAGE, errorCode: code });
    expect(result).not.toHaveProperty("details");
  });
});
