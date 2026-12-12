import React from "react";
import styles from "./Dynamic.module.css";

type Weight = "light" | "bold";

/** Edge cases: dynamic CSS Modules key, dynamic className, rest props, inline styling. */
export function Dynamic({ weight, className, ...rest }: { weight: Weight; className?: string; tone?: "a" | "b" }) {
  const dynamicKey = weight === "bold" ? "strong" : "soft";
  return (
    <p {...rest} className={className ?? styles[dynamicKey]}>
      <span className={styles[weight]}>text</span>
    </p>
  );
}

// Unsupported on purpose: an anonymous default export of JSX cannot be named.
export default () => <div />;
