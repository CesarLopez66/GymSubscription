import { CircleCheck } from "lucide-react"

import { cn } from "@/lib/utils"

/** Placeholder-style sketch of a payment QR: a dashed frame with the three
 * corner markers and a few blocks — enough to say "a QR goes here". */
function QrPlaceholder() {
  return (
    <svg viewBox="0 0 80 80" className="size-full" fill="none" aria-hidden="true">
      <g className="fill-muted-foreground/45">
        {[
          [14, 14],
          [46, 14],
          [14, 46],
        ].map(([x, y]) => (
          <g key={`${x}-${y}`}>
            <rect x={x} y={y} width="20" height="20" rx="4" />
            <rect x={x + 5} y={y + 5} width="10" height="10" rx="2" className="fill-muted" />
          </g>
        ))}
        <rect x="46" y="46" width="8" height="8" rx="2" />
        <rect x="58" y="46" width="8" height="8" rx="2" />
        <rect x="46" y="58" width="8" height="8" rx="2" />
        <rect x="58" y="58" width="8" height="8" rx="2" className="fill-primary/70" />
      </g>
    </svg>
  )
}

/** Placeholder-style sketch of a transfer receipt: a check mark over a few
 * text bars, with the amount bar highlighted. */
function ReceiptPlaceholder() {
  return (
    <svg viewBox="0 0 80 80" className="size-full" fill="none" aria-hidden="true">
      <circle cx="40" cy="20" r="9" className="fill-primary/20" />
      <path d="M35.5 20l3 3 6-6" className="stroke-primary" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <g className="fill-muted-foreground/40">
        <rect x="16" y="36" width="48" height="5" rx="2.5" className="fill-primary/70" />
        <rect x="16" y="46" width="36" height="4" rx="2" />
        <rect x="16" y="54" width="44" height="4" rx="2" />
        <rect x="16" y="62" width="28" height="4" rx="2" />
      </g>
    </svg>
  )
}

/** What each upload in the app expects. */
const EXAMPLES = {
  "payment-qr": {
    label: "QR de cobro",
    Placeholder: QrPlaceholder,
    tips: [
      "Genéralo en la app de tu banco, en la opción «Cobrar con QR»",
      "Que el código se vea completo, sin recortes",
      "Mejor sin monto fijo, así sirve para cualquier plan",
    ],
  },
  "payment-proof": {
    label: "Comprobante",
    Placeholder: ReceiptPlaceholder,
    tips: [
      "Captura la pantalla completa de la transferencia exitosa",
      "Que se lean el monto, la fecha y el n.º de transacción",
      "Una sola transferencia por comprobante",
    ],
  },
} as const

export type UploadExampleKind = keyof typeof EXAMPLES

/** Shows, next to an upload button, a placeholder of what to upload plus
 * three tips on getting it right. */
export function UploadExample({ kind, className }: { kind: UploadExampleKind; className?: string }) {
  const { label, Placeholder, tips } = EXAMPLES[kind]
  return (
    <div className={cn("flex items-start gap-3.5 rounded-2xl bg-muted/40 p-3 ring-1 ring-foreground/10", className)}>
      <figure className="flex w-20 shrink-0 flex-col items-center gap-1">
        <span className="block size-20 rounded-xl border-2 border-dashed border-muted-foreground/35 bg-muted">
          <Placeholder />
        </span>
        <figcaption className="text-[11px] font-semibold text-muted-foreground">{label}</figcaption>
      </figure>
      <div className="min-w-0 space-y-1.5">
        <p className="text-sm font-bold">Así debe verse lo que subas</p>
        <ul className="space-y-1">
          {tips.map((tip) => (
            <li key={tip} className="flex gap-1.5 text-[13px] leading-snug text-muted-foreground">
              <CircleCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
              {tip}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
