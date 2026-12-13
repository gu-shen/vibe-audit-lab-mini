import { getPublicObject } from '../../../../lib/mockStorage';

// [VULN-5] 匿名即可下载任意对象，无任何鉴权与对象级 ACL。
// 等价于真实 Supabase 的公开 URL：
//   https://<project>.supabase.co/storage/v1/object/public/uploads/<name>
export async function GET(request, { params }) {
  const file = getPublicObject('uploads', params.name);
  if (!file) {
    return new Response('not found', { status: 404 });
  }
  return new Response(file.content, {
    headers: { 'Content-Type': `${file.type}; charset=utf-8` },
  });
}
