import type { Annotation, RegionSizeResolver } from "@lonyi/lloom-core";

export interface Viewport { x: number; y: number; width: number; height: number }
export interface ViewportReference { window: string; name: string }

export interface ProjectWindow {
  width: number;
  height: number;
  safeArea: { top: number; right: number; bottom: number; left: number };
  radius: number;
  overlay?: string;
  background?: string;
  viewports?: Record<string, Viewport>;
  chrome?: "phone";
  surface?: string;
}

export interface ProjectTransition { from: string; to: string; label: string }

export interface DesignProject {
  name: string;
  windows: Record<string, ProjectWindow>;
  /** Legacy alias for the normalized window definitions. */
  devices: DesignProject["windows"];
  flows: Record<string, ProjectTransition[]>;
}

export function annotation(region: { annotations?: readonly Annotation[] }, name: string): string | undefined;
export function projectViewport(region: { annotations?: readonly Annotation[] }): ViewportReference | undefined;
export function resolveProjectViewport(windows: DesignProject["windows"], reference: ViewportReference): Viewport;
export function readDesignProject(source: string): DesignProject;
export function projectSizeResolver(windows?: DesignProject["windows"]): RegionSizeResolver;
