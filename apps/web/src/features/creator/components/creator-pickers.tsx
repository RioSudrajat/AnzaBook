import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { booksListQuery } from "@/features/books/queries";
import { spotsListQuery } from "@/features/spots/queries";

export type AttachedBook = {
  id: string;
  title: string;
  author: string;
};

export type AttachedSpot = {
  id: string;
  name: string;
  city: string;
};

export function useDebouncedValue(value: string, delayMs = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export function PickerShell({
  label,
  query,
  onQueryChange,
  autoFocus = true,
  children,
}: {
  label: string;
  query: string;
  onQueryChange: (value: string) => void;
  autoFocus?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="mt-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-2">
      <div className="flex items-center gap-2 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5">
        <Search className="size-4 text-muted-foreground" aria-hidden="true" />
        <input
          autoFocus={autoFocus}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          aria-label={label}
          placeholder={label}
          className="min-h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="mt-1 max-h-52 overflow-y-auto">{children}</div>
    </div>
  );
}

function PickerStatus({ children }: { children: ReactNode }) {
  return (
    <p className="px-2 py-3 text-center text-xs text-muted-foreground">
      {children}
    </p>
  );
}

export function BookPicker({
  onPick,
  autoFocus = true,
}: {
  onPick: (book: AttachedBook) => void;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim());
  const booksQuery = useQuery({
    ...booksListQuery({ search: search || undefined, limit: 6 }),
  });
  const items = booksQuery.data?.data ?? [];

  return (
    <PickerShell
      label="Cari judul buku"
      query={query}
      onQueryChange={setQuery}
      autoFocus={autoFocus}
    >
      {booksQuery.isLoading ? (
        <PickerStatus>Mencari buku…</PickerStatus>
      ) : booksQuery.isError ? (
        <PickerStatus>Daftar buku belum bisa dimuat.</PickerStatus>
      ) : items.length === 0 ? (
        <PickerStatus>Buku tidak ditemukan.</PickerStatus>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() =>
                  onPick({
                    id: item.id,
                    title: item.title,
                    author: item.author,
                  })
                }
                className="flex w-full min-h-11 flex-col items-start rounded-lg px-2.5 py-1.5 text-left hover:bg-muted cursor-pointer"
              >
                <span className="text-sm font-medium">{item.title}</span>
                <span className="text-xs text-muted-foreground">
                  {item.author}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </PickerShell>
  );
}

export function SpotPicker({
  onPick,
  autoFocus = true,
}: {
  onPick: (spot: AttachedSpot) => void;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim());
  const spotsQuery = useQuery({
    ...spotsListQuery({ q: search || undefined, limit: 6, sort: "popular" }),
  });
  const items = spotsQuery.data?.data ?? [];

  return (
    <PickerShell
      label="Cari sudut baca"
      query={query}
      onQueryChange={setQuery}
      autoFocus={autoFocus}
    >
      {spotsQuery.isLoading ? (
        <PickerStatus>Mencari sudut baca…</PickerStatus>
      ) : spotsQuery.isError ? (
        <PickerStatus>Sudut baca belum bisa dimuat.</PickerStatus>
      ) : items.length === 0 ? (
        <PickerStatus>Sudut baca tidak ditemukan.</PickerStatus>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() =>
                  onPick({ id: item.id, name: item.name, city: item.city })
                }
                className="flex w-full min-h-11 flex-col items-start rounded-lg px-2.5 py-1.5 text-left hover:bg-muted cursor-pointer"
              >
                <span className="text-sm font-medium">{item.name}</span>
                <span className="text-xs text-muted-foreground">
                  {item.city}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </PickerShell>
  );
}
