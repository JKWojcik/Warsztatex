import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

export interface ClientOption {
  id: string;
  full_name: string;
  phone: string;
}

interface Props {
  initialOptions: ClientOption[];
  selectedId: string;
  limit?: number;
}

const DEFAULT_LIMIT = 20;

function clientLabel(client: ClientOption): string {
  return `${client.full_name} — ${client.phone}`;
}

export default function ClientPicker({ initialOptions, selectedId, limit = DEFAULT_LIMIT }: Props) {
  const initialSelected = initialOptions.find((client) => client.id === selectedId) ?? null;
  const [selected, setSelected] = useState<ClientOption | null>(initialSelected);
  const [options, setOptions] = useState<ClientOption[]>(initialOptions);
  const [inputValue, setInputValue] = useState(initialSelected ? clientLabel(initialSelected) : "");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectedRef = useRef<ClientOption | null>(initialSelected);
  const inputId = useId();
  const listId = useId();

  useEffect(() => {
    const form = rootRef.current?.closest("form");

    if (!form) {
      return;
    }

    const handler = (event: SubmitEvent) => {
      if (!selected) {
        event.preventDefault();
        setError("Wybierz klienta z listy.");
      }
    };

    form.addEventListener("submit", handler);

    return () => {
      form.removeEventListener("submit", handler);
    };
  }, [selected]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const params = new URLSearchParams();
          const trimmed = query.trim();

          if (trimmed) {
            params.set("q", trimmed);
          }

          const response = await fetch(`/api/clients/search?${params.toString()}`, {
            signal: controller.signal,
            headers: { Accept: "application/json" },
          });

          if (response.redirected) {
            window.location.assign("/auth/signin");
            return;
          }

          if (!response.headers.get("content-type")?.includes("application/json")) {
            throw new Error("Nie udało się pobrać klientów.");
          }

          const payload: unknown = await response.json().catch(() => null);

          if (controller.signal.aborted) {
            return;
          }

          if (!response.ok) {
            const message =
              typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
                ? payload.error
                : "Nie udało się pobrać klientów.";

            throw new Error(message);
          }

          const clients =
            typeof payload === "object" && payload !== null && "clients" in payload && Array.isArray(payload.clients)
              ? (payload.clients as ClientOption[])
              : [];
          const next = [...clients];

          if (!trimmed && selected && !next.some((client) => client.id === selected.id)) {
            next.unshift(selected);
          }

          setOptions(next);

          const selectedIndex = selected ? next.findIndex((client) => client.id === selected.id) : -1;

          setHighlighted(selectedIndex >= 0 ? selectedIndex : 0);
        } catch (fetchError) {
          if (controller.signal.aborted) {
            return;
          }

          setOptions([]);
          setError(
            fetchError instanceof Error && fetchError.message ? fetchError.message : "Nie udało się pobrać klientów.",
          );
        } finally {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        }
      })();
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, selected]);

  useEffect(() => {
    if (!open) {
      return;
    }

    document.getElementById(`${listId}-${highlighted}`)?.scrollIntoView({ block: "nearest" });
  }, [highlighted, open, listId]);

  function startSearch() {
    setOpen(true);
    setInputValue("");
    setQuery("");
    setLoading(true);
    setOptions([]);
    setHighlighted(0);
    setError(null);
  }

  function selectClient(client: ClientOption) {
    selectedRef.current = client;
    setSelected(client);
    setInputValue(clientLabel(client));
    setQuery("");
    setOpen(false);
    setLoading(false);
    setError(null);
    inputRef.current?.blur();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();

      if (!open) {
        startSearch();
        return;
      }

      setHighlighted((current) => (options.length ? (current + 1) % options.length : 0));
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();

      if (!open) {
        startSearch();
        return;
      }

      setHighlighted((current) => (options.length ? (current - 1 + options.length) % options.length : 0));
      return;
    }

    if (event.key === "Enter") {
      if (!open) {
        return;
      }

      event.preventDefault();

      if (loading) {
        return;
      }

      const option = options.at(highlighted);

      if (option) {
        selectClient(option);
      }

      return;
    }

    if (event.key === "Escape") {
      setOpen(false);
      setInputValue(selectedRef.current ? clientLabel(selectedRef.current) : "");
      setQuery("");
      setLoading(false);
      setError(null);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <label htmlFor={inputId} className="mb-1 block text-sm text-blue-100/80">
        Klient
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-white/40" />
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          value={inputValue}
          maxLength={100}
          onChange={(event) => {
            setInputValue(event.target.value);
            setQuery(event.target.value);
            setOpen(true);
            setLoading(true);
            setOptions([]);
            setHighlighted(0);
            setError(null);
          }}
          onClick={() => {
            if (!open) {
              startSearch();
            }
          }}
          onFocus={() => {
            startSearch();
          }}
          onBlur={() => {
            setOpen(false);
            setInputValue(selectedRef.current ? clientLabel(selectedRef.current) : "");
            setQuery("");
            setLoading(false);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Szukaj klienta…"
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-activedescendant={open && options.length > 0 ? `${listId}-${highlighted}` : undefined}
          className="w-full rounded-lg border border-white/20 bg-white/10 py-2 pr-10 pl-10 text-white placeholder-white/40 transition-colors focus:ring-2 focus:ring-purple-400 focus:outline-none"
        />
        <ChevronDown
          className={`pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-white/40 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </div>
      <input type="hidden" name="client_id" value={selected?.id ?? ""} readOnly />
      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-2 max-h-60 w-full overflow-auto rounded-lg border border-white/20 bg-slate-900 shadow-xl"
        >
          {loading && (
            <li role="presentation" className="px-3 py-2 text-sm text-blue-100/60">
              Szukam…
            </li>
          )}
          {!loading && options.length === 0 && (
            <li role="presentation" className="px-3 py-2 text-sm text-blue-100/60">
              Brak klientów dla podanej frazy.
            </li>
          )}
          {options.map((client, index) => (
            <li
              key={client.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={selected?.id === client.id}
              className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm ${
                index === highlighted ? "bg-purple-600/40 text-white" : "text-blue-100/80"
              } ${selected?.id === client.id ? "font-medium" : ""}`}
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onMouseEnter={() => {
                setHighlighted(index);
              }}
              onClick={() => {
                selectClient(client);
              }}
            >
              <span>{client.full_name}</span>
              <span className="ml-auto font-mono text-xs text-blue-100/50">{client.phone}</span>
              {selected?.id === client.id && <Check className="size-4 text-purple-300" />}
            </li>
          ))}
          {!loading && query.trim() && options.length === limit && (
            <li role="presentation" className="border-t border-white/10 px-3 py-2 text-xs text-blue-100/50">
              Pokazano pierwsze {limit} wyników — zawęź frazę.
            </li>
          )}
        </ul>
      )}
      {error && (
        <p
          role="alert"
          className="mt-2 rounded-lg border border-red-500/30 bg-red-900/30 px-3 py-2 text-sm text-red-300"
        >
          {error}
        </p>
      )}
    </div>
  );
}
