/** Generic id-keyed registry used for framework adapters and connectors. */
export class Registry<T extends { readonly id: string }> {
  readonly #items = new Map<string, T>();

  register(item: T): this {
    if (this.#items.has(item.id)) {
      throw new Error(`Duplicate registration: "${item.id}" is already registered`);
    }
    this.#items.set(item.id, item);
    return this;
  }

  get(id: string): T {
    const item = this.#items.get(id);
    if (!item) throw new Error(`Nothing registered with id "${id}"`);
    return item;
  }

  has(id: string): boolean {
    return this.#items.has(id);
  }

  list(): T[] {
    return [...this.#items.values()];
  }
}
