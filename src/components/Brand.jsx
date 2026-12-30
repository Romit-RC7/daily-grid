import React from "react";
import { LayoutGrid } from "lucide-react";
export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <LayoutGrid size={22} strokeWidth={2.7} />
      </span>
      <span>
        daily<span className="brand-accent">grid.</span>
        <small>HABIT TRACKER</small>
      </span>
    </div>
  );
}
