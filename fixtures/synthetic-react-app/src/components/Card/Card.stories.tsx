import { Card } from "./Card";

export default {
  title: "Components/Card",
  component: Card,
};

export const Default = {
  args: { title: "Project", footer: "Updated today" },
};

export const Elevated = {
  args: { title: "Pinned", elevated: true },
};
