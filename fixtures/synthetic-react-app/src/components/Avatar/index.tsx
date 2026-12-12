import React, { memo } from "react";

export interface AvatarProps {
  src: string;
  alt: string;
  size?: "small" | "large";
}

function AvatarBase({ src, alt, size = "small" }: AvatarProps) {
  return <img src={src} alt={alt} width={size === "small" ? 24 : 48} />;
}

/** Wrapped in memo: the wrapper must be recorded, not treated as a separate component. */
export const Avatar = memo(AvatarBase);
