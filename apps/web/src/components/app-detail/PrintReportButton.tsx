"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintReportButton({ ready = true }: { ready?: boolean }) {
  return (
    <Button
      variant="outline"
      size="sm"
      className="print:hidden"
      aria-disabled={!ready || undefined}
      onClick={() => {
        if (ready) window.print();
      }}
    >
      <Printer />
      <span>Print report</span>
      {ready ? null : <span className="sr-only">, loading the report</span>}
    </Button>
  );
}
