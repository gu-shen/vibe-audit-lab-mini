import { NextResponse } from 'next/server';
import { queryNotesAs } from '../../../lib/mockDb';

// 等价于客户端用 anon key 直连 Supabase 查询 notes 表。
// [VULN-1] notes 表未启用 RLS，任何身份都能读到全表。
export async function GET(request) {
  const as = new URL(request.url).searchParams.get('as') ?? 'alice';
  const rows = queryNotesAs(as);
  return NextResponse.json({
    queriedAs: as,
    rlsEnabledOnTable: false,
    rowCount: rows.length,
    rows,
  });
}
