import { cn } from "@/lib/utils";

export function QuotedKeywordRow({
  text,
  tail,
  className,
}: {
  text: string;
  tail: string;
  className?: string;
}) {
  return (
    <li className={cn("numeric text-dense text-muted-foreground", className)}>
      <span>“</span>
      <bdi>{text}</bdi>
      <span>{`” · ${tail}`}</span>
    </li>
  );
}
