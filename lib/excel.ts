import type { ExtractedTable } from "./types";

const NUM_RE = /^[-+]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/;

function toCell(v: string, convertNumbers: boolean): string | number {
  const s = v.trim();
  if (convertNumbers && NUM_RE.test(s)) {
    // 앞자리 0으로 시작하는 코드(예: 00123)는 문자로 유지
    if (/^[-+]?0\d/.test(s)) return v;
    const n = Number(s.replace(/,/g, ""));
    if (Number.isFinite(n)) return n;
  }
  return v;
}

function safeSheetName(name: string, used: Set<string>) {
  let base = name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 28) || "Sheet";
  let n = base;
  let i = 2;
  while (used.has(n.toLowerCase())) n = `${base.slice(0, 26)}_${i++}`;
  used.add(n.toLowerCase());
  return n;
}

export async function buildWorkbook(tables: ExtractedTable[], opts: { convertNumbers: boolean; headerRow: boolean }) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "표 → 엑셀 변환기";
  const used = new Set<string>();

  for (const t of tables) {
    const ws = wb.addWorksheet(safeSheetName(t.title, used));
    t.rows.forEach((row, r) => {
      const isHeader = opts.headerRow && r === 0;
      const added = ws.addRow(row.map((c) => (isHeader ? c : toCell(c, opts.convertNumbers))));
      added.eachCell({ includeEmpty: true }, (cell) => {
        cell.border = {
          top: { style: "thin", color: { argb: "FFBFBFBF" } },
          left: { style: "thin", color: { argb: "FFBFBFBF" } },
          bottom: { style: "thin", color: { argb: "FFBFBFBF" } },
          right: { style: "thin", color: { argb: "FFBFBFBF" } },
        };
        cell.alignment = { vertical: "middle", wrapText: true };
        if (typeof cell.value === "number") cell.numFmt = Number.isInteger(cell.value) ? "#,##0" : "#,##0.##";
        if (isHeader) {
          cell.font = { bold: true };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEAF2EC" } };
          cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        }
      });
    });

    // 열 너비 자동 (한글은 2칸으로 계산)
    const width = Math.max(0, ...t.rows.map((r) => r.length));
    for (let c = 0; c < width; c++) {
      const len = Math.max(
        4,
        ...t.rows.map((r) => [...(r[c] ?? "")].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 2 : 1), 0)),
      );
      ws.getColumn(c + 1).width = Math.min(50, len + 2);
    }
    if (opts.headerRow && t.rows.length > 1) ws.views = [{ state: "frozen", ySplit: 1 }];
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

/** 업로드 전에 긴 변을 2000px 이하로 줄이고 JPEG로 압축 */
export async function shrinkImage(file: File, maxSide = 2000): Promise<File> {
  if (file.type === "image/gif") return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 3 * 1024 * 1024) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), "image/jpeg", 0.9));
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}
