import { useId, type ReactNode } from "react";

export function ReportBlock({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode | ((headingId: string) => ReactNode);
}) {
  const headingId = useId();
  return (
    <div
      data-slot="report-block"
      role="group"
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-1"
    >
      <div
        data-slot="report-heading"
        className="flex flex-wrap items-baseline justify-between gap-x-3"
      >
        <h3 id={headingId} className="text-heading">
          {title}
        </h3>
        {note ? (
          <p className="text-caption text-muted-foreground">{note}</p>
        ) : null}
      </div>
      {typeof children === "function" ? children(headingId) : children}
    </div>
  );
}

export function ReportNote({
  children,
  leads = false,
}: {
  children: ReactNode;
  leads?: boolean;
}) {
  return (
    <p
      data-slot={leads ? "report-lead" : undefined}
      className="text-body text-muted-foreground"
    >
      {children}
    </p>
  );
}
