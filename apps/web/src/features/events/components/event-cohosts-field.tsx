import * as React from "react";
import { Loader2, Plus, Search, Trash2, Users, X } from "lucide-react";
import { sanitizeCoHostAvatarUrl } from "@starter/shared/validators/community";
import type {
  CollaboratorEntityKind,
  EventCoHostDto,
  EventCollaboratorSuggestionDto,
} from "@starter/shared/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchEventCollaborators } from "../api";

interface EventCoHostsFieldProps {
  coHosts: EventCoHostDto[];
  onChange: (next: EventCoHostDto[]) => void;
  calendarSlug?: string;
  variant?: "default" | "ruled";
  calendars?: unknown[];
}

const KIND_BADGE_LABELS: Record<CollaboratorEntityKind, string> = {
  user: "Pengguna",
  author: "Penulis",
  community: "Komunitas",
  publisher: "Penerbit",
};

export function EventCoHostsField({
  coHosts,
  onChange,
}: EventCoHostsFieldProps) {
  const [isAdding, setIsAdding] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedSuggestion, setSelectedSuggestion] =
    React.useState<EventCollaboratorSuggestionDto | null>(null);
  const [roleDraft, setRoleDraft] = React.useState("Co-Host");
  const [suggestions, setSuggestions] = React.useState<
    EventCollaboratorSuggestionDto[]
  >([]);
  const [isSearching, setIsSearching] = React.useState(false);

  React.useEffect(() => {
    const trimmed = searchQuery.trim();
    if (
      !isAdding ||
      !trimmed ||
      (selectedSuggestion && selectedSuggestion.name === searchQuery)
    ) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setIsSearching(true);
      void searchEventCollaborators(trimmed, controller.signal)
        .then((items) => {
          if (!controller.signal.aborted) {
            setSuggestions(items);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSuggestions([]);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsSearching(false);
          }
        });
    }, 180);

    return () => {
      clearTimeout(timer);
      setIsSearching(false);
      controller.abort();
    };
  }, [isAdding, searchQuery, selectedSuggestion]);

  const addCoHostEntry = (entry: EventCoHostDto) => {
    if (coHosts.length >= 5) return;
    const trimmedName = entry.name.trim();
    if (!trimmedName) return;
    const duplicate = coHosts.some(
      (item) =>
        item.name.toLowerCase() === trimmedName.toLowerCase() ||
        (entry.userId && item.userId === entry.userId),
    );
    if (duplicate) return;

    const cleanAvatarUrl = sanitizeCoHostAvatarUrl(entry.avatarUrl);
    onChange([
      ...coHosts,
      {
        ...(entry.userId ? { userId: entry.userId } : {}),
        name: trimmedName.slice(0, 100),
        ...(cleanAvatarUrl ? { avatarUrl: cleanAvatarUrl } : {}),
        ...(entry.roleLabel?.trim()
          ? { roleLabel: entry.roleLabel.trim().slice(0, 60) }
          : {}),
      },
    ]);
  };

  const handleSelectSuggestion = (item: EventCollaboratorSuggestionDto) => {
    setSelectedSuggestion(item);
    setSearchQuery(item.name);
    setSuggestions([]);
  };

  const handleAdd = () => {
    const name = (selectedSuggestion?.name ?? searchQuery).trim();
    if (!name) return;

    const roleLabel = roleDraft.trim() || "Co-Host";
    addCoHostEntry({
      ...(selectedSuggestion?.userId
        ? { userId: selectedSuggestion.userId }
        : {}),
      name,
      ...(selectedSuggestion?.avatarUrl
        ? { avatarUrl: selectedSuggestion.avatarUrl }
        : {}),
      roleLabel,
    });

    setSearchQuery("");
    setSelectedSuggestion(null);
    setSuggestions([]);
    setRoleDraft("Co-Host");
    setIsAdding(false);
  };

  const handleRemove = (index: number) => {
    onChange(coHosts.filter((_, idx) => idx !== index));
  };

  const showDropdown =
    isAdding &&
    searchQuery.trim().length > 0 &&
    !selectedSuggestion &&
    (isSearching || suggestions.length > 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users
            className="size-4 text-[var(--color-accent)] shrink-0"
            aria-hidden="true"
          />
          <span className="text-xs font-semibold text-foreground">
            Co-Host &amp; Kolaborator
          </span>
          <span className="text-[11px] font-mono text-muted-foreground">
            ({coHosts.length}/5)
          </span>
        </div>

        {coHosts.length < 5 && !isAdding && (
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className="min-h-11 px-2 text-xs font-medium text-[var(--color-accent-text)] hover:underline cursor-pointer"
          >
            + Tambah
          </button>
        )}
      </div>

      {coHosts.length > 0 && (
        <ul className="space-y-1.5">
          {coHosts.map((host, idx) => (
            <li
              key={`${host.userId || host.name}-${idx}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-[var(--color-paper-2)] px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                {host.avatarUrl ? (
                  <img
                    src={host.avatarUrl}
                    alt={host.name}
                    className="size-6 rounded-full object-cover border border-border shrink-0"
                  />
                ) : (
                  <div className="size-6 rounded-full bg-[var(--color-accent-soft)] flex items-center justify-center font-bold text-[10px] text-[var(--color-accent-text)] shrink-0">
                    {host.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <span className="font-medium text-foreground truncate">
                  {host.name}
                </span>
                {host.roleLabel && (
                  <span className="rounded bg-card px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground border border-border shrink-0">
                    {host.roleLabel}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleRemove(idx)}
                aria-label={`Hapus ${host.name}`}
                className="size-9 flex items-center justify-center text-muted-foreground hover:text-[var(--color-error)] cursor-pointer shrink-0"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {isAdding && (
        <div className="rounded-xl border border-border bg-card p-3 space-y-2.5">
          <div className="relative">
            <Search
              className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                const next = e.target.value;
                setSearchQuery(next);
                if (!next.trim()) {
                  setSuggestions([]);
                  setIsSearching(false);
                }
                if (selectedSuggestion) setSelectedSuggestion(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (suggestions.length > 0 && !selectedSuggestion) {
                    handleSelectSuggestion(suggestions[0]);
                  } else {
                    handleAdd();
                  }
                }
              }}
              placeholder="Cari @username atau nama (pengguna, penulis, komunitas, penerbit)..."
              aria-label="Nama kolaborator acara"
              className="h-11 bg-[var(--color-paper-2)] border-border text-xs pl-9 pr-9"
              autoFocus
            />
            {isSearching && (
              <Loader2
                className="size-3.5 animate-spin text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            )}

            {showDropdown && (
              <ul
                role="listbox"
                aria-label="Hasil pencarian kolaborator"
                className="absolute top-full left-0 right-0 z-50 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-border bg-card p-1.5 shadow-xl space-y-1"
              >
                {isSearching && suggestions.length === 0 ? (
                  <li className="px-3 py-2 text-xs text-muted-foreground">
                    Mencari profil...
                  </li>
                ) : (
                  suggestions.map((item) => {
                    const safeAvatar = sanitizeCoHostAvatarUrl(item.avatarUrl);
                    return (
                      <li key={item.key}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={false}
                          onClick={() => handleSelectSuggestion(item)}
                          className="w-full min-h-11 flex items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--color-paper-2)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {safeAvatar ? (
                              <img
                                src={safeAvatar}
                                alt={item.name}
                                className="size-7 rounded-full object-cover border border-border shrink-0"
                              />
                            ) : (
                              <div className="size-7 rounded-full bg-[var(--color-accent-soft)] flex items-center justify-center font-bold text-[10px] text-[var(--color-accent-text)] shrink-0">
                                {item.name.slice(0, 1).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-medium text-foreground truncate">
                                {item.name}
                              </p>
                              <p className="text-[11px] font-mono text-muted-foreground truncate">
                                {item.handle ? `@${item.handle}` : ""}
                                {item.handle && item.subtitle ? " · " : ""}
                                {item.subtitle || ""}
                              </p>
                            </div>
                          </div>
                          <span className="rounded bg-[var(--color-paper-2)] border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground shrink-0">
                            {KIND_BADGE_LABELS[item.kind]}
                          </span>
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              type="text"
              value={roleDraft}
              onChange={(e) => setRoleDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleAdd();
                }
              }}
              placeholder="Peran (mis. Co-Host, Moderator, Pembicara)"
              aria-label="Peran kolaborator acara"
              maxLength={60}
              className="h-11 flex-1 bg-[var(--color-paper-2)] border-border text-xs"
            />
            <div className="flex gap-2 shrink-0">
              <Button
                type="button"
                onClick={handleAdd}
                disabled={!searchQuery.trim()}
                className="min-h-11 bg-[var(--color-accent)] text-[var(--color-accent-ink)] text-xs font-semibold cursor-pointer"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Tambah</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsAdding(false);
                  setSearchQuery("");
                  setSelectedSuggestion(null);
                  setSuggestions([]);
                }}
                aria-label="Batal tambah kolaborator"
                className="min-h-11 px-3 text-xs cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
