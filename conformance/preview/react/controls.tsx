import { useState, type ReactNode } from "react";

export function Button({ children, disabled, onPress }: {
  children?: ReactNode; disabled?: boolean; onPress?: () => void;
}) {
  return <button disabled={disabled} onClick={onPress} style={{
    width: "100%", height: "100%", border: 0, borderRadius: 8,
    color: disabled ? "#fff" : "#ffffff", background: disabled ? "#b0a5f7" : "#604bef",
    font: "14px system-ui",
  }}>{children}</button>;
}

export function Input({ label, onChange }: { label: string; onChange: (value: string) => void }) {
  return <input aria-label={label} onChange={event => onChange(event.currentTarget.value)} style={{
    width: "100%", height: "100%", boxSizing: "border-box", border: "1px solid #767883", borderRadius: 4,
  }}/>;
}

export function Switch({ onChange }: { onChange: (active: boolean) => void }) {
  const [active, setActive] = useState(false);
  return <button type="button" role="switch" aria-label="通知" aria-checked={active} onClick={() => {
    setActive(!active);
    onChange(!active);
  }} style={{
    display: "flex", alignItems: "center", justifyContent: active ? "end" : "start",
    padding: 3, width: "100%", height: "100%", border: 0, borderRadius: 12,
    background: active ? "#604bef" : "#767883",
  }}><span style={{ width: 18, height: 18, background: "white", borderRadius: "50%" }}/></button>;
}
