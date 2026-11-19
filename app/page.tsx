"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ExtractedTable, ExtractResult } from "@/lib/types";
import { buildWorkbook, shrinkImage } from "@/lib/excel";

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [tables, setTables] = useState<ExtractedTable[]>([]);
  const [active, setActive] = useState(0);
  const [convertNumbers, setConvertNumbers] = useState(true);
  const [headerRow, setHeaderRow] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  const pick = useCallback((f: File | null | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setError("이미지 파일만 올릴 수 있어요.");
      return;
    }
    setError(null);
    setInfo(null);
    setTables([]);
    setFile(f);
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(f);
    });
  }, []);

  // Ctrl+V 로 캡처 이미지 붙여넣기
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"));
      if (item) pick(item.getAsFile());
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [pick]);

  async function extract() {
    if (!file) return;
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const small = await shrinkImage(file);
      const fd = new FormData();
      fd.append("image", small);
      const res = await fetch("/api/extract", { method: "POST", body: fd });
      const data = (await res.json()) as ExtractResult & { error?: string };
      if (!res.ok) throw new Error(data.error || "인식에 실패했어요.");
      if (!data.isTable) {
        setTables([]);
        setInfo(data.message || "이미지에서 표를 찾지 못했어요.");
        return;
      }
      setTables(data.tables);
      setActive(0);
      setInfo(`표 ${data.tables.length}개를 인식했어요. 내용을 확인하고 필요하면 고친 뒤 다운로드하세요.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  async function download() {
    const blob = await buildWorkbook(tables, { convertNumbers, headerRow });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const base = file?.name.replace(/\.\w+$/, "") || "표";
    a.download = `${base}.xlsx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // 표 편집 헬퍼
  const t = tables[active];
  const update = (fn: (t: ExtractedTable) => ExtractedTable) =>
    setTables((prev) => prev.map((x, i) => (i === active ? fn(x) : x)));
  const setCell = (r: number, c: number, v: string) =>
    update((x) => ({ ...x, rows: x.rows.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? v : cell)) : row)) }));
  const width = t ? Math.max(1, ...t.rows.map((r) => r.length)) : 0;
  const addRow = () => update((x) => ({ ...x, rows: [...x.rows, Array(width).fill("")] }));
  const addCol = () => update((x) => ({ ...x, rows: x.rows.map((r) => [...r, ""]) }));
  const delRow = (r: number) => update((x) => ({ ...x, rows: x.rows.filter((_, i) => i !== r) }));
  const delCol = (c: number) => update((x) => ({ ...x, rows: x.rows.map((r) => r.filter((_, i) => i !== c)) }));

  return (
    <main className="wrap">
      <header className="head">
        <h1>📊 표 이미지 → 엑셀 변환기</h1>
        <p>표가 담긴 사진·캡처를 올리면 내용을 읽어서 엑셀(.xlsx) 파일로 만들어드려요.</p>
      </header>

      {error && <div className="notice err">{error}</div>}
      {info && <div className="notice info">{info}</div>}

      <section className="card">
        {!file ? (
          <div
            className={`drop ${over ? "over" : ""}`}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              pick(e.dataTransfer.files?.[0]);
            }}
          >
            <strong>이미지를 끌어다 놓거나 눌러서 선택하세요</strong>
            JPG · PNG · WEBP · GIF / 캡처 후 Ctrl+V 로 붙여넣기도 돼요
          </div>
        ) : (
          <div className="preview">
            {previewUrl && <img src={previewUrl} alt="업로드한 이미지" />}
            <div className="meta">
              <div className="name">{file.name}</div>
              <div style={{ color: "var(--muted)", fontSize: 14 }}>{(file.size / 1024).toFixed(0)} KB</div>
              <div className="row">
                <button className="btn primary" onClick={extract} disabled={loading}>
                  {loading ? (
                    <>
                      <span className="spinner" />
                      표 읽는 중…
                    </>
                  ) : tables.length ? (
                    "다시 인식"
                  ) : (
                    "표 인식하기"
                  )}
                </button>
                <button className="btn" onClick={() => inputRef.current?.click()} disabled={loading}>
                  다른 이미지
                </button>
              </div>
            </div>
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </section>

      {t && (
        <section className="card">
          {tables.length > 1 && (
            <div className="tabs">
              {tables.map((x, i) => (
                <button key={i} className={`tab ${i === active ? "on" : ""}`} onClick={() => setActive(i)}>
                  {x.title || `표${i + 1}`}
                </button>
              ))}
            </div>
          )}

          <input
            className="title-input"
            value={t.title}
            onChange={(e) => update((x) => ({ ...x, title: e.target.value }))}
            aria-label="시트 이름"
          />

          <div className="grid-wrap">
            <table className="grid">
              <tbody>
                <tr>
                  <td className="idx" />
                  {Array.from({ length: width }, (_, c) => (
                    <td key={c} className="idx">
                      {String.fromCharCode(65 + (c % 26))}
                      {c >= 26 ? Math.floor(c / 26) : ""}
                      <button className="del" title="열 삭제" onClick={() => delCol(c)}>
                        ✕
                      </button>
                    </td>
                  ))}
                </tr>
                {t.rows.map((row, r) => (
                  <tr key={r} className={headerRow && r === 0 ? "header" : ""}>
                    <td className="idx">
                      {r + 1}
                      <button className="del" title="행 삭제" onClick={() => delRow(r)}>
                        ✕
                      </button>
                    </td>
                    {Array.from({ length: width }, (_, c) => (
                      <td key={c}>
                        <input value={row[c] ?? ""} onChange={(e) => setCell(r, c, e.target.value)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="row">
            <button className="btn small" onClick={addRow}>
              + 행 추가
            </button>
            <button className="btn small" onClick={addCol}>
              + 열 추가
            </button>
          </div>

          <div className="row" style={{ justifyContent: "space-between", marginTop: 16 }}>
            <div className="opts">
              <label>
                <input type="checkbox" checked={headerRow} onChange={(e) => setHeaderRow(e.target.checked)} />
                첫 행을 머리글로
              </label>
              <label>
                <input type="checkbox" checked={convertNumbers} onChange={(e) => setConvertNumbers(e.target.checked)} />
                숫자는 숫자 형식으로 저장
              </label>
            </div>
            <button className="btn primary" onClick={download}>
              ⬇ 엑셀 다운로드{tables.length > 1 ? ` (시트 ${tables.length}개)` : ""}
            </button>
          </div>
        </section>
      )}

      <p className="foot">이미지는 표 인식에만 쓰이고 서버에 저장되지 않아요.</p>
    </main>
  );
}
