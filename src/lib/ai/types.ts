export type AiEntityType = "service" | "vehicle" | "client";

export interface AiCitation {
  type: AiEntityType;
  id: string;
}

export type AiSource =
  | {
      type: "service";
      id: string;
      serviceDate: string;
      description: string;
      vehicleId: string;
      vehicleLabel: string;
      href: string;
    }
  | {
      type: "vehicle";
      id: string;
      make: string;
      model: string;
      registrationNumber: string;
      ownerName: string;
      href: string;
    }
  | {
      type: "client";
      id: string;
      fullName: string;
      phone: string;
      href: string;
    };

export interface AiAskResult {
  answer: string;
  sources: AiSource[];
  limited: boolean;
}

export interface AiTranscribeResponse {
  text: string;
}

export interface AiErrorResponse {
  error: string;
}

export type ProviderErrorCode = "timeout" | "rate_limited" | "unavailable" | "invalid_response";

export type ProviderResult<T> = { ok: true; value: T } | { ok: false; error: { code: ProviderErrorCode } };

export interface ClientContextRow {
  id: string;
  full_name: string;
  phone: string;
  created_at: string;
}

export interface VehicleContextRow {
  id: string;
  client_id: string;
  make: string;
  model: string;
  registration_number: string;
  created_at: string;
}

export interface ServiceContextRow {
  id: string;
  vehicle_id: string;
  service_date: string;
  description: string;
  created_at: string;
}

export interface AccountData {
  clients: ClientContextRow[];
  vehicles: VehicleContextRow[];
  services: ServiceContextRow[];
}
