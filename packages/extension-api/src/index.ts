export interface ImportedDocument {
  id: string;
  source: string;
}

export type ImportResolver = (specifier: string, importer: string) => ImportedDocument | undefined;

export type SvgValidator = (source: string) => boolean;
