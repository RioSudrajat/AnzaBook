import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  BarChart3,
  ExternalLink,
  EyeOff,
  FileText,
  Globe,
  MessageSquare,
  Pencil,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import type { CreatorPostDto, CreatorPostStatus } from "@starter/shared/types";
import { NOTE_MAX_LENGTH } from "@starter/shared/validators/creator";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/client";
import {
  useDeleteCreatorPost,
  useMyCreatorPosts,
  useUpdateCreatorPost,
} from "../hooks";
import { roleHasPermission } from "@starter/shared/permissions";
import { authClient } from "@/lib/auth-client";
import { useMySocialProfile } from "@/features/social/hooks";
import { ComposerMenu } from "./composer-menu";
import { StudioAnalyticsPanel } from "./studio-analytics-panel";
import { PartnerFinancePanel } from "@/features/partner-finance/components/partner-finance-panel";

type CreatorWorkspaceProps = {
  userId?: string;
  canCreateBook: boolean;
  canUsePaidTier: boolean;
  onStartBookManuscript?: () => void;
};

type WorkspaceTab =
  "published" | "draft" | "unpublished" | "analytics" | "finance";

const WORKSPACE_TABS: ReadonlyArray<{ id: WorkspaceTab; label: string }> = [
  { id: "published", label: "Diterbitkan" },
  { id: "draft", label: "Draf" },
  { id: "unpublished", label: "Disembunyikan" },
  { id: "analytics", label: "Analitik" },
  { id: "finance", label: "Keuangan" },
];

export function CreatorWorkspace({
  userId,
  canCreateBook,
  canUsePaidTier,
  onStartBookManuscript,
}: CreatorWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("published");
  const [typeFilter, setTypeFilter] = useState<"all" | "note" | "article">(
    "all",
  );
  const [editingPost, setEditingPost] = useState<CreatorPostDto | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBodyText, setEditBodyText] = useState("");
  const [editTopicTag, setEditTopicTag] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [deletingPost, setDeletingPost] = useState<CreatorPostDto | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const editDialogRef = useRef<HTMLDialogElement>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  const { data: session } = authClient.useSession();
  const { data: myProfile } = useMySocialProfile(Boolean(session?.user));
  const canCreateEvent =
    Boolean(session?.user) &&
    (roleHasPermission(session?.user.role, { events: ["manage-any"] }) ||
      Boolean(
        myProfile?.managedCommunities?.some(
          (c) => c.verificationStatus === "verified",
        ),
      ));

  const postsQuery = useMyCreatorPosts(
    {
      status:
        activeTab === "analytics" || activeTab === "finance"
          ? "all"
          : activeTab,
      postType: typeFilter,
      limit: 30,
    },
    activeTab !== "analytics" && activeTab !== "finance",
  );
  const updateMutation = useUpdateCreatorPost();
  const deleteMutation = useDeleteCreatorPost();

  const posts = postsQuery.data ?? [];

  useEffect(() => {
    const dialog = editDialogRef.current;
    if (!dialog) return;
    if (editingPost && !dialog.open) dialog.showModal();
    else if (!editingPost && dialog.open) dialog.close();
  }, [editingPost]);

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return;
    if (deletingPost && !dialog.open) dialog.showModal();
    else if (!deletingPost && dialog.open) dialog.close();
  }, [deletingPost]);

  const openEditor = (post: CreatorPostDto) => {
    setEditError(null);
    setEditTitle(post.title ?? "");
    setEditBodyText(post.bodyText);
    setEditTopicTag(post.topicTag ?? "");
    setEditingPost(post);
  };

  const handleSaveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingPost) return;
    const trimmedBody = editBodyText.trim();
    if (!trimmedBody) {
      setEditError("Isi karya tidak boleh kosong.");
      return;
    }
    if (
      editingPost.postType === "note" &&
      trimmedBody.length > NOTE_MAX_LENGTH
    ) {
      setEditError(`Catatan maksimal ${NOTE_MAX_LENGTH} karakter.`);
      return;
    }
    setEditError(null);
    try {
      await updateMutation.mutateAsync({
        id: editingPost.id,
        input: {
          title:
            editingPost.postType === "article"
              ? editTitle.trim() || undefined
              : undefined,
          bodyText: trimmedBody,
          topicTag: editTopicTag.trim() || null,
        },
      });
      setEditingPost(null);
    } catch (err) {
      setEditError(
        err instanceof ApiError
          ? err.message
          : "Gagal menyimpan perubahan karya. Coba lagi.",
      );
    }
  };

  const handleStatusChange = async (id: string, status: CreatorPostStatus) => {
    setActionError(null);
    try {
      await updateMutation.mutateAsync({ id, input: { status } });
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Gagal memperbarui status karya. Coba lagi.",
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingPost) return;
    setActionError(null);
    try {
      await deleteMutation.mutateAsync(deletingPost.id);
      setDeletingPost(null);
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Gagal menghapus karya. Coba lagi.",
      );
      setDeletingPost(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-serif text-lg font-bold text-foreground">
            Ruang Karya &amp; Analitik
          </h3>
          <p className="text-xs text-muted-foreground max-w-xl leading-relaxed">
            Kelola Catatan, Artikel, dan status publikasi Anda (Diterbitkan,
            Draf, atau Disembunyikan), lalu pantau perkembangan pembaca dalam
            satu tempat.
          </p>
        </div>

        <div className="w-full sm:w-44 shrink-0">
          <ComposerMenu
            isSignedIn
            canCreateBook={canCreateBook}
            canCreateEvent={canCreateEvent}
            canUsePaidTier={canUsePaidTier}
            onStartBookManuscript={onStartBookManuscript}
          />
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-xs text-destructive"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Tutup pesan kesalahan"
            className="inline-flex size-7 items-center justify-center rounded-full hover:bg-destructive/10 cursor-pointer"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-rule)] pb-3">
        <div
          role="tablist"
          aria-label="Status karya kreator"
          className="flex flex-nowrap overflow-x-auto gap-1.5"
        >
          {WORKSPACE_TABS.filter(
            (tab) => tab.id !== "finance" || Boolean(userId),
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? "bg-foreground text-background"
                  : "border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.id === "analytics" && (
                <BarChart3 className="size-3.5" aria-hidden="true" />
              )}
              {tab.id === "finance" && (
                <Wallet className="size-3.5" aria-hidden="true" />
              )}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {activeTab !== "analytics" && activeTab !== "finance" && (
          <div className="inline-flex gap-1 text-xs">
            {(["all", "note", "article"] as const).map((filter) => (
              <button
                key={filter}
                type="button"
                aria-pressed={typeFilter === filter}
                onClick={() => setTypeFilter(filter)}
                className={`min-h-8 rounded-lg px-2.5 font-medium cursor-pointer ${
                  typeFilter === filter
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {filter === "all"
                  ? "Semua"
                  : filter === "note"
                    ? "Catatan"
                    : "Artikel"}
              </button>
            ))}
          </div>
        )}
      </div>

      {activeTab === "analytics" ? (
        <StudioAnalyticsPanel
          entityType={canCreateBook ? "author" : "user"}
          heading={
            canCreateBook ? "Analitik Studio Penulis" : "Analitik Ruang Karya"
          }
        />
      ) : activeTab === "finance" && userId ? (
        <PartnerFinancePanel
          ownerType="author"
          ownerId={userId}
          heading="Dompet & Royalti Penulis"
          subtitle="Pantau royalti Nakama, bagi hasil penjualan buku, rekening tujuan, dan pengajuan pencairan dana."
          canManageAffiliates={false}
        />
      ) : postsQuery.isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-24 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : postsQuery.isError ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center space-y-3"
        >
          <p className="text-sm font-medium text-foreground">
            Gagal memuat daftar karya Anda.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void postsQuery.refetch()}
            className="min-h-10"
          >
            Coba Lagi
          </Button>
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--color-rule)] p-8 text-center space-y-2">
          <p className="text-sm font-medium text-foreground">
            Belum ada karya di tab ini.
          </p>
          <p className="text-xs text-muted-foreground">
            Gunakan tombol Buat di kanan atas untuk menulis Catatan singkat atau
            Artikel baru.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {posts.map((post) => (
            <div
              key={post.id}
              className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-muted-foreground">
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-foreground">
                    {post.postType === "note" ? (
                      <MessageSquare className="size-3" aria-hidden="true" />
                    ) : (
                      <FileText className="size-3" aria-hidden="true" />
                    )}
                    {post.postType === "note" ? "Catatan" : "Artikel"}
                  </span>
                  {post.accessTier === "paid" && (
                    <span className="rounded-md bg-[var(--color-accent-soft)] px-2 py-0.5 text-foreground">
                      Berbayar
                    </span>
                  )}
                  <span>
                    Diperbarui{" "}
                    {new Date(post.updatedAt).toLocaleDateString("id-ID", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      timeZone: "Asia/Jakarta",
                    })}
                  </span>
                </div>

                {post.title && (
                  <h4 className="font-serif text-base font-bold text-foreground">
                    {post.title}
                  </h4>
                )}
                <p className="line-clamp-2 text-xs text-muted-foreground leading-relaxed">
                  {post.excerpt || post.bodyText}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {post.status === "published" && (
                  <Button
                    asChild
                    size="sm"
                    variant="ghost"
                    className="min-h-9 text-xs"
                  >
                    {post.postType === "note" ? (
                      <Link to="/notes/$id" params={{ id: post.id }}>
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                        Buka
                      </Link>
                    ) : (
                      <Link
                        to="/discussions/$type/$id"
                        params={{ type: "article", id: post.id }}
                      >
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                        Buka
                      </Link>
                    )}
                  </Button>
                )}

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openEditor(post)}
                  className="min-h-9 text-xs"
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  Sunting
                </Button>

                {post.status !== "published" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={updateMutation.isPending}
                    onClick={() =>
                      void handleStatusChange(post.id, "published")
                    }
                    className="min-h-9 text-xs"
                  >
                    <Globe className="size-3.5" aria-hidden="true" />
                    Terbitkan
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={updateMutation.isPending}
                    onClick={() =>
                      void handleStatusChange(post.id, "unpublished")
                    }
                    className="min-h-9 text-xs"
                  >
                    <EyeOff className="size-3.5" aria-hidden="true" />
                    Sembunyikan
                  </Button>
                )}

                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={deleteMutation.isPending}
                  onClick={() => setDeletingPost(post)}
                  aria-label="Hapus karya"
                  className="min-h-9 text-destructive hover:text-destructive"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Dialog Sunting Karya */}
      <dialog
        ref={editDialogRef}
        aria-labelledby="creator-edit-dialog-title"
        onCancel={() => setEditingPost(null)}
        onClick={(event) => {
          if (event.target === editDialogRef.current) setEditingPost(null);
        }}
        className="m-auto w-[min(92vw,540px)] rounded-2xl border border-border bg-card p-6 text-foreground shadow-2xl backdrop:bg-black/70"
      >
        {editingPost && (
          <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h2
                id="creator-edit-dialog-title"
                className="font-serif text-lg font-bold"
              >
                Sunting{" "}
                {editingPost.postType === "note" ? "Catatan" : "Artikel"}
              </h2>
              <button
                type="button"
                onClick={() => setEditingPost(null)}
                aria-label="Tutup"
                className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            {editingPost.postType === "article" && (
              <div className="space-y-1.5">
                <Label htmlFor="edit-post-title">Judul Artikel</Label>
                <Input
                  id="edit-post-title"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  maxLength={180}
                  required
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="edit-post-topic">Topik (Opsional)</Label>
              <Input
                id="edit-post-topic"
                value={editTopicTag}
                onChange={(e) => setEditTopicTag(e.target.value)}
                maxLength={40}
                placeholder="Contoh: Sastra, Resensi, Catatan Baca"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-post-body">Isi Karya</Label>
              <Textarea
                id="edit-post-body"
                rows={6}
                value={editBodyText}
                onChange={(e) => setEditBodyText(e.target.value)}
                maxLength={
                  editingPost.postType === "note" ? NOTE_MAX_LENGTH : 20_000
                }
                required
              />
            </div>

            {editError && (
              <p role="alert" className="text-xs text-destructive">
                {editError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingPost(null)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? "Menyimpan..." : "Simpan Perubahan"}
              </Button>
            </div>
          </form>
        )}
      </dialog>

      {/* Dialog Konfirmasi Hapus Karya */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="creator-delete-dialog-title"
        onCancel={() => setDeletingPost(null)}
        onClick={(event) => {
          if (event.target === deleteDialogRef.current) setDeletingPost(null);
        }}
        className="m-auto w-[min(92vw,420px)] rounded-2xl border border-border bg-card p-6 text-foreground shadow-2xl backdrop:bg-black/70"
      >
        {deletingPost && (
          <div className="space-y-4">
            <h2
              id="creator-delete-dialog-title"
              className="font-serif text-lg font-bold"
            >
              Hapus karya ini?
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Karya dan seluruh balasan yang terkait akan dihapus secara
              permanen. Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                autoFocus
                onClick={() => setDeletingPost(null)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deleteMutation.isPending}
                onClick={() => void handleConfirmDelete()}
              >
                {deleteMutation.isPending ? "Menghapus..." : "Hapus Permanen"}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
