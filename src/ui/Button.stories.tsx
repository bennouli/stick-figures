import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Button } from "./Button";
import type { ButtonVariant } from "./buttonStyles";

const VARIANTS: ButtonVariant[] = [
  "secondary",
  "raised",
  "primary",
  "danger",
  "danger-raised",
  "danger-solid",
];

const meta = {
  title: "UI/Button",
  component: Button,
  argTypes: { variant: { control: "select", options: VARIANTS } },
  // The component sets no size; these are the classes most callers pass.
  args: { children: "Save", className: "min-h-11 px-4", onClick: fn() },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Secondary: Story = {};

export const Primary: Story = {
  args: {
    variant: "primary",
    className: "min-h-11 px-4.5 py-2.5 font-semibold",
  },
};

export const Danger: Story = {
  args: { variant: "danger", children: "Delete" },
};

export const Disabled: Story = { args: { disabled: true } };

/** The raised variants belong on a surface, as in a modal or popover. */
export const Variants: Story = {
  render: (args) => (
    <div className="flex flex-wrap gap-3 rounded-xl border border-border bg-surface p-5">
      {VARIANTS.map((variant) => (
        <Button key={variant} {...args} variant={variant}>
          {variant}
        </Button>
      ))}
    </div>
  ),
};
