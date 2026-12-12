export interface ToggleProps {
  checked: boolean;
  disabled?: boolean;
  size?: "sm" | "md";
}

export const Toggle = ({ checked, disabled, size = "md" }: ToggleProps) => (
  <button role="switch" aria-checked={checked} disabled={disabled} data-size={size} />
);
