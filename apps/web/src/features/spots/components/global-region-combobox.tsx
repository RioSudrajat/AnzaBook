import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Globe2,
  Loader2,
  MapPin,
  Search,
  X,
} from "lucide-react";
import {
  findCountryByCode,
  searchWorldCountries,
} from "@starter/shared/geo/countries";
import { useSpotCities, useSpotCountries, useSpotPlaceSearch } from "../hooks";

export type SelectedCityOption = {
  city: string;
  province?: string;
  countryCode?: string;
  countryName?: string;
  lat: number | null;
  lng: number | null;
  bbox?: [number, number, number, number] | null;
  source: "database" | "osm";
};

function useDebouncedValue(value: string, delayMs = 260): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export function GlobalCountryCombobox({
  value,
  onSelectCountry,
  className = "",
}: {
  value: string | undefined;
  onSelectCountry: (
    countryCode: string | undefined,
    countryName?: string,
  ) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const { data: spotCountries = [] } = useSpotCountries();

  const selectedEntry = value ? findCountryByCode(value) : null;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const countMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of spotCountries) {
      map.set(c.countryCode.toUpperCase(), c.count);
    }
    return map;
  }, [spotCountries]);

  const options = useMemo(() => {
    const matches = searchWorldCountries(query, 30);
    return [...matches].sort((a, b) => {
      const ca = countMap.get(a.code) ?? 0;
      const cb = countMap.get(b.code) ?? 0;
      if (query.trim().length === 0 && ca !== cb) return cb - ca;
      return 0;
    });
  }, [query, countMap]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => {
          setOpen((prev) => !prev);
          setQuery("");
        }}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Globe2
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="truncate">
            {selectedEntry ? selectedEntry.nameId : "Semua Negara"}
          </span>
        </span>
        <ChevronDown
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          data-lenis-prevent=""
          className="absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xl"
        >
          <div className="flex items-center gap-2 border-b border-border px-2.5 py-2">
            <Search
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari negara (Indonesia, Jepang...)"
              aria-label="Cari negara"
              className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Hapus pencarian negara"
                className="rounded p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          <ul
            id={listId}
            role="listbox"
            aria-label="Daftar negara"
            className="max-h-60 overflow-y-auto overscroll-contain p-1"
          >
            <li role="option" aria-selected={!value}>
              <button
                type="button"
                onClick={() => {
                  onSelectCountry(undefined, undefined);
                  setOpen(false);
                }}
                className={`flex min-h-10 w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-muted ${
                  !value ? "bg-muted/70 font-semibold" : ""
                }`}
              >
                <span>Semua Negara</span>
                {!value && (
                  <Check className="size-3.5 text-[var(--color-accent)]" />
                )}
              </button>
            </li>

            {options.map((country) => {
              const count = countMap.get(country.code) ?? 0;
              const isSelected = value?.toUpperCase() === country.code;
              return (
                <li key={country.code} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCountry(country.code, country.nameId);
                      setOpen(false);
                    }}
                    className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-muted ${
                      isSelected ? "bg-muted/70 font-semibold" : ""
                    }`}
                  >
                    <span className="min-w-0 truncate">
                      {country.nameId}
                      {country.nameEn !== country.nameId ? (
                        <span className="ml-1 text-muted-foreground">
                          ({country.nameEn})
                        </span>
                      ) : null}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {count > 0 && (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {count}
                        </span>
                      )}
                      {isSelected && (
                        <Check className="size-3.5 text-[var(--color-accent)]" />
                      )}
                    </span>
                  </button>
                </li>
              );
            })}

            {options.length === 0 && (
              <li className="px-3 py-4 text-center text-xs text-muted-foreground">
                Negara tidak ditemukan.
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export function GlobalCityCombobox({
  countryCode,
  cityValue,
  onSelectCity,
  onClearCity,
  className = "",
}: {
  countryCode?: string;
  cityValue?: string;
  onSelectCity: (option: SelectedCityOption) => void;
  onClearCity: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query.trim(), 260);
  const containerRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const { data: dbCities = [] } = useSpotCities(countryCode);
  const { data: globalPlaces = [], isFetching: isSearchingGlobal } =
    useSpotPlaceSearch({
      q: debouncedQuery,
      countryCode,
      kind: "city",
      limit: 8,
    });
  const isDebouncing =
    query.trim().length >= 2 && query.trim() !== debouncedQuery;
  const isLoadingCities = isSearchingGlobal || isDebouncing;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const combinedOptions = useMemo(() => {
    const qLower = query.trim().toLowerCase();
    const seen = new Set<string>();
    const results: Array<
      SelectedCityOption & { spotCount?: number; subtitle?: string }
    > = [];

    for (const c of dbCities) {
      if (qLower && !c.city.toLowerCase().includes(qLower)) continue;
      const key = `${c.city.toLowerCase()}|${(c.countryCode ?? countryCode ?? "").toUpperCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({
        city: c.city,
        province: c.province ?? undefined,
        countryCode: c.countryCode,
        countryName: c.country,
        lat: c.latitude,
        lng: c.longitude,
        bbox: null,
        spotCount: c.count,
        subtitle:
          [c.province, c.country].filter(Boolean).join(", ") || undefined,
        source: "database",
      });
    }

    for (const p of globalPlaces) {
      const key = `${p.city.toLowerCase()}|${(p.countryCode ?? "").toUpperCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({
        city: p.city,
        province: p.province ?? undefined,
        countryCode: p.countryCode ?? undefined,
        countryName: p.country ?? undefined,
        lat: p.latitude,
        lng: p.longitude,
        bbox: p.bbox ? ([...p.bbox] as [number, number, number, number]) : null,
        spotCount: p.spotCount,
        subtitle:
          [p.province, p.country].filter(Boolean).join(", ") || undefined,
        source: p.source,
      });
    }

    return results;
  }, [countryCode, dbCities, globalPlaces, query]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => {
          setOpen((prev) => !prev);
          setQuery("");
        }}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="flex min-w-0 items-center gap-2">
          <MapPin
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="truncate">
            {cityValue?.trim() || "Cari kota mana pun..."}
          </span>
        </span>
        <ChevronDown
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          data-lenis-prevent=""
          className="absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xl"
        >
          <div className="flex items-center gap-2 border-b border-border px-2.5 py-2">
            <Search
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ketik nama kota (Bandung, Tokyo, London...)"
              aria-label="Cari kota"
              className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {isLoadingCities ? (
              <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
            ) : query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Hapus pencarian kota"
                className="rounded p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            ) : null}
          </div>

          <ul
            id={listId}
            role="listbox"
            aria-label="Daftar kota"
            className="max-h-60 overflow-y-auto overscroll-contain p-1"
          >
            <li role="option" aria-selected={!cityValue}>
              <button
                type="button"
                onClick={() => {
                  onClearCity();
                  setOpen(false);
                }}
                className={`flex min-h-10 w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-muted ${
                  !cityValue ? "bg-muted/70 font-semibold" : ""
                }`}
              >
                <span>Semua Kota</span>
                {!cityValue && (
                  <Check className="size-3.5 text-[var(--color-accent)]" />
                )}
              </button>
            </li>

            {combinedOptions.map((item, idx) => {
              const isSelected =
                cityValue?.toLowerCase() === item.city.toLowerCase();
              return (
                <li
                  key={`${item.city}-${item.countryCode ?? "x"}-${idx}`}
                  role="option"
                  aria-selected={isSelected}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCity(item);
                      setOpen(false);
                    }}
                    className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-muted ${
                      isSelected ? "bg-muted/70 font-semibold" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-foreground">
                        {item.city}
                      </p>
                      {item.subtitle && (
                        <p className="truncate text-[10px] text-muted-foreground">
                          {item.subtitle}
                        </p>
                      )}
                    </div>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {typeof item.spotCount === "number" &&
                      item.spotCount > 0 ? (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {item.spotCount} titik
                        </span>
                      ) : item.source === "osm" ? (
                        <span className="rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          Global
                        </span>
                      ) : null}
                      {isSelected && (
                        <Check className="size-3.5 text-[var(--color-accent)]" />
                      )}
                    </span>
                  </button>
                </li>
              );
            })}

            {combinedOptions.length === 0 && isLoadingCities && (
              <li className="px-3 py-4 text-center text-xs text-muted-foreground">
                Mencari kota...
              </li>
            )}

            {combinedOptions.length === 0 && !isLoadingCities && (
              <li className="px-3 py-4 text-center text-xs text-muted-foreground">
                {query.trim().length < 2
                  ? "Ketik minimal 2 huruf untuk mencari kota di seluruh dunia."
                  : "Kota tidak ditemukan."}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
