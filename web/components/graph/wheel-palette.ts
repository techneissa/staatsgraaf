import { BRANCH_COLOR_KEY } from "@/lib/branch-colors";
import type { OrgBranch } from "@/lib/types";

export type Rgb = readonly [number, number, number];

export type WheelPalette = {
  dark: boolean;
  ground: Rgb;
  surface: Rgb;
  ink: Rgb;
  muted: Rgb;
  faint: Rgb;
  line: Rgb;
  voters: Rgb;
  branch: Record<OrgBranch, Rgb>;
  font: string;
};

export function parseColor(value: string): Rgb | null {
  const hex = value.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{3,8}$/i.test(hex)) return null;
  const full = hex.length < 6 ? [...hex].slice(0, 3).map((digit) => digit + digit).join("") : hex.slice(0, 6);
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

export const rgb = (color: Rgb) => `rgb(${color[0]} ${color[1]} ${color[2]})`;
export const rgba = (color: Rgb, alpha: number) => `rgb(${color[0]} ${color[1]} ${color[2]} / ${alpha.toFixed(3)})`;
export const mixed = (a: Rgb, b: Rgb, t: number): Rgb => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];

/** The theme's tokens as numbers: a canvas can not read CSS variables. */
export function readPalette(host: Element): WheelPalette {
  const style = getComputedStyle(host);
  const token = (name: string): Rgb => parseColor(style.getPropertyValue(`--t-color-${name}`)) ?? [128, 128, 128];
  const ground = token("surface-inset");
  return {
    dark: ground[0] + ground[1] + ground[2] < 384,
    ground,
    surface: token("surface"),
    ink: token("ink"),
    muted: token("ink-muted"),
    faint: token("ink-faint"),
    line: token("line-strong"),
    voters: token("sector-regering"),
    branch: Object.fromEntries(Object.entries(BRANCH_COLOR_KEY).map(([branch, key]) => [branch, token(key)])) as Record<OrgBranch, Rgb>,
    font: style.fontFamily || "system-ui, sans-serif",
  };
}
