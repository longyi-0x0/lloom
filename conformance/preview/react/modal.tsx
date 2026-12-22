import { useState } from "react";
import { createPortal } from "react-dom";

export function Modal({ onOpen }: { onOpen: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <button aria-label="打开弹窗" onClick={() => { setOpen(true); onOpen(); }} className="fixture-modal-trigger"/>
    {open && createPortal(<section role="dialog" aria-label="弹窗" className="fixture-modal-dialog"/>, document.body)}
  </>;
}
