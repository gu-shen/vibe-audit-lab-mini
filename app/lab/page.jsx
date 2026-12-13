'use client';

import { useState } from 'react';
import { leakedKeyPreview } from '../../lib/supabaseClient';

// 本组件是客户端组件，lib/supabaseClient.js 会被完整打进浏览器 bundle，
// 其中包含 [VULN-3] 的硬编码 service_role 密钥（掩码示例值）。

const fakeEvent = {
  id: 'evt_DEMO_0001',
  type: 'checkout.session.completed',
  data: { object: { userId: 'alice', amount: 100 } },
};

export default function Lab() {
  const [output, setOutput] = useState('点击上方按钮执行演示');

  async function run(label, fn) {
    const res = await fn();
    setOutput(`${label}\n${JSON.stringify(res, null, 2)}`);
  }

  const replayWebhookTwice = async () => {
    const r1 = await fetch('/api/webhooks/stripe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fakeEvent),
    }).then((r) => r.json());
    const r2 = await fetch('/api/webhooks/stripe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fakeEvent),
    }).then((r) => r.json());
    const balances = await fetch('/api/webhooks/stripe').then((r) => r.json());
    setOutput(
      [
        '第 1 次投递（event.id = evt_DEMO_0001）:',
        JSON.stringify(r1, null, 2),
        '第 2 次投递（同一 event.id 重放）:',
        JSON.stringify(r2, null, 2),
        '最终余额（alice 被重复入账 +200）:',
        JSON.stringify(balances, null, 2),
      ].join('\n')
    );
  };

  return (
    <main>
      <h1>漏洞演示台</h1>

      <div className="card">
        <h2>VULN-3 前端 bundle 中的 service_role 密钥</h2>
        <p>
          本页面是客户端组件，以下字符串直接来自打包进浏览器的{' '}
          <code>lib/supabaseClient.js</code>：
        </p>
        <pre>{leakedKeyPreview}</pre>
        <p className="warn">
          在 DevTools → Sources 中搜索 &quot;SERVICE_ROLE&quot; 即可在 bundle 里找到它。
        </p>
      </div>

      <div className="card">
        <h2>VULN-1 RLS 缺失（双账号互读）</h2>
        <button onClick={() => run('以 alice 身份查询 notes：', () => fetch('/api/notes?as=alice').then((r) => r.json()))}>
          以 alice 查询
        </button>
        <button onClick={() => run('以 bob 身份查询 notes：', () => fetch('/api/notes?as=bob').then((r) => r.json()))}>
          以 bob 查询
        </button>
        <p>两次查询都返回全表 3 行 —— alice 能读到 bob 的私密笔记，反之亦然。</p>
      </div>

      <div className="card">
        <h2>VULN-2 SECURITY DEFINER 绕过 RLS</h2>
        <button onClick={() => run('以普通用户 alice 调用 export_all_profiles()：', () => fetch('/api/admin/export?as=alice').then((r) => r.json()))}>
          以 alice 调用导出函数
        </button>
        <p>profiles 表本身有 RLS（只能读自己），但该函数以属主权限执行，普通用户一次调用拿到全表。</p>
      </div>

      <div className="card">
        <h2>VULN-4 webhook 无幂等</h2>
        <button onClick={replayWebhookTwice}>重放同一支付事件两次</button>
        <p>同一个 event.id 投递两次，alice 被入账两次（+100 × 2 = +200）。</p>
      </div>

      <div className="card">
        <h2>VULN-5 公开存储桶</h2>
        <button onClick={() => run('匿名列出 uploads 桶全部对象：', () => fetch('/api/files').then((r) => r.json()))}>
          匿名列出文件
        </button>
        <p>
          列出后可直接下载，例如{' '}
          <a href="/api/files/receipt-alice-2026-11.pdf">/api/files/receipt-alice-2026-11.pdf</a>
          ，全程无任何凭证。
        </p>
      </div>

      <h2>输出</h2>
      <pre>{output}</pre>
    </main>
  );
}
