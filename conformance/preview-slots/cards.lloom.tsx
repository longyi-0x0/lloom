import { type ReactNode } from "react";
import { definePreview } from "@lonyi/lloom-react";

function Action({ children }: { children: ReactNode }) {
  return <button style={{ width: "100%", height: 40, border: 0, borderRadius: 10, background: "#5142bf", color: "white" }}>
    {children}
  </button>;
}

function Card({ id, children, actions = <Action>关注</Action> }: {
  id: string; children?: ReactNode; actions?: ReactNode;
}) {
  return <article data-testid={id} style={{ position: "relative", height: 200, borderRadius: 16, background: "white" }}>
    <div style={{ padding: 16 }}>{children}</div>
    <div style={{ position: "absolute", inset: "auto 16px 16px" }}>{actions}</div>
  </article>;
}

function ProfileContent({ author }: { author: string }) {
  return <><h2>{author}</h2><p>摄影师</p><p>拍下清晨海岸线的光与影。</p></>;
}

export const CardSlots = definePreview({
  design: "./cards.lloom#SlotCases",
  render: () => <div style={{ display: "grid", gap: 20 }}>
    <Card id="default"><p>内联内容</p></Card>
    <Card id="named" actions={<Action>查看作品</Action>}><ProfileContent author="苏禾"/></Card>
    <Card id="empty" actions={null}/>
  </div>,
  async verify({ canvas, expect }) {
    await expect(canvas.getByRole("button", { name: "关注" })).toHaveCount(1);
    await expect(canvas.getByText("内联内容")).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "苏禾" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "查看作品" })).toBeVisible();
    await expect(canvas.locator('[data-testid="empty"] button')).toHaveCount(0);
  },
});
