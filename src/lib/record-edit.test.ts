import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/database.types";
import {
  CLIENT_NOT_FOUND_MESSAGE,
  DUPLICATE_REGISTRATION_MESSAGE,
  RECORD_INVALID_FORM_MESSAGE,
  RECORD_SAVE_FAILED_MESSAGE,
  SERVICE_DATE_INVALID_MESSAGE,
} from "@/lib/records";
import { submitClientEdit, submitServiceEdit, submitVehicleEdit } from "@/lib/record-edit";

type SupabaseClientStub = SupabaseClient<Database>;

const CLIENT_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const VEHICLE_ID = "b1c2d3e4-0000-4000-8000-000000000002";
const SERVICE_ID = "c1d2e3f4-0000-4000-8000-000000000003";
const FULL_NAME = "Anna Kowalska";
const PHONE = "+48 500 100 100";
const MAKE = "Toyota";
const MODEL = "Corolla";
const REGISTRATION = "WX 1234A";
const SERVICE_DATE = "2024-05-10";
const TODAY = "2024-06-01";
const DESCRIPTION = "Wymiana oleju silnikowego i filtra.";

interface UpdateOutcome {
  data: Record<string, string> | null;
  error: { code: string; message: string; details?: string } | null;
}

interface UpdateCapture {
  table: string | null;
  values: Record<string, unknown> | null;
}

interface UpdateBuilderStub {
  update(values: Record<string, unknown>): UpdateBuilderStub;
  eq(column: string, value: string): UpdateBuilderStub;
  select(columns: string): UpdateBuilderStub;
  maybeSingle(): Promise<UpdateOutcome>;
}

function createUpdateCapture(): UpdateCapture {
  return { table: null, values: null };
}

function stubUpdate(outcome: UpdateOutcome, capture: UpdateCapture): SupabaseClientStub {
  const builder: UpdateBuilderStub = {
    update(values) {
      capture.values = values;
      return builder;
    },
    eq() {
      return builder;
    },
    select() {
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

function buildForm(entries: Record<string, string>): FormData {
  const form = new FormData();

  for (const [key, value] of Object.entries(entries)) {
    form.set(key, value);
  }

  return form;
}

const CLIENT_FORM = () => buildForm({ full_name: FULL_NAME, phone: PHONE });

const VEHICLE_FORM = () =>
  buildForm({
    client_id: CLIENT_ID,
    make: MAKE,
    model: MODEL,
    registration_number: REGISTRATION,
  });

const SERVICE_FORM = () => buildForm({ service_date: SERVICE_DATE, description: DESCRIPTION });

describe("submitClientEdit", () => {
  it("updates a valid client form", async () => {
    const capture = createUpdateCapture();
    const supabase = stubUpdate({ data: { id: CLIENT_ID }, error: null }, capture);

    await expect(submitClientEdit(supabase, CLIENT_ID, CLIENT_FORM())).resolves.toEqual({ status: "updated" });

    expect(capture.table).toBe("clients");
    expect(capture.values).toEqual({ full_name: FULL_NAME, phone: PHONE });
  });

  it("returns typed values when the client form is invalid", async () => {
    const capture = createUpdateCapture();
    const supabase = stubUpdate({ data: { id: CLIENT_ID }, error: null }, capture);

    const result = await submitClientEdit(supabase, CLIENT_ID, buildForm({ full_name: "", phone: PHONE }));

    expect(result).toEqual({
      status: "invalid",
      message: RECORD_INVALID_FORM_MESSAGE,
      values: { fullName: "", phone: PHONE },
    });
    expect(capture.table).toBeNull();
  });

  it("reports a missing client", async () => {
    const supabase = stubUpdate({ data: null, error: null }, createUpdateCapture());

    await expect(submitClientEdit(supabase, CLIENT_ID, CLIENT_FORM())).resolves.toEqual({ status: "not_found" });
  });

  it("maps a client update error and keeps the typed values", async () => {
    const supabase = stubUpdate(
      { data: null, error: { code: "23503", message: "fk violation", details: FULL_NAME } },
      createUpdateCapture(),
    );

    await expect(submitClientEdit(supabase, CLIENT_ID, CLIENT_FORM())).resolves.toEqual({
      status: "failed",
      message: CLIENT_NOT_FOUND_MESSAGE,
      values: { fullName: FULL_NAME, phone: PHONE },
      errorCode: "23503",
    });
  });
});

describe("submitVehicleEdit", () => {
  it("updates a valid vehicle form", async () => {
    const capture = createUpdateCapture();
    const supabase = stubUpdate({ data: { id: VEHICLE_ID }, error: null }, capture);

    await expect(submitVehicleEdit(supabase, VEHICLE_ID, VEHICLE_FORM())).resolves.toEqual({ status: "updated" });

    expect(capture.table).toBe("vehicles");
    expect(capture.values).toEqual({
      client_id: CLIENT_ID,
      make: MAKE,
      model: MODEL,
      registration_number: REGISTRATION,
    });
  });

  it("returns typed values when the vehicle form is invalid", async () => {
    const capture = createUpdateCapture();
    const supabase = stubUpdate({ data: { id: VEHICLE_ID }, error: null }, capture);

    const result = await submitVehicleEdit(
      supabase,
      VEHICLE_ID,
      buildForm({ client_id: "not-a-uuid", make: MAKE, model: MODEL, registration_number: REGISTRATION }),
    );

    expect(result).toEqual({
      status: "invalid",
      message: RECORD_INVALID_FORM_MESSAGE,
      values: { clientId: "not-a-uuid", make: MAKE, model: MODEL, registrationNumber: REGISTRATION },
    });
    expect(capture.table).toBeNull();
  });

  it("maps a duplicate registration", async () => {
    const supabase = stubUpdate(
      { data: null, error: { code: "23505", message: "duplicate key", details: REGISTRATION } },
      createUpdateCapture(),
    );

    await expect(submitVehicleEdit(supabase, VEHICLE_ID, VEHICLE_FORM())).resolves.toEqual({
      status: "failed",
      message: DUPLICATE_REGISTRATION_MESSAGE,
      values: { clientId: CLIENT_ID, make: MAKE, model: MODEL, registrationNumber: REGISTRATION },
      errorCode: "23505",
    });
  });

  it("reports a missing vehicle", async () => {
    const supabase = stubUpdate({ data: null, error: null }, createUpdateCapture());

    await expect(submitVehicleEdit(supabase, VEHICLE_ID, VEHICLE_FORM())).resolves.toEqual({
      status: "not_found",
    });
  });
});

describe("submitServiceEdit", () => {
  it("updates a valid service form", async () => {
    const capture = createUpdateCapture();
    const supabase = stubUpdate({ data: { id: SERVICE_ID }, error: null }, capture);

    await expect(submitServiceEdit(supabase, SERVICE_ID, SERVICE_FORM(), TODAY)).resolves.toEqual({
      status: "updated",
    });

    expect(capture.table).toBe("services");
    expect(capture.values).toEqual({ service_date: SERVICE_DATE, description: DESCRIPTION });
  });

  it("rejects a future service date and keeps the typed description", async () => {
    const capture = createUpdateCapture();
    const supabase = stubUpdate({ data: { id: SERVICE_ID }, error: null }, capture);

    const result = await submitServiceEdit(
      supabase,
      SERVICE_ID,
      buildForm({ service_date: "2999-12-31", description: DESCRIPTION }),
      TODAY,
    );

    expect(result).toEqual({
      status: "invalid",
      message: SERVICE_DATE_INVALID_MESSAGE,
      values: { serviceDate: "2999-12-31", description: DESCRIPTION },
    });
    expect(capture.table).toBeNull();
  });

  it("reports a missing service", async () => {
    const supabase = stubUpdate({ data: null, error: null }, createUpdateCapture());

    await expect(submitServiceEdit(supabase, SERVICE_ID, SERVICE_FORM(), TODAY)).resolves.toEqual({
      status: "not_found",
    });
  });

  it("maps an unknown service update failure", async () => {
    const supabase = stubUpdate(
      { data: null, error: { code: "XX000", message: "internal error" } },
      createUpdateCapture(),
    );

    await expect(submitServiceEdit(supabase, SERVICE_ID, SERVICE_FORM(), TODAY)).resolves.toEqual({
      status: "failed",
      message: RECORD_SAVE_FAILED_MESSAGE,
      values: { serviceDate: SERVICE_DATE, description: DESCRIPTION },
      errorCode: "XX000",
    });
  });
});
