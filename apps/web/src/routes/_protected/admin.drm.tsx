import { useState } from "react";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { ApiError } from "@/lib/api/client";
import { AdminCmsDashboard } from "@/features/admin/components/admin-cms-dashboard";
import { useManualFreezeAdminDrmReader } from "@/features/admin/hooks";

export const Route = createFileRoute("/_protected/admin/drm")({
  beforeLoad: ({ context }) => {
    if (!roleHasPermission(context.session?.user.role, { drm: ["read"] })) {
      throw notFound();
    }
  },
  head: () => ({
    meta: [{ title: `Keamanan DRM | ${siteConfig.name}` }],
  }),
  component: AdminDrmRoute,
});

function AdminDrmRoute() {
  const { user } = Route.useRouteContext().session;
  const canManage = roleHasPermission(user.role, { drm: ["manage"] });
  const freezeMutation = useManualFreezeAdminDrmReader();

  const [targetUserId, setTargetUserId] = useState("");
  const [reason, setReason] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleFreeze = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      await freezeMutation.mutateAsync({
        userId: targetUserId.trim(),
        reason: reason.trim(),
      });
      setTargetUserId("");
      setReason("");
      setStatusMsg("Akses E-Reader akun tersebut berhasil dibekukan.");
    } catch (err) {
      setStatusMsg(
        err instanceof ApiError ? err.message : "Gagal membekukan akun.",
      );
    }
  };

  return (
    <div className="space-y-5">
      {canManage && (
        <form
          onSubmit={handleFreeze}
          className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ShieldAlert
              className="size-4 text-orange-600"
              aria-hidden="true"
            />
            Pembekuan E-Reader Manual
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <input
              required
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              placeholder="ID Pengguna (dari hasil lacak watermark)"
              aria-label="ID Pengguna target DRM"
              className="min-h-9 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-mono"
            />
            <input
              required
              minLength={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Alasan pembekuan manual (min 5 karakter)"
              aria-label="Alasan pembekuan DRM"
              className="min-h-9 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs"
            />
            <button
              type="submit"
              disabled={freezeMutation.isPending}
              className="min-h-9 rounded-xl bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
            >
              {freezeMutation.isPending
                ? "Membekukan..."
                : "Bekukan Akses Baca"}
            </button>
          </div>
          {statusMsg && (
            <p className="text-xs text-muted-foreground">{statusMsg}</p>
          )}
        </form>
      )}

      <AdminCmsDashboard
        currentUser={user}
        activeTabProp="drm-security"
        embedded
      />
    </div>
  );
}
