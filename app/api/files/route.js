import { NextResponse } from 'next/server';
import { bucket, listPublicObjects } from '../../../lib/mockStorage';

// [VULN-5] uploads 桶 public = true：匿名（无 Cookie、无 API key）
// 即可列出桶内全部对象。
export async function GET() {
  return NextResponse.json({
    bucket,
    anonymousAccess: true,
    objects: listPublicObjects(),
  });
}
