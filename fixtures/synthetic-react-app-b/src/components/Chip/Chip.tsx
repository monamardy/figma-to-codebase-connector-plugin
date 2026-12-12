import type { ReactNode } from "react";

export interface ChipProps {
  label: string;
  tone?: "neutral" | "info";
  children?: ReactNode;
}

export function Chip({ label, tone = "neutral" }: ChipProps) {
  return <span className={`chip chip-${tone}`}>{label}</span>;
}
