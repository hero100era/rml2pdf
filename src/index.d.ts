import type { Readable } from "node:stream";

export interface RML2PDFOptions {
  debug?: boolean;
  compress?: boolean;
  computePageCount?: boolean;
  basePath?: string;
  [key: string]: unknown;
}

export interface ParsedRMLDocument {
  templates: Record<string, unknown>;
  story: unknown[];
  defaultTemplate: string;
  [key: string]: unknown;
}

export class RML2PDF {
  defaultOptions: RML2PDFOptions;

  constructor(options?: RML2PDFOptions);

  fromString(rmlString: string): Promise<Buffer>;
  fromFile(filePath: string): Promise<Buffer>;
  toFile(rmlString: string, outputPath: string): Promise<string>;
  fileToFile(inputPath: string, outputPath: string): Promise<string>;
  toStream(rmlString: string): Promise<Readable>;
  parse(rmlString: string): Promise<ParsedRMLDocument>;
}

export class DocumentParser {
  options: RML2PDFOptions;

  constructor(options?: RML2PDFOptions);
  parse(rmlString: string): Promise<ParsedRMLDocument>;
  validateDocument(doc: ParsedRMLDocument): void;
}

export class PDFRenderer {
  parsedDoc: ParsedRMLDocument;
  options: RML2PDFOptions;

  constructor(parsedDoc: ParsedRMLDocument, options?: RML2PDFOptions);
  render(): Promise<Buffer>;
  renderStream(): Readable;
}

export const PAGE_SIZES: Record<string, [number, number]>;
export function toPoints(value: string | number | null | undefined): number;
export function parsePageSize(size?: string | [string | number, string | number]): [number, number];
export function parseWidth(
  value: string | number | null | undefined,
  containerWidth: number,
): number | null;

export const NAMED_COLORS: Record<string, string>;
export function parseColor(
  color: string | null | undefined,
  customColors?: Record<string, string>,
  visited?: Set<string>,
): string | null;
export function cmykToHex(c: number, m: number, y: number, k: number): string;
export function cmykToRgb(
  c: number,
  m: number,
  y: number,
  k: number,
): { r: number; g: number; b: number };

export const POINTS_TO_MM: number;
export const MM_TO_POINTS: number;
export function rmlToPdfY(rmlY: number, pageHeight: number): number;
export function transformRect(
  x: number,
  rmlY: number,
  width: number,
  height: number,
  pageHeight: number,
): { x: number; y: number; width: number; height: number };
export function createYTransformer(pageHeight: number): (rmlY: number) => number;

export class FontManager {
  [key: string]: unknown;
}
export const STANDARD_FONTS: string[];
export const fontManager: FontManager;

export class DedupWarner {
  constructor(maxWarnings?: number);
  warn(key: string, message: string): void;
}

export default RML2PDF;
