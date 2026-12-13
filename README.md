# vibe-audit-lab-mini

教学靶场：一个**故意包含 5 个真实缺陷**的 Next.js 14 / Supabase / Stripe 演示应用，用于复验安全审计能力与教学演示。

> 警告：本仓库是有意为之的"漏洞靶场"。**请勿部署到任何公网环境，请勿套用其中写法到真实项目。** 所有密钥、凭证、卡号均为掩码示例值，不存在任何真实机密。

## 快速开始

```bash
npm install
npm run dev
```

打开 http://localhost:3000 查看缺陷地图，或进入 http://localhost:3000/lab 使用交互演示台。

应用默认运行在 `DEMO_MODE`（本地内存模拟层），行为严格对齐 `supabase/migrations/001_init.sql` 中含缺陷的 Schema，**不需要**任何真实 Supabase 项目或 Stripe 账号，也不发起任何外部网络调用。如需连接真实服务，复制 `.env.example` 为 `.env.local` 并填入你自己的测试项目凭证（请仅用一次性测试项目）。

## 5 个故意植入的缺陷

| 编号 | 缺陷 | 位置 | 定级（详见 AUDIT-REPORT.md） |
|---|---|---|---|
| VULN-1 | `notes` 表未启用 RLS，双账号互读 | `supabase/migrations/001_init.sql`、`lib/mockDb.js`、`app/api/notes/route.js` | P0 |
| VULN-2 | `export_all_profiles()` 为 SECURITY DEFINER 且无调用者校验，绕过 RLS | `supabase/migrations/001_init.sql`、`app/api/admin/export/route.js` | P0 |
| VULN-3 | service_role 密钥硬编码在前端模块，打进浏览器 bundle（掩码示例） | `lib/supabaseClient.js`（被 `app/lab/page.jsx` 引用） | P0 |
| VULN-4 | Stripe webhook 无签名校验、无幂等，重复事件重复入账 | `app/api/webhooks/stripe/route.js` | P0 |
| VULN-5 | 存储桶 `uploads` 为 public，匿名可列出并下载全部文件 | `supabase/migrations/001_init.sql`、`lib/mockStorage.js`、`app/api/files/` | P1 |

完整审计报告（P0–P3 定级、不修清单、三层结论、每个缺陷的复现步骤与修复建议）见 **[AUDIT-REPORT.md](./AUDIT-REPORT.md)**。

## 目录结构

```
app/                    Next.js App Router 页面与 API 路由
  page.jsx              缺陷地图首页
  lab/page.jsx          交互演示台（客户端组件）
  api/notes/            VULN-1 演示端点
  api/admin/export/     VULN-2 演示端点
  api/webhooks/stripe/  VULN-4 演示端点
  api/files/            VULN-5 演示端点（列出 + 下载）
lib/                    数据模拟层与（含缺陷的）Supabase 客户端
supabase/migrations/    含缺陷的 SQL Schema（VULN-1/2/4/5 的静态证据）
```
