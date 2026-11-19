export type ExtractedTable = { title: string; rows: string[][] };
export type ExtractResult = { isTable: boolean; message: string; tables: ExtractedTable[] };
