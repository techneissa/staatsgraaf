import type { WheelLinkType } from "@/lib/wheel";

/**
 * How each kind of tie ends on the wheel, at the body it points to: an arrow
 * for a say over a body or a task for it, a dot for being part of it.
 * The wheel and the legend's key both read it, so the key shows the lines the
 * wheel draws.
 */
export const WHEEL_LINK_STYLE: Record<WheelLinkType, { end: "filled" | "open" | "double" | "dot" | "ring" }> = {
  elects: { end: "double" },
  oversees: { end: "filled" },
  advises: { end: "open" },
  accountable_to: { end: "open" },
  part_of: { end: "dot" },
  appoints: { end: "filled" },
  confirms: { end: "open" },
  joint_arrangement_member: { end: "ring" },
  member_of: { end: "ring" },
  holds_post: { end: "filled" },
};

/** The order the legend lists the wheel's ties in. */
export const WHEEL_LINK_ORDER: WheelLinkType[] = [
  "elects",
  "oversees",
  "accountable_to",
  "advises",
  "appoints",
  "confirms",
  "part_of",
  "joint_arrangement_member",
  "member_of",
  "holds_post",
];
