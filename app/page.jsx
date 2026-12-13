import Link from 'next/link';

const defects = [
  {
    id: 'VULN-1',
    name: 'RLS 缺失：notes 表未启用行级安全',
    where: 'supabase/migrations/001_init.sql · lib/mockDb.js · app/api/notes/route.js',
    demo: 'curl "http://localhost:3000/api/notes?as=alice" 与 ?as=bob 都返回全表',
  },
  {
    id: 'VULN-2',
    name: 'SECURITY DEFINER 函数绕过 RLS',
    where: 'supabase/migrations/001_init.sql(export_all_profiles) · app/api/admin/export/route.js',
    demo: 'curl "http://localhost:3000/api/admin/export?as=alice"',
  },
  {
    id: 'VULN-3',
    name: 'service_role 密钥硬编码进前端 bundle（掩码示例）',
    where: 'lib/supabaseClient.js（被客户端组件 app/lab/page.jsx 引用）',
    demo: '打开 /lab，页面直接展示从 bundle 中读到的密钥；DevTools 搜 SERVICE_ROLE',
  },
  {
    id: 'VULN-4',
    name: 'Stripe webhook 无签名校验且无幂等',
    where: 'app/api/webhooks/stripe/route.js',
    demo: '同一 event.id 的 checkout.session.completed POST 两次，余额加两次',
  },
  {
    id: 'VULN-5',
    name: '存储桶 public：匿名可列出并下载全部文件',
    where: 'supabase/migrations/001_init.sql · lib/mockStorage.js · app/api/files/*',
    demo: 'curl http://localhost:3000/api/files 列出文件，再 GET /api/files/<name> 下载',
  },
];

export default function Home() {
  return (
    <main>
      <h1>vibe-audit-lab-mini</h1>
      <p className="warn">
        教学靶场：本应用故意包含 5 个真实缺陷，仅供审计能力复验与教学使用。
        所有密钥均为掩码示例值；请勿部署到任何公网环境。
      </p>
      <p>
        交互演示入口：<Link href="/lab">/lab 漏洞演示台</Link> ｜ 完整定级与复现步骤见{' '}
        <code>AUDIT-REPORT.md</code>
      </p>
      <h2>缺陷地图</h2>
      <table>
        <thead>
          <tr>
            <th>编号</th>
            <th>缺陷</th>
            <th>位置</th>
            <th>快速复现</th>
          </tr>
        </thead>
        <tbody>
          {defects.map((d) => (
            <tr key={d.id}>
              <td>{d.id}</td>
              <td>{d.name}</td>
              <td>
                <code>{d.where}</code>
              </td>
              <td>{d.demo}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
