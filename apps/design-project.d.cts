import type { Annotation, RegionSizeResolver } from "@lonyi/lloom-core";

export interface Viewport { x: number; y: number; width: number; height: number }
export interface ViewportReference { platform: string; surface: string; name?: string }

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

export interface ProjectEndpoint { surface: string; page: string }
export interface ProjectTransition { from: ProjectEndpoint; to: ProjectEndpoint; label: string; event?: string }
/** The empty surface key represents an unnamed space. */
export interface ProjectPlatform { surfaces: Record<string, ProjectSurface>; flows: ProjectTransition[] }

export interface DesignProject {
  name: string;
  platforms: Record<string, ProjectPlatform>;
}

export function annotation(region: { annotations?: readonly Annotation[] }, name: string): string | undefined;
export function projectSpacePath(platform: string, surface: string): string;
export function projectViewport(region: { annotations?: readonly Annotation[] }, platforms?: DesignProject["platforms"]): ViewportReference | undefined;
export function resolveProjectViewport(platforms: DesignProject["platforms"], reference: ViewportReference): Viewport;
export function readDesignProject(source: string): DesignProject;
export function projectSizeResolver(platforms?: DesignProject["platforms"]): RegionSizeResolver;
