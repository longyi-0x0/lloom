import type { GalleryCatalog, GalleryDiagnostic, GalleryFile } from "@lonyi/lloom-ui/gallery-catalog";
import type { scanProject } from "@lonyi/lloom-ui/gallery-catalog";

export const ignoredDirectory: (name: string) => boolean;
export const isProjectFile: (name: string) => boolean;
export function scanDesignProject(files: readonly GalleryFile[], diagnostics?: readonly GalleryDiagnostic[],
  options?: Parameters<typeof scanProject>[2]): GalleryCatalog;
