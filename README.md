# 표 이미지 → 엑셀 변환기 (Next.js)

표가 담긴 이미지를 올리면 Claude 비전 API로 표를 인식해서, 미리보기에서 수정한 뒤 `.xlsx`로 다운로드합니다.

## 기능
- 드래그&드롭 / 파일 선택 / **Ctrl+V 캡처 붙여넣기**
- 표가 여러 개면 시트를 여러 개로 나눔, 표가 없으면 안내 메시지
- 인식 결과를 셀 단위로 수정, 행·열 추가/삭제, 시트 이름 변경
- 옵션: 첫 행 머리글(굵게·고정), `1,234` 같은 숫자를 숫자 형식으로 저장 (`00123`처럼 0으로 시작하는 코드는 문자 유지)
- 업로드 전 브라우저에서 이미지 축소(긴 변 2000px) → 빠르고 저렴함

## 실행
```bash
npm install
cp .env.example .env.local   # ANTHROPIC_API_KEY 입력
npm run dev                  # http://localhost:3000
```

## Vercel 배포
1. GitHub에 올리고 Vercel에서 Import
2. Settings → Environment Variables에 `ANTHROPIC_API_KEY` 추가 (선택: `ANTHROPIC_MODEL`)
3. Deploy

> 공개 배포 시 누구나 API를 호출할 수 있으니, 필요하면 간단한 비밀번호나 rate limit을 붙이세요.

## 구조
```
app/page.tsx              업로드·미리보기·편집 UI
app/api/extract/route.ts  Claude API 호출 (tool 강제 호출로 JSON 구조 보장)
lib/excel.ts              exceljs로 xlsx 생성(브라우저), 이미지 축소
lib/types.ts              공용 타입
```
