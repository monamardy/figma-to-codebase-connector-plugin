// Uppercase name, but no JSX: must NOT be recorded as a component.
export const Config = {
  locale: "en-US",
  maxLength: 80,
};

export function formatLabel(label: string): string {
  return label.trim().slice(0, Config.maxLength);
}
