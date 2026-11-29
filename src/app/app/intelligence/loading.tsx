/** Skeleton while Conversation Intelligence pages load. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse">
      <span className="sr-only">Loading…</span>
      <div className="h-8 w-72 rounded-lg bg-line" />
      <div className="mt-3 h-4 w-96 max-w-full rounded bg-line/70" />
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-28 rounded-xl bg-card ring-1 ring-line" />)}
      </div>
      <div className="mt-5 h-80 rounded-xl bg-card ring-1 ring-line" />
    </div>
  );
}
