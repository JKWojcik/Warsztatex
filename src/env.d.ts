declare namespace App {
  interface Locals {
    user: import("@supabase/supabase-js").User | null;
    requestId?: string;
    requestStartedAt?: number;
    requestFailed?: boolean;
    logger?: import("@/lib/observability").Logger;
  }
}
