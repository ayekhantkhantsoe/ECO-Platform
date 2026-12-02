/** Shown while an auth form reads the URL (?next=…). Same height as a short form, no layout jump. */
export function AuthFallback() {
  return (
    <div aria-hidden className="flex animate-pulse flex-col gap-4">
      <div className="h-9 w-2/3 rounded-md bg-muted" />
      <div className="h-5 w-1/2 rounded-md bg-muted" />
      <div className="mt-4 h-12 rounded-md bg-muted" />
      <div className="h-12 rounded-md bg-muted" />
      <div className="h-12 rounded-md bg-muted" />
    </div>
  );
}
