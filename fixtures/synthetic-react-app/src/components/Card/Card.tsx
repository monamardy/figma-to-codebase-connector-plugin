import React from "react";
import type { CardProps } from "./types";
import { Button } from "../Button/Button";

/** Props type lives in another file: the extractor cannot resolve it and must say so. */
export const Card: React.FC<CardProps> = ({ title, elevated = false, footer }) => {
  return (
    <section data-elevated={elevated}>
      <header>{title}</header>
      <Button label="Open" />
      {footer && <footer>{footer}</footer>}
    </section>
  );
};

export function CardHeader({ children }: { children: React.ReactNode }) {
  return <div className="card-header">{children}</div>;
}
