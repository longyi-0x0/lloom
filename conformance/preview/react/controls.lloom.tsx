import { definePreview } from "@lonyi/lloom-react";
import { Button, Input, Switch } from "./controls";

export const ButtonPreview = definePreview({
  design: "controls.lloom#Button",
  args: { disabled: false },
  render: ({ props, args, emit }) => (
    <Button disabled={args.disabled} onPress={() => emit("submit")}>{props.label}</Button>
  ),
  states: {
    Default: {
      async verify({ canvas, user, events, expect, checkConstraint }) {
        await checkConstraint("state/Default:0", async () => {
          await user.click(canvas.getByRole("button"));
          expect(events.count("submit")).toBe(1);
        });
      },
    },
    Disabled: {
      args: { disabled: true },
      async verify({ canvas, user, events, expect, checkConstraint }) {
        await checkConstraint("state/Disabled:0", async () => {
          const button = canvas.getByRole("button");
          await expect(button).toBeDisabled();
          await user.click(button);
          expect(events.count("submit")).toBe(0);
        });
      },
    },
  },
});

export const InputPreview = definePreview({
  design: "controls.lloom#Input",
  render: ({ props, emit }) => <Input label={String(props.label)} onChange={value => emit("change", value)}/>,
  async verify({ canvas, user, events, expect }) {
    const input = canvas.getByRole("textbox", { name: "姓名" });
    await user.fill(input, "小林");
    await expect(input).toHaveValue("小林");
    expect(events.count("change")).toBe(1);
  },
});

export const SwitchPreview = definePreview({
  design: "controls.lloom#Switch",
  render: ({ emit }) => <Switch onChange={active => emit("change", active)}/>,
  verify: async ({ canvas, user, events, expect }) => {
    await user.click(canvas.getByRole("switch"));
    expect(events.count("change")).toBe(1);
  },
  states: {
    Active: { play: ({ canvas, user }) => user.click(canvas.getByRole("switch")) },
  },
});
