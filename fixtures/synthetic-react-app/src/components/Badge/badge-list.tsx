import React from "react";

type Tone = "neutral" | "success" | "warning";

interface BadgeListProps {
  items: string[];
  tone?: Tone;
}

/** Kebab-case file name, PascalCase component, Tailwind utility classes. */
export function BadgeList({ items, tone = "neutral" }: BadgeListProps) {
  return (
    <ul className="flex gap-2 text-sm">
      {items.map((item) => (
        <li key={item} className="rounded-full px-2 py-1 bg-gray-100" data-tone={tone}>
          {item}
        </li>
      ))}
    </ul>
  );
}
