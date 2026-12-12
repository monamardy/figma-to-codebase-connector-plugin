import React from "react";
import styles from "./Button.module.css";
import { tokens } from "../../tokens/tokens";
import { Icon } from "../Icon/Icon";

type ButtonSize = "sm" | "md" | "lg";

interface BaseProps {
  label: string;
  disabled?: boolean;
}

export interface ButtonProps extends BaseProps {
  variant?: "primary" | "secondary";
  size?: ButtonSize;
  iconLeft?: boolean;
  onPress?: () => void;
}

export function Button({
  label,
  variant = "primary",
  size = "md",
  disabled = false,
  iconLeft = false,
  onPress,
}: ButtonProps) {
  return (
    <button
      className={styles.root}
      data-variant={variant}
      disabled={disabled}
      style={{ color: tokens.color.brand, padding: "var(--space-2)" }}
      onClick={onPress}
    >
      {iconLeft && <Icon name="arrow" />}
      <span className={styles[variant]}>{label}</span>
    </button>
  );
}
