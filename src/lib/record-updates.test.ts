import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/database.types";
import {
  CLIENT_NOT_FOUND_MESSAGE,
  DUPLICATE_REGISTRATION_MESSAGE,
  RECORD_SAVE_FAILED_MESSAGE,
  VEHICLE_NOT_FOUND_MESSAGE,
  type ClientFormValues,
  type ServiceFormValues,
  type VehicleFormValues,
} from "@/lib/records";
import { updateClientRecord, updateServiceRecord, updateVehicleRecord } from "@/lib/record-updates";

type SupabaseClientStub = SupabaseClient<Database>;

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CLIENT_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const VEHICLE_ID = "b1c2d3e4-0000-4000-8000-000000000002";
const SERVICE_ID = "c1d2e3f4-0000-4000-8000-000000000003";
const FULL_NAME = "Anna Kowalska";
const PHONE = "+48 500 100 100";
const MAKE = "Toyota";
const MODEL = "Corolla";
const REGISTRATION = "WX 1234A";
const SERVICE_DATE = "2024-05-10";
const DESCRIPTION = "Wymiana oleju silnikowego i filtra.";

const CLIENT_VALUES: ClientFormValues = { fullName: FULL_NAME, phone: PHONE };

const VEHICLE_VALUES: VehicleFormValues = {
  clientId: CLIENT_ID,
  make: MAKE,
  model: MODEL,
  registrationNumber: REGISTRATION,
};

const SERVICE_VALUES: Pick<ServiceFormValues, "serviceDate" | "description"> = {
  serviceDate: SERVICE_DATE,
  description: DESCRIPTION,
};

interface UpdateOutcome {
  data: Record<string, string> | null;
  error: { code: string; message: string; details?: string } | null;
}

interface UpdateCapture {
  table: string | null;
  values: Record<string, unknown> | null;
  columns: string | null;
  eqColumn: string | null;
  eqValue: string | null;
}

interface UpdateBuilderStub {
  update(values: Record<string, unknown>): UpdateBuilderStub;
  eq(column: string, value: string): UpdateBuilderStub;
  select(columns: string): UpdateBuilderStub;
  maybeSingle(): Promise<UpdateOutcome>;
}

function createUpdateCapture(): UpdateCapture {
  return { table: null, values: null, columns: null, eqColumn: null, eqValue: null };
}

function stubUpdateClient(outcome: UpdateOutcome, capture: UpdateCapture): SupabaseClientStub {
  const builder: UpdateBuilderStub = {
    update(values) {
      capture.values = values;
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

function expectNoTechnicalColumns(values: Record<string, unknown> | null): void {
  const keys = Object.keys(values ?? {});

  expect(keys).not.toContain("user_id");
  expect(keys.filter((key) => key.endsWith("_sort"))).toEqual([]);
}

describe("updateClientRecord", () => {
  it("updates the client values and filters by id", async () => {
    const capture = createUpdateCapture();
    const supabase = stubUpdateClient({ data: { id: CLIENT_ID }, error: null }, capture);

    await expect(updateClientRecord(supabase, CLIENT_ID, CLIENT_VALUES)).resolves.toEqual({ status: "updated" });

    expect(capture.table).toBe("clients");
    expect(capture.values).toEqual({ full_name: FULL_NAME, phone: PHONE });
    expect(capture.eqColumn).toBe("id");
    expect(capture.eqValue).toBe(CLIENT_ID);
    expect(capture.columns).toBe("id");
    expectNoTechnicalColumns(capture.values);
  });

  it("reports a missing row as not_found", async () => {
    const supabase = stubUpdateClient({ data: null, error: null }, createUpdateCapture());

    await expect(updateClientRecord(supabase, CLIENT_ID, CLIENT_VALUES)).resolves.toEqual({ status: "not_found" });
  });

  it("maps an unknown error to the save failure message", async () => {
    const supabase = stubUpdateClient(
      { data: null, error: { code: "XX000", message: "database unavailable" } },
      createUpdateCapture(),
    );

    await expect(updateClientRecord(supabase, CLIENT_ID, CLIENT_VALUES)).resolves.toEqual({
      status: "failed",
      message: RECORD_SAVE_FAILED_MESSAGE,
      errorCode: "XX000",
    });
  });
});

describe("updateVehicleRecord", () => {
  it("updates the vehicle values and filters by id", async () => {
    const capture = createUpdateCapture();
    const supabase = stubUpdateClient({ data: { id: VEHICLE_ID }, error: null }, capture);

    await expect(updateVehicleRecord(supabase, VEHICLE_ID, VEHICLE_VALUES)).resolves.toEqual({ status: "updated" });

    expect(capture.table).toBe("vehicles");
    expect(capture.values).toEqual({
      client_id: CLIENT_ID,
      make: MAKE,
      model: MODEL,
      registration_number: REGISTRATION,
    });
    expect(capture.eqColumn).toBe("id");
    expect(capture.eqValue).toBe(VEHICLE_ID);
    expect(capture.columns).toBe("id");
    expectNoTechnicalColumns(capture.values);
  });

  it("reports a missing row as not_found", async () => {
    const supabase = stubUpdateClient({ data: null, error: null }, createUpdateCapture());

    await expect(updateVehicleRecord(supabase, VEHICLE_ID, VEHICLE_VALUES)).resolves.toEqual({
      status: "not_found",
    });
  });

  it("maps a duplicate registration number to the duplicate message", async () => {
    const duplicateError = {
      code: "23505",
      message: 'duplicate key value violates unique constraint "vehicles_user_registration_key"',
      details: `Key (user_id, registration_number)=(${USER_ID}, ${REGISTRATION}) already exists.`,
    };
    const supabase = stubUpdateClient({ data: null, error: duplicateError }, createUpdateCapture());

    await expect(updateVehicleRecord(supabase, VEHICLE_ID, VEHICLE_VALUES)).resolves.toEqual({
      status: "failed",
      message: DUPLICATE_REGISTRATION_MESSAGE,
      errorCode: "23505",
    });
  });

  it.each(["23503", "42501"])("maps the %s error to the missing client message", async (code) => {
    const supabase = stubUpdateClient(
      { data: null, error: { code, message: `client error ${code}` } },
      createUpdateCapture(),
    );

    await expect(updateVehicleRecord(supabase, VEHICLE_ID, VEHICLE_VALUES)).resolves.toEqual({
      status: "failed",
      message: CLIENT_NOT_FOUND_MESSAGE,
      errorCode: code,
    });
  });

  it("maps an unknown error to the save failure message", async () => {
    const supabase = stubUpdateClient(
      { data: null, error: { code: "XX000", message: "database unavailable" } },
      createUpdateCapture(),
    );

    await expect(updateVehicleRecord(supabase, VEHICLE_ID, VEHICLE_VALUES)).resolves.toEqual({
      status: "failed",
      message: RECORD_SAVE_FAILED_MESSAGE,
      errorCode: "XX000",
    });
  });
});

describe("updateServiceRecord", () => {
  it("updates only the service date and description and filters by id", async () => {
    const capture = createUpdateCapture();
    const supabase = stubUpdateClient({ data: { id: SERVICE_ID }, error: null }, capture);

    await expect(updateServiceRecord(supabase, SERVICE_ID, SERVICE_VALUES)).resolves.toEqual({ status: "updated" });

    expect(capture.table).toBe("services");
    expect(capture.values).toEqual({ service_date: SERVICE_DATE, description: DESCRIPTION });
    expect(capture.values).not.toHaveProperty("vehicle_id");
    expect(capture.eqColumn).toBe("id");
    expect(capture.eqValue).toBe(SERVICE_ID);
    expect(capture.columns).toBe("id");
    expectNoTechnicalColumns(capture.values);
  });

  it("reports a missing row as not_found", async () => {
    const supabase = stubUpdateClient({ data: null, error: null }, createUpdateCapture());

    await expect(updateServiceRecord(supabase, SERVICE_ID, SERVICE_VALUES)).resolves.toEqual({
      status: "not_found",
    });
  });

  it.each(["23503", "42501"])("maps the %s error to the missing vehicle message", async (code) => {
    const supabase = stubUpdateClient(
      { data: null, error: { code, message: `vehicle error ${code}` } },
      createUpdateCapture(),
    );

    await expect(updateServiceRecord(supabase, SERVICE_ID, SERVICE_VALUES)).resolves.toEqual({
      status: "failed",
      message: VEHICLE_NOT_FOUND_MESSAGE,
      errorCode: code,
    });
  });

  it("maps an unknown error to the save failure message", async () => {
    const supabase = stubUpdateClient(
      { data: null, error: { code: "XX000", message: "database unavailable" } },
      createUpdateCapture(),
    );

    await expect(updateServiceRecord(supabase, SERVICE_ID, SERVICE_VALUES)).resolves.toEqual({
      status: "failed",
      message: RECORD_SAVE_FAILED_MESSAGE,
      errorCode: "XX000",
    });
  });
});
