const REDACTED = "[REDACTED]";
const INSPECT = Symbol.for("nodejs.util.inspect.custom");

/**
 * Wraps a credential (PAT, token). The value is only reachable through reveal(),
 * which should be called at the exact point of an HTTP header and nowhere else.
 * String conversion, JSON serialization and console inspection all show [REDACTED].
 */
export class Secret {
  readonly #value: string;

  constructor(value: string) {
    if (value.length === 0) throw new Error("Secret must not be empty");
    this.#value = value;
  }

  reveal(): string {
    return this.#value;
  }

  toString(): string {
    return REDACTED;
  }

  toJSON(): string {
    return REDACTED;
  }

  [INSPECT](): string {
    return REDACTED;
  }
}

/** Removes every secret value from a text before it is logged or shown. */
export function redact(text: string, secrets: Secret[]): string {
  let out = text;
  for (const secret of secrets) {
    const value = secret.reveal();
    if (value.length > 0) out = out.split(value).join(REDACTED);
  }
  return out;
}
