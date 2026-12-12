import React from "react";

export interface IconProps {
  name: "arrow" | "close" | "check";
  title?: string;
}

/** Nested building block: used inside Button. */
export function Icon({ name, title }: IconProps) {
  return <svg role="img" aria-label={title ?? name} data-icon={name} />;
}

export default Icon;
