import { useState } from "react";
import { Calculator } from "lucide-react";
import { usePublicEconomicRates } from "../hooks";

const idrFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

function formatIdr(value: number): string {
  return idrFormatter.format(Math.max(0, Math.round(value)));
}

function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
}

export type NetRevenueCalculatorProps = {
  priceIdr: number;
  authorRoyaltyShareBps?: number | null;
  showCoSplit?: boolean;
};

export function NetRevenueCalculator({
  priceIdr,
  authorRoyaltyShareBps = null,
  showCoSplit = false,
}: NetRevenueCalculatorProps) {
  const { data: rates, isLoading } = usePublicEconomicRates(true);
  const [simulatedAffiliatePct, setSimulatedAffiliatePct] = useState(0);

  const safePrice =
    Number.isFinite(priceIdr) && priceIdr > 0 ? Math.round(priceIdr) : 0;
  const platformFeeBps = rates?.singlePurchasePlatformFeeBps ?? 1500;
  const clearanceDays = rates?.escrowClearanceDaysBook ?? 3;
  const maxAffiliatePct = Math.max(
    0,
    Math.floor((10_000 - platformFeeBps) / 100),
  );
  const clampedAffiliatePct = Math.min(
    Math.max(simulatedAffiliatePct, 0),
    maxAffiliatePct,
  );
  const affiliateBps = Math.round(clampedAffiliatePct * 100);

  const platformFeeIdr = Math.round((safePrice * platformFeeBps) / 10_000);
  const basePartnerIdr = Math.max(0, safePrice - platformFeeIdr);
  const affiliateIdr =
    affiliateBps > 0
      ? Math.min(
          Math.round((safePrice * affiliateBps) / 10_000),
          basePartnerIdr,
        )
      : 0;
  const netPartnerIdr = Math.max(0, basePartnerIdr - affiliateIdr);

  const coSplitBps =
    showCoSplit &&
    authorRoyaltyShareBps !== null &&
    authorRoyaltyShareBps > 0 &&
    authorRoyaltyShareBps <= 10_000
      ? authorRoyaltyShareBps
      : 0;
  const authorShareIdr =
    coSplitBps > 0 ? Math.round((netPartnerIdr * coSplitBps) / 10_000) : 0;
  const publisherShareIdr = Math.max(0, netPartnerIdr - authorShareIdr);

  return (
    <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold text-[var(--color-ink)] inline-flex items-center gap-1.5">
          <Calculator
            className="size-3.5 text-[var(--color-accent)]"
            aria-hidden="true"
          />
          <span>Simulasi Penerimaan Bersih per Penjualan</span>
        </p>
        <span className="font-mono text-[11px] text-[var(--color-muted)]">
          {isLoading ? "Memuat tarif…" : `Kliring H+${clearanceDays}`}
        </span>
      </div>

      <dl className="space-y-1.5 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-2">
          <dt className="font-sans text-[var(--color-muted)]">
            Harga Katalog (sebelum PPN pembeli)
          </dt>
          <dd className="font-semibold text-[var(--color-ink)]">
            {formatIdr(safePrice)}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-2">
          <dt className="font-sans text-[var(--color-muted)]">
            Biaya Platform AnzaBook ({formatBps(platformFeeBps)})
          </dt>
          <dd className="text-[var(--color-ink-2)]">
            -{formatIdr(platformFeeIdr)}
          </dd>
        </div>

        {affiliateBps > 0 && (
          <div className="flex items-center justify-between gap-2">
            <dt className="font-sans text-[var(--color-muted)]">
              Simulasi Komisi Afiliasi Studio ({clampedAffiliatePct}%)
            </dt>
            <dd className="text-[var(--color-ink-2)]">
              -{formatIdr(affiliateIdr)}
            </dd>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-[var(--color-rule)] pt-2">
          <dt className="font-sans font-semibold text-[var(--color-ink)]">
            {coSplitBps > 0
              ? "Total Porsi Mitra (Penerbit + Penulis)"
              : "Estimasi Diterima Mitra"}
          </dt>
          <dd className="font-bold text-[var(--color-green)]">
            {formatIdr(netPartnerIdr)}
          </dd>
        </div>

        {coSplitBps > 0 && (
          <>
            <div className="flex items-center justify-between gap-2 pl-2 text-[11px]">
              <dt className="font-sans text-[var(--color-muted)]">
                Bagian Penerbit ({formatBps(10_000 - coSplitBps)} dari porsi
                mitra)
              </dt>
              <dd className="text-[var(--color-ink)]">
                {formatIdr(publisherShareIdr)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 pl-2 text-[11px]">
              <dt className="font-sans text-[var(--color-muted)]">
                Bagian Penulis ({formatBps(coSplitBps)} dari porsi mitra)
              </dt>
              <dd className="text-[var(--color-ink)]">
                {formatIdr(authorShareIdr)}
              </dd>
            </div>
          </>
        )}
      </dl>

      <div className="pt-1 border-t border-[var(--color-rule)] flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor="calc-sim-affiliate"
          className="text-[11px] text-[var(--color-muted)]"
        >
          Simulasi kampanye afiliasi opsional (0% -{" "}
          {Math.min(maxAffiliatePct, 50)}%):
        </label>
        <div className="flex items-center gap-2">
          <input
            id="calc-sim-affiliate"
            type="range"
            min={0}
            max={Math.min(maxAffiliatePct, 50)}
            step={1}
            value={clampedAffiliatePct}
            onChange={(e) => setSimulatedAffiliatePct(Number(e.target.value))}
            className="w-24 accent-[var(--color-accent)] cursor-pointer"
          />
          <span className="font-mono text-[11px] font-semibold tabular-nums w-9 text-right">
            {clampedAffiliatePct}%
          </span>
        </div>
      </div>

      <p className="text-[11px] text-[var(--color-muted)] leading-relaxed">
        Pajak pembeli (PPN) dihitung terpisah saat pembayaran sehingga tidak
        memotong porsi mitra. Dana masuk ke saldo tertahan selama{" "}
        {clearanceDays} hari sebelum siap ditarik.
      </p>
    </div>
  );
}
