import { cn } from "@/lib/util";

/**
 * MultiVoice mark: five sound-wave bars that form an "M" on an emerald tile — the voice and the brand in
 * one shape. The tile is a CSS gradient (not an SVG gradient), so every copy renders even when another
 * copy on the page is hidden.
 */
export function LogoMark({ size = 36, className }: { size?: number; className?: string; id?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-grid shrink-0 place-items-center bg-[linear-gradient(135deg,#10b981_0%,#059669_55%,#064e3b_100%)] shadow-[0_6px_14px_-8px_rgb(6_78_59/0.6)] ring-1 ring-inset ring-white/15", className)}
      style={{ width: size, height: size, borderRadius: size * 0.27 }}
    >
      <svg width={size} height={size} viewBox="0 0 48 48">
        <g fill="#fff">
          <rect x="9" y="13" width="4.2" height="22" rx="2.1" />
          <rect x="15.45" y="17" width="4.2" height="10" rx="2.1" fillOpacity="0.85" />
          <rect x="21.9" y="21" width="4.2" height="6" rx="2.1" fill="#6ee7b7" />
          <rect x="28.35" y="17" width="4.2" height="10" rx="2.1" fillOpacity="0.85" />
          <rect x="34.8" y="13" width="4.2" height="22" rx="2.1" />
        </g>
      </svg>
    </span>
  );
}

export function Logo({ className, light = false, size = 36 }: { className?: string; light?: boolean; size?: number }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      <span className="leading-none">
        <span className={cn("block text-[1.08rem] font-bold tracking-[-0.025em]", light ? "text-white" : "text-ink")}>
          Multi<span className={light ? "text-accent" : "text-primary"}>Voice</span>
        </span>
        <span className={cn("mt-1 block text-[0.6rem] font-bold uppercase tracking-[0.22em]", light ? "text-white/65" : "text-muted")}>AI Voice Agents</span>
      </span>
    </span>
  );
}
