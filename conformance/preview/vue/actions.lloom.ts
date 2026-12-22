import { definePreview } from "@lonyi/lloom-vue";
import { h } from "vue";
import Action from "./Action.vue";

export const Confirm = definePreview({
  design: "controls.lloom#Button",
  args: { enabled: true },
  render: ({ props, args, emit }) => h(Action, {
    caption: String(props.label), enabled: args.enabled, onActivate: () => emit("submit"),
  }),
  states: {
    Disabled: {
      args: { enabled: false },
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
  async verify({ canvas, user, events, expect, checkConstraint }) {
    await checkConstraint("state/Default:0", async () => {
      await user.click(canvas.getByRole("button"));
      expect(events.count("submit")).toBe(1);
    });
  },
});
