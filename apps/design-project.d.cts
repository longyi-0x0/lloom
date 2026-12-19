import type { Annotation, RegionSizeResolver } from "@lonyi/lloom-core";

export interface Viewport { x: number; y: number; width: number; height: number }
export interface ViewportReference { surface: string; name?: string }

export interface ProjectSurface {
  width: number;
  height: number;
  safeArea: { top: number; right: number; bottom: number; left: number };
  radius: number;
  overlay?: string;
  background?: string;
  viewports: Record<string, Viewport>;
  chrome?: "phone";
  viewportMode: "full" | "single" | "named";
}

export interface ProjectTransition { from: string; to: string; label: string; event?: string }

export interface DesignProject {
  name: string;
  surfaces: Record<string, ProjectSurface>;
  /** Legacy alias for the normalized surface definitions. */
  devices: DesignProject["surfaces"];
  flows: Record<string, ProjectTransition[]>;
}

export function annotation(region: { annotations?: readonly Annotation[] }, name: string): string | undefined;
export function projectViewport(region: { annotations?: readonly Annotation[] }): ViewportReference | undefined;
export function resolveProjectViewport(surfaces: DesignProject["surfaces"], reference: ViewportReference): Viewport;
export function readDesignProject(source: string): DesignProject;
export function projectSizeResolver(surfaces?: DesignProject["surfaces"]): RegionSizeResolver;
