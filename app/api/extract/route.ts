import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type MediaType = (typeof ALLOWED)[number];

import type { ExtractedTable, ExtractResult } from "@/lib/types";

const tool: Anthropic.Tool = {
  name: "save_tables",
  description: "이미지에서 인식한 표 데이터를 저장합니다.",
  input_schema: {
    type: "object",
    properties: {
      isTable: { type: "boolean", description: "이미지에 표(행/열 구조)가 있으면 true" },
      message: { type: "string", description: "사용자에게 보여줄 짧은 한국어 설명 (표가 없으면 이유)" },
      tables: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string", description: "표 제목 (없으면 '표1' 등)" },
            rows: {
              type: "array",
              description: "첫 행은 헤더. 모든 행의 칸 수를 동일하게 맞춤.",
              items: { type: "array", items: { type: "string" } },
            },
          },
          required: ["title", "rows"],
        },
      },
    },
    required: ["isTable", "message", "tables"],
  },
};

const PROMPT = `이 이미지에 있는 표를 정확하게 추출해 save_tables 도구로 저장하세요.
규칙:
- 글자는 이미지에 보이는 그대로 옮기세요 (오타 수정·번역·요약 금지).
- 병합된 셀은 첫 칸에 값을 넣고 나머지 칸은 빈 문자열로 채워 모든 행의 칸 수를 같게 맞추세요.
- 숫자는 쉼표·단위·기호를 이미지 그대로 유지하세요.
- 빈 칸은 빈 문자열("")로 두세요.
- 표가 여러 개면 각각 따로 tables에 넣으세요.
- 표가 없으면 isTable=false, tables=[] 로 하고 message에 이유를 적으세요.`;

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "서버에 ANTHROPIC_API_KEY가 설정되지 않았어요." }, { status: 500 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "잘못된 요청이에요." }, { status: 400 });
  }

  const file = form.get("image");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "이미지 파일이 없어요." }, { status: 400 });
  }
  if (!ALLOWED.includes(file.type as MediaType)) {
    return NextResponse.json({ error: "JPG, PNG, WEBP, GIF 이미지만 지원해요." }, { status: 400 });
  }
  if (file.size > 5 * 1024 * 1024) {
    return NextResponse.json({ error: "이미지가 너무 커요 (최대 5MB)." }, { status: 400 });
  }

  const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
  const client = new Anthropic();

  try {
    const msg = await client.messages.create({
      model: MODEL,
      max_tokens: 8000,
      tools: [tool],
      tool_choice: { type: "tool", name: "save_tables" },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: file.type as MediaType, data: base64 } },
            { type: "text", text: PROMPT },
          ],
        },
      ],
    });

    const block = msg.content.find((b) => b.type === "tool_use");
    if (!block || block.type !== "tool_use") {
      return NextResponse.json({ error: "표를 인식하지 못했어요. 다시 시도해 주세요." }, { status: 502 });
    }

    const raw = block.input as Partial<ExtractResult>;
    const tables = (raw.tables ?? [])
      .map((t, i) => normalize(t, i))
      .filter((t) => t.rows.length > 0);

    const result: ExtractResult = {
      isTable: Boolean(raw.isTable) && tables.length > 0,
      message: raw.message ?? "",
      tables,
    };
    return NextResponse.json(result);
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status ?? 500 : 500;
    const detail = e instanceof Error ? e.message : String(e);
    console.error("extract error", detail);
    return NextResponse.json({ error: `인식 중 오류가 났어요 (${status}).` }, { status: 502 });
  }
}

/** 행마다 칸 수를 맞추고 모든 값을 문자열로 정리 */
function normalize(t: Partial<ExtractedTable>, i: number): ExtractedTable {
  const rows = (t.rows ?? []).map((r) => (Array.isArray(r) ? r.map((c) => (c == null ? "" : String(c))) : []));
  const width = Math.max(0, ...rows.map((r) => r.length));
  return {
    title: (t.title || `표${i + 1}`).toString(),
    rows: rows.map((r) => [...r, ...Array(width - r.length).fill("")]),
  };
}
