export interface PreviewRequest {
  evidence?: string;
  action: "export" | "list" | "inspect" | "run" | "compare" | "check" | "pack";
  root?: string;
  address?: string;
  targets?: { name: string; roots: string[] }[];
  candidate?: string;
  state?: string;
  instance?: string;
  selector?: string;
  conditions?: Record<string, string>;
  width?: number;
  height?: number;
  timeout?: number;
  channelTolerance?: number;
  maxDiffRatio?: number;
  toleranceReason?: string;
  output?: string;
}
export function executePreview(input: PreviewRequest): Promise<Record<string, unknown>>;

export function startGallery(options?: Pick<PreviewRequest, "root" | "address" | "candidate" | "conditions" | "width" | "height"> & {
  implementation?: string;
  port?: number;
}): Promise<{ url: string; close(): Promise<void> }>;

export interface PackageRequest extends Omit<PreviewRequest, "targets" | "action" | "evidence"> {
  package?: string;
  action: "list" | "inspect" | "render" | "compare" | "check" | "build";
  props?: Record<string, unknown>;
  allStates?: boolean;
  singleFile?: boolean;
  missing?: boolean;
  group?: string;
  port?: number;
}
export interface PackageReport extends Record<string, unknown> {
  image?: string;
  manifest?: string;
  gallery?: string;
  report?: string;
  passed?: boolean;
}
export function packDesign(options?: { root?: string; output?: string }): Promise<string>;
export function executePackage(input: PackageRequest): Promise<PackageReport>;
export function startSnapshotGallery(options?: Omit<PackageRequest, "action">): Promise<{ url: string; close(): Promise<void> }>;
export function startLive(options?: Omit<PackageRequest, "action">): Promise<{ url?: string; close(): Promise<void> }>;
