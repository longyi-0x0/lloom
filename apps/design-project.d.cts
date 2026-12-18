import type { Annotation, RegionSizeResolver } from "@lonyi/lloom-core";

export interface ProjectDevice {
  width: number;
  height: number;
  safeArea: { top: number; right: number; bottom: number; left: number };
  radius: number;
  overlay?: string;
  background?: string;
  viewport?: { x: number; y: number; width: number; height: number };
  chrome?: "phone";
}

export interface DesignProject {
  name: string;
  devices: Record<string, ProjectDevice>;
}

export function annotation(region: { annotations?: readonly Annotation[] }, name: string): string | undefined;
export function readDesignProject(source: string): DesignProject;
export function projectSizeResolver(devices?: DesignProject["devices"]): RegionSizeResolver;
