import type { Meta, StoryObj } from "@storybook/react";
import { Button } from "./Button";

const meta = {
  title: "Components/Button",
  component: Button,
  tags: ["autodocs"],
} satisfies Meta<typeof Button>;

export default meta;

export const Primary: StoryObj<typeof meta> = {
  args: {
    label: "Save",
    variant: "primary",
  },
};

export const Secondary: StoryObj<typeof meta> = {
  args: {
    label: "Cancel",
    variant: "secondary",
    size: "sm",
  },
};

export const Disabled = {
  args: { label: "Locked", disabled: true },
};

export const Legacy = Template.bind({});
Legacy.args = { label: "Old story" };

declare const Template: (args: unknown) => JSX.Element;
