import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { Toggle, type ToggleProps } from "./Toggle";

const meta = {
  title: "UI/Toggle",
  component: Toggle,
  args: {
    pressed: false,
    children: "Dotted",
    className: "min-h-11.5 px-3.5 py-2.5",
    onPressedChange: fn(),
  },
} satisfies Meta<typeof Toggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {};

export const On: Story = { args: { pressed: true } };

export const Disabled: Story = { args: { disabled: true } };

/** Toggle is controlled: its owner keeps the state. */
function StatefulToggle({
  pressed: initial,
  onPressedChange,
  ...props
}: ToggleProps) {
  const [pressed, setPressed] = useState(initial);
  return (
    <Toggle
      {...props}
      pressed={pressed}
      onPressedChange={(next) => {
        setPressed(next);
        onPressedChange?.(next);
      }}
    />
  );
}

/** Click to switch it. Keyed, so the `pressed` control restarts the story's own state. */
export const Interactive: Story = {
  render: (args) => <StatefulToggle key={String(args.pressed)} {...args} />,
};

/** The raised look, for a toggle on a surface. */
export const Raised: Story = {
  args: {
    variant: "raised",
    children: "On",
    className: "min-h-11 min-w-18 px-4 py-2.5 font-semibold",
  },
  render: (args) => (
    <div className="rounded-xl border border-border bg-surface p-5">
      <StatefulToggle key={String(args.pressed)} {...args} />
    </div>
  ),
};
