import { definePreview } from "@lonyi/lloom-react";
import { Modal } from "./modal";

export const ModalPreview = definePreview({
  design: "controls.lloom#Modal",
  render: ({ emit }) => <Modal onOpen={() => emit("open")}/>,
  states: {
    Closed: {
      async verify({ canvas, user, events, expect }) {
        await user.click(canvas.getByRole("button", { name: "打开弹窗" }));
        expect(events.count("open")).toBe(1);
        await expect(canvas.getByRole("dialog")).toBeVisible();
      },
    },
    Open: {
      async play({ canvas, user, expect }) {
        await user.click(canvas.getByRole("button", { name: "打开弹窗" }));
        await expect(canvas.getByRole("dialog")).toBeVisible();
      },
    },
  },
});
