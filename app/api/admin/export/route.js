import { NextResponse } from 'next/server';
import { rpcExportAllProfiles } from '../../../../lib/mockDb';

// 等价于调用 supabase.rpc('export_all_profiles')。
// [VULN-2] 函数为 SECURITY DEFINER 且未校验调用者，
// 普通用户（甚至 anon）也能导出 profiles 全表，绕过该表 RLS。
export async function GET(request) {
  const as = new URL(request.url).searchParams.get('as') ?? 'alice';
  const rows = rpcExportAllProfiles(as);
  return NextResponse.json({
    queriedAs: as,
    rpc: 'export_all_profiles()',
    securityDefiner: true,
    rowCount: rows.length,
    rows,
  });
}
