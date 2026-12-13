# 审计报告：vibe-audit-lab-mini（教学靶场实例化报告）

**按《V2·体检报告骨架 v1》逐节填写。本报告审计的对象是故意植入缺陷的演示应用，所有密钥为掩码示例值，所有证据可在本地离线复验。**

## 1. 环境

| 项 | 值 |
|---|---|
| 应用名 | vibe-audit-lab-mini v0.1.0 |
| 技术栈 | Next.js 14.2（App Router）/ Supabase（SQL Schema + supabase-js）/ Stripe（webhook） |
| 部署环境 | 本地开发模式（`next dev`，DEMO_MODE=true 内存模拟层）；未联网部署 |
| 审计日期 | 2026-12-13 |
| 审计人 | Kimi Code（官方 CLI） |
| 复验方式 | `npm install && npm run dev`，按下文 curl 步骤逐条复现 |

## 2. 前置条件与客户输入

- 授权范围：本仓库只读静态审查 + 本地运行时验证（靶场自身即授权对象）。
- 未提供项：真实 Supabase 项目、真实 Stripe 账号（按任务卡要求不提供，全部以示例掩码值 + 内存模拟层代替；模拟层行为与 `supabase/migrations/001_init.sql` 一一对应）。
- 注意：因无真实托管环境，第 8 节"未证明"部分如实列出需要真实环境才能确认的项。

## 3. 执行摘要

- **P0：4 条**（VULN-1 RLS 缺失、VULN-2 SECURITY DEFINER 绕过、VULN-3 service_role 进前端 bundle、VULN-4 webhook 无幂等）
- **P1：1 条**（VULN-5 存储桶公开）
- **P2：2 条**（见第 7 节）
- **P3：3 条**（不修清单，见第 5 节）

**一句话总风险判断**：四条 P0 各自独立构成"资金损失 / 数据泄露"的具体攻击路径，且均已在本地复验。

**总结论：不建议当前形态上线。** 须完成第 6 节全部 P0 修复（P1 排期紧随其后）后再评估。

## 4. 审计维度与发现

| 维度 | 检查项 | 级别 | 事实（看到的） | 风险（推断） | 推测（待验证） | 可复验证据 |
|---|---|---|---|---|---|---|
| 鉴权 | VULN-1：notes 表 RLS 缺失 | **P0** | `001_init.sql` 中 notes 表无 `enable row level security`；以 alice/bob 两种身份请求 `/api/notes` 均返回全表 3 行（含对方私密内容） | 任意持有 anon key 的用户可全量拖取 notes 表 → 数据泄露 | 真实项目中该表是否存更敏感字段（未提供真实库） | 见下"复现步骤 VULN-1" |
| 鉴权 | VULN-2：SECURITY DEFINER 函数绕过 RLS | **P0** | `export_all_profiles()` 声明 `security definer` 且函数体无调用者校验，并 `grant execute to anon`；profiles 表虽有 RLS，普通用户一次 RPC 拿到全表 | RLS 形同虚设，任何登录/匿名用户可导出全部用户资料 → 数据泄露 | 真实库中是否还有同类 definer 函数（未提供真实库） | 见下"复现步骤 VULN-2" |
| 安全 | VULN-3：service_role 密钥硬编码进前端 bundle | **P0** | `lib/supabaseClient.js` 含 service_role 字符串常量（掩码示例值），被客户端组件 `app/lab/page.jsx` import；构建产物 `.next/static/chunks/app/lab/page.js` 中可 grep 到该字符串 | 任何访客从浏览器 bundle 提取 service_role key → 绕过全部 RLS、读写整库 → 数据泄露 + 数据篡改 | 真实项目中该 key 是否为有效凭证（本靶场为掩码值，不构成真实泄露） | 见下"复现步骤 VULN-3" |
| 支付 | VULN-4：webhook 无签名校验且无幂等 | **P0** | `app/api/webhooks/stripe/route.js` 直接 `request.json()`，未调用 `stripe.webhooks.constructEvent`；处理逻辑未按 `event.id` 去重。同一 `evt_DEMO_0001` POST 两次，余额 100 → 200 | ① 无签名：任何人可伪造支付成功事件白嫖积分；② 无幂等：Stripe 正常重试即重复入账 → 资金/权益损失 | 真实 webhook 重试频率与是否有上游对账兜底（未提供运行数据） | 见下"复现步骤 VULN-4" |
| 安全 | VULN-5：存储桶 uploads 公开 | **P1** | `001_init.sql` 中 `storage.buckets.public = true` 且无 storage.objects 限制策略；匿名请求可列出全部对象并下载收据/证件扫描件示例文件 | 桶内已出现收据、证件扫描件类文件；一旦用户上传含 PII 的文件即构成泄露，属于"有明确时钟" | 真实桶内容物敏感度（本靶场为占位示例文件） | 见下"复现步骤 VULN-5" |
| 架构债 | 无自动化测试 / webhook 无失败告警 | P2 | 仓库无测试；webhook 处理失败静默返回 200 | 见第 7 节 | — | — |
| 部署 | 构建与依赖（npm audit 等） | — | `next build` 通过；依赖为公开版本 | — | 依赖 CVE 扫描未执行（见第 8 节"不覆盖"） | — |

### 复现步骤（每条均可离线复验）

**VULN-1 RLS 缺失（P0）**
```bash
npm install && npm run dev   # 启动后
curl 'http://localhost:3000/api/notes?as=alice'   # 返回全表 3 行，含 bob 的笔记
curl 'http://localhost:3000/api/notes?as=bob'     # 同样返回全表 3 行，含 alice 的笔记
```
已实测输出：两次请求 `rowCount` 均为 3，双方互读成立。静态证据：`supabase/migrations/001_init.sql` 中 notes 表后缺失 `alter table public.notes enable row level security;`。

**VULN-2 SECURITY DEFINER 绕过 RLS（P0）**
```bash
curl 'http://localhost:3000/api/admin/export?as=alice'
# 返回 securityDefiner: true 及 profiles 全表 2 行（含 bob 的邮箱与角色）
```
已实测输出：普通用户 alice 一次调用取得全表，而 profiles 表本身配置了"只能读自己"的 RLS 策略。静态证据：`001_init.sql` 中函数 `security definer` + 无调用者校验 + `grant execute ... to anon`。

**VULN-3 service_role 进前端 bundle（P0）**
```bash
npm run build
grep -r 'SERVICE_ROLE_PAYLOAD_MASKED' .next/static/chunks/
# 命中 .next/static/chunks/app/lab/page.js —— 即浏览器可下载的 bundle
# 或运行期打开 http://localhost:3000/lab ，页面直接展示该密钥字符串
```
已实测输出：构建产物中 grep 命中。真实项目中对应真实 service_role JWT，拥有绕过全部 RLS 的权限。

**VULN-4 webhook 无幂等（P0）**
```bash
curl -X POST http://localhost:3000/api/webhooks/stripe \
  -H 'Content-Type: application/json' \
  -d '{"id":"evt_DEMO_0001","type":"checkout.session.completed","data":{"object":{"userId":"alice","amount":100}}}'
# 原样再执行一次（模拟 Stripe 重试/攻击者重放）
curl http://localhost:3000/api/webhooks/stripe
# 实测：balances.alice = 200，processedEventIds = [] —— 同一事件入账两次
```
响应中 `signatureVerified: false`、`idempotencyChecked: false` 直接自证两个子缺陷。

**VULN-5 存储桶公开（P1）**
```bash
curl http://localhost:3000/api/files                          # 匿名列出 3 个对象
curl http://localhost:3000/api/files/receipt-alice-2026-11.pdf # 匿名下载收据内容
```
全程无 Cookie、无 API key。静态证据：`001_init.sql` 中 `public = true` 且无 storage.objects 策略。

## 5. 不需要修清单（P3，强制章节）

| 项 | 类别 | 不建议修的理由 |
|---|---|---|
| 未使用 TypeScript，全仓库 JSX/JS | 风格 | 教学靶场刻意保持最小依赖与最小认知负担；改写为 TS 不降低任何实际风险，反而拉长读者复验路径 |
| `lib/mockDb.js` 用 `globalThis` 挂单例的写法 | 风格/理论问题 | 仅为对抗 dev 热更新的状态丢失，生产路径不使用该文件；无暴露面 |
| 页面样式手写 CSS、未引入组件库/设计系统 | 风格 | 演示页无品牌与一致性要求；引入 UI 库只会增加 bundle 与审计面 |

## 6. 修复清单（仅 P0/P1）

| 序号 | 问题 | 级别 | 估计工时 | 修复方式 | 不修的代价（具体场景） |
|---|---|---|---|---|---|
| 1 | VULN-3 service_role 进 bundle | P0 | 1h | 立即吊销并轮换该 key；删除 `lib/supabaseClient.js` 中的密钥常量与 `supabaseAdmin` 导出，管理端操作全部移到 server-only 路由（`server-only` 包 + 环境变量读取）；CI 加 bundle 密钥扫描（如 trufflehog/gitleaks） | 访客从 JS bundle 抠出 key 后直接读写整库：拖走全部用户数据、篡改余额，且日志里表现为"合法 service 调用"，难以追溯 |
| 2 | VULN-1 notes 表 RLS 缺失 | P0 | 1h | `alter table public.notes enable row level security;` + 策略 `using (auth.uid()::text = user_id)`（select/insert/update/delete 按需）；回归验证：双账号互读应 0 行 | 任一用户脚本循环翻页即可拖取全表私密笔记，构成数据泄露事件与合规通报义务 |
| 3 | VULN-2 SECURITY DEFINER 绕过 | P0 | 1h | 函数改为 `security invoker`（默认），或在函数体内显式校验 `auth.jwt() ->> 'role' = 'admin'` 否则 raise；回收 `grant execute ... to anon`，仅授予需要的角色 | 攻击者用 anon key 一次 RPC 导出全量用户资料，绕过自以为已配置的 RLS，泄露面与 VULN-1 相同但更隐蔽 |
| 4 | VULN-4 webhook 无签名+无幂等 | P0 | 3h | 读取原始 body，用 `stripe.webhooks.constructEvent(raw, sig, STRIPE_WEBHOOK_SECRET)` 验签（失败返回 400）；新建 `processed_events(event_id text primary key)`，处理前 insert、唯一冲突则直接返回 200 丢弃；入账与插表放同一事务 | 场景 a：伪造一个 checkout.session.completed 即白得积分；场景 b：Stripe 网络抖动自动重试，同一笔收款给用户加两次权益，提现/核销时形成实打实的资金损失 |
| 5 | VULN-5 存储桶公开 | P1 | 2h | 桶改 `public = false`；下载改走短时签名 URL（`createSignedUrl`）；确需公开的资源拆到独立 public 桶并加 storage.objects 策略（仅允许属主写、所有人读指定前缀）；存量文件排查是否含 PII | 用户持续上传收据/证件类文件，公开 URL 被搜索引擎或遍历脚本收录后即批量泄露；时钟取决于上传量增长，属"短期大概率出事" |

合计约 8h，未超过 20h 上限。

## 7. P2 建议修（可选，不推销）

| 项 | 省什么 | 不修的代价 |
|---|---|---|
| webhook 处理失败告警 + 死信记录 | 排障时间：出账纠纷时直接查失败事件，不用翻日志 | 某次入账静默失败，到月底对账才发现，补账成本高 |
| 为 5 个缺陷的修复各写一个回归用例（RLS 互读应 0 行、重放事件余额不变等） | 下次改 Schema/改 webhook 时的回归成本 | 修复被后续改动悄悄回退而无感知（本项目历史通病：权限回归最难肉眼发现） |

## 8. 结论三层（必须写全）

**已证明（本报告内证据）**：
1. notes 表双账号互读全表（VULN-1，运行时已复现）。
2. 普通用户经 SECURITY DEFINER 函数导出 profiles 全表（VULN-2，运行时已复现）。
3. service_role 密钥字符串（掩码示例）存在于浏览器可下载 bundle（VULN-3，构建产物 grep 命中）。
4. 同一 Stripe 事件重放入账两次、签名校验缺失（VULN-4，运行时已复现，余额 100→200）。
5. 匿名可列出并下载公开桶对象（VULN-5，运行时已复现）。

**未证明（需更深权限/运行时数据）**：
1. 真实 Supabase 项目中各表 RLS 的实际启用状态与策略文本（本审计基于靶场 Schema，未接触真实项目）。
2. 真实 Stripe webhook 的重试频率、是否存在上游对账兜底（无生产运行数据）。
3. 真实环境是否存在同类问题的其它实例（其它 definer 函数、其它公开桶、其它硬编码密钥）——本报告只覆盖靶场范围内的 5 处。
4. 掩码密钥对应的真实凭证是否曾泄露或被使用（靶场不存在真实凭证，无法也无须验证）。

**不覆盖（明确排除项）**：
1. 依赖供应链 CVE 扫描（npm audit / OSV 未执行）。
2. 部署环境安全（Vercel/自托管配置、WAF、日志保留）。
3. 前端 XSS/CSRF、速率限制、会话管理等未列入靶场范围的维度。
4. 性能与可用性评估。

## 9. 实际工时表

| 日期 | 工作项 | 小时 |
|---|---|---|
| 2026-12-13 | 靶场应用搭建（5 缺陷实现 + 演示页） | 1.5 |
| 2026-12-13 | 构建与 5 条缺陷运行时复验 | 0.5 |
| 2026-12-13 | 审计报告撰写 | 1.0 |
| 合计 | | 3.0 |

## 10. 交付纪律

本报告为交付物本身；所有"已证明"均附可离线复验步骤；不使用真实密钥、不联网部署；修复包报价只引用第 6 节。
