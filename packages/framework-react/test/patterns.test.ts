import { describe, expect, it } from "vitest";
import { reactAdapter } from "../src/index.js";
import { snapshotOf } from "./helpers.js";

const react = { dependencies: { react: "18.3.1" } };

async function extractOne(content: string, path = "src/Thing.tsx", pkg: Record<string, unknown> = react) {
  return reactAdapter.extract(snapshotOf(path, content, pkg));
}

describe("component declaration patterns", () => {
  it("records a function declaration that returns JSX from a conditional branch", async () => {
    const { components } = await extractOne(`
      export function Gate({ open }: { open: boolean }) {
        if (!open) return null;
        return <div />;
      }`);
    expect(components.map((c) => c.name)).toEqual(["Gate"]);
  });

  it("records an arrow function with an expression body", async () => {
    const { components } = await extractOne(`export const Tag = ({ label }: { label: string }) => <span>{label}</span>;`);
    expect(components[0]).toMatchObject({ name: "Tag", declaration: "arrow", exported: true });
  });

  it("records a component that returns a fragment", async () => {
    const { components } = await extractOne(`export function Pair() { return <><b /><i /></>; }`);
    expect(components.map((c) => c.name)).toEqual(["Pair"]);
  });

  it("does not record a lowercase function even when it returns JSX (it is a hook or helper)", async () => {
    const { components } = await extractOne(`export function renderRow() { return <tr />; }`);
    expect(components).toEqual([]);
  });

  it("does not record an uppercase function that returns no JSX", async () => {
    const { components } = await extractOne(`export function Compute() { return 42; }`);
    expect(components).toEqual([]);
  });

  it("does not look inside a nested function when deciding a component returns JSX", async () => {
    const { components } = await extractOne(`
      export function Outer() {
        const inner = () => <div />;
        return inner;
      }`);
    expect(components).toEqual([]);
  });

  it("records forwardRef with its wrapper and the props type from the second type argument", async () => {
    const { components } = await extractOne(`
      import React, { forwardRef } from "react";
      interface InputProps { label: string; size?: "s" | "l" }
      export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ label, size = "s" }, ref) {
        return <input aria-label={label} ref={ref} data-size={size} />;
      });`);
    const input = components.find((c) => c.name === "Input");
    expect(input?.wrappers).toEqual(["forwardRef"]);
    expect(input?.props.map((p) => p.name)).toEqual(["label", "size"]);
    expect(input?.variants).toEqual([{ prop: "size", values: ["s", "l"] }]);
  });

  it("records a class component that extends React.PureComponent", async () => {
    const { components } = await extractOne(`
      import React from "react";
      interface Props { title: string }
      export class Panel extends React.PureComponent<Props> {
        render() { return <section>{this.props.title}</section>; }
      }`);
    expect(components[0]).toMatchObject({ name: "Panel", declaration: "class" });
    expect(components[0]?.props.map((p) => p.name)).toEqual(["title"]);
  });

  it("does not record a class that extends something other than a React component", async () => {
    const { components } = await extractOne(`export class Store { render() { return <div />; } }`);
    expect(components).toEqual([]);
  });
});

describe("export patterns", () => {
  it("handles an export list with a rename", async () => {
    const { components } = await extractOne(`
      function Chip() { return <span />; }
      export { Chip as Tag };`);
    const chip = components[0];
    expect(chip?.exported).toBe(true);
    expect(chip?.exportNames).toEqual(["Tag"]);
  });

  it("handles export default of a named identifier", async () => {
    const { components } = await extractOne(`
      function Menu() { return <nav />; }
      export default Menu;`);
    expect(components[0]?.exportNames).toEqual(["default"]);
  });

  it("marks a component that is not exported as not exported and lowers its confidence", async () => {
    const { components } = await extractOne(`function Internal() { return <i />; }`);
    expect(components[0]).toMatchObject({ exported: false, exportNames: [] });
    expect(components[0]?.confidence).toBeLessThan(0.9);
  });

  it("does not treat an export of a non-component value as a component", async () => {
    const { components } = await extractOne(`export const Theme = { dark: true };`);
    expect(components).toEqual([]);
  });
});

describe("props patterns", () => {
  it("reads optional properties from an inline type literal", async () => {
    const { components } = await extractOne(
      `export function A({ x }: { x: number; y?: string }) { return <b>{x}</b>; }`,
    );
    expect(components[0]?.props).toEqual([
      { name: "x", type: "number", optional: false },
      { name: "y", type: "string", optional: true },
    ]);
  });

  it("follows an intersection of local types", async () => {
    const { components } = await extractOne(`
      type Base = { id: string };
      type Extra = { tone?: "warm" | "cool" };
      export function Row(props: Base & Extra) { return <div>{props.id}</div>; }`);
    expect(components[0]?.props.map((p) => p.name).sort()).toEqual(["id", "tone"]);
    expect(components[0]?.variants).toEqual([{ prop: "tone", values: ["warm", "cool"] }]);
  });

  it("does not treat a non-literal union as variant values", async () => {
    const { components } = await extractOne(`
      export function Price({ amount }: { amount: number | string }) { return <p>{amount}</p>; }`);
    expect(components[0]?.variants).toEqual([]);
  });

  it("does not treat a string union with a non-string member as variants", async () => {
    const { components } = await extractOne(`
      type Mixed = "a" | 1;
      export function M({ v }: { v: Mixed }) { return <p>{v}</p>; }`);
    expect(components[0]?.variants).toEqual([]);
  });

  it("reads a destructuring default for a prop that is also declared in the type", async () => {
    const { components } = await extractOne(`
      export function Count({ n = 3 }: { n?: number }) { return <p>{n}</p>; }`);
    expect(components[0]?.props).toEqual([{ name: "n", type: "number", optional: true, defaultValue: "3" }]);
  });

  it("follows a local interface that extends another local interface", async () => {
    const { components } = await extractOne(`
      interface A { a: string }
      interface B extends A { b: boolean }
      export function C(props: B) { return <p>{props.a}</p>; }`);
    expect(components[0]?.props.map((p) => p.name).sort()).toEqual(["a", "b"]);
  });
});

describe("usage and token patterns", () => {
  it("records a nested member component used as Card.Header", async () => {
    const { components } = await extractOne(`
      import { Card } from "./Card";
      export function Page() { return <Card.Header title="x" />; }`);
    expect(components[0]?.usesComponents).toEqual(["Card.Header"]);
  });

  it("does not list a component as using itself", async () => {
    const { components } = await extractOne(`
      export function Tree({ depth }: { depth: number }) { return depth > 0 ? <Tree depth={depth - 1} /> : <i />; }`);
    expect(components[0]?.usesComponents).toEqual([]);
  });

  it("reads a token property access from a token import", async () => {
    const { components } = await extractOne(`
      import { tokens } from "../tokens/tokens";
      export function Swatch() { return <div style={{ background: tokens.color.surface }} />; }`);
    expect(components[0]?.tokenRefs).toEqual(["tokens.color.surface"]);
  });

  it("does not report a property access that is not a token import as a token", async () => {
    const { components } = await extractOne(`
      const config = { color: "red" };
      export function Dot() { return <i style={{ color: config.color }} />; }`);
    expect(components[0]?.tokenRefs).toEqual([]);
  });
});

describe("styling patterns", () => {
  it("records a plain stylesheet import as a style file without claiming CSS Modules", async () => {
    const { components } = await extractOne(`
      import "./Plain.css";
      export function Plain() { return <div className="plain-box" />; }`);
    expect(components[0]?.styling.styleFiles).toEqual(["src/Plain.css"]);
    expect(components[0]?.styling.approaches).toEqual(["plain-classname"]);
    expect(components[0]?.styling.classNames).toEqual(["plain-box"]);
  });

  it("uses plain-classname when Tailwind is not a project dependency", async () => {
    const { components } = await extractOne(`export function Chip() { return <span className="px-2 py-1" />; }`);
    expect(components[0]?.styling.approaches).toEqual(["plain-classname"]);
  });

  it("uses tailwind when the project depends on tailwindcss", async () => {
    const { components } = await extractOne(
      `export function Chip() { return <span className="px-2 py-1" />; }`,
      "src/Thing.tsx",
      { dependencies: { react: "18", tailwindcss: "3" } },
    );
    expect(components[0]?.styling.approaches).toEqual(["tailwind"]);
  });

  it("records CSS Modules class names read with element access and a string key", async () => {
    const { components } = await extractOne(
      `import s from "./Box.module.css";
       export function Box() { return <div className={s["wrap"]}>{s.inner}</div>; }`,
    );
    expect(components[0]?.styling.cssModuleClasses).toEqual(["inner", "wrap"]);
  });

  it("notes a dynamic className expression it cannot analyse", async () => {
    const { diagnostics } = await extractOne(
      `export function Pill({ on }: { on: boolean }) { return <i className={on ? "a" : "b"} />; }`,
    );
    expect(diagnostics).toContainEqual(expect.objectContaining({ severity: "info", message: expect.stringContaining("Dynamic className") }));
  });
});
