import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export interface StubError {
  code?: string | null;
  message?: string;
  details?: string;
  hint?: string;
}

export interface StubOutcome {
  data: unknown;
  error: StubError | null;
}

export interface OrderRecord {
  column: string;
  ascending: boolean | undefined;
}

export interface QueryRecord {
  table: string;
  columns: string;
  orders: OrderRecord[];
  orFilter: string | null;
  inColumn: string | null;
  inValues: string[];
  eqCriteria: string | null;
  rangeFrom: number | null;
  rangeTo: number | null;
  limit: number | null;
  abortSignal: AbortSignal | null;
}

export type QueryStubHandler = (query: QueryRecord) => StubOutcome | Promise<StubOutcome>;

export interface SupabaseQueryStub {
  client: SupabaseClient<Database>;
  queries: QueryRecord[];
}

interface QueryBuilderStub {
  select(columns: string): QueryBuilderStub;
  order(column: string, options?: { ascending?: boolean }): QueryBuilderStub;
  range(from: number, to: number): Promise<StubOutcome>;
  or(filter: string): QueryBuilderStub;
  limit(value: number): Promise<StubOutcome>;
  in(column: string, values: readonly string[]): QueryBuilderStub;
  eq(column: string, value: string): QueryBuilderStub;
  abortSignal(signal: AbortSignal): QueryBuilderStub;
}

export function createSupabaseQueryStub(handler: QueryStubHandler): SupabaseQueryStub {
  const queries: QueryRecord[] = [];

  const client = {
    from(table: string) {
      const query: QueryRecord = {
        table,
        columns: "",
        orders: [],
        orFilter: null,
        inColumn: null,
        inValues: [],
        eqCriteria: null,
        rangeFrom: null,
        rangeTo: null,
        limit: null,
        abortSignal: null,
      };
      queries.push(query);

      const builder: QueryBuilderStub = {
        select(columns) {
          query.columns = columns;
          return builder;
        },
        order(column, options) {
          query.orders.push({ column, ascending: options?.ascending });
          return builder;
        },
        or(filter) {
          query.orFilter = filter;
          return builder;
        },
        in(column, values) {
          query.inColumn = column;
          query.inValues = [...values];
          return builder;
        },
        eq(column, value) {
          query.eqCriteria = `${column}:${value}`;
          return builder;
        },
        range(from, to) {
          query.rangeFrom = from;
          query.rangeTo = to;
          return Promise.resolve(handler(query));
        },
        limit(value) {
          query.limit = value;
          return Promise.resolve(handler(query));
        },
        abortSignal(signal) {
          query.abortSignal = signal;
          return builder;
        },
      };

      return builder;
    },
  } as unknown as SupabaseClient<Database>;

  return { client, queries };
}
