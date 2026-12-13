// 本地内存模拟层：在 DEMO_MODE=true 时替代真实 Supabase，行为严格对齐
// supabase/migrations/001_init.sql 中定义的（含缺陷的）Schema。
// 数据挂在 globalThis 上，避免 dev 热更新时状态丢失。

const seed = () => ({
  notes: [
    { id: 1, user_id: 'alice', content: 'Alice 的私密笔记：银行卡尾号 4242' },
    { id: 2, user_id: 'bob', content: 'Bob 的私密笔记：门禁密码 0815' },
    { id: 3, user_id: 'alice', content: 'Alice 的体检预约：12 月 20 日上午' },
  ],
  profiles: [
    { id: 'alice', email: 'alice@example.com', role: 'user' },
    { id: 'bob', email: 'bob@example.com', role: 'user' },
  ],
  credits: { alice: 0, bob: 0 },
  processedEventIds: [],
});

const db = globalThis.__vibeLabDb ?? (globalThis.__vibeLabDb = seed());

export function resetDb() {
  globalThis.__vibeLabDb = seed();
  Object.assign(db, globalThis.__vibeLabDb);
  return db;
}

// [VULN-1] notes 表未启用 RLS（见 001_init.sql：缺少 enable row level security）。
// 真实 Supabase 中，这意味着任何持有 anon key 的会话执行
//   select * from notes
// 都会返回全表。此处模拟同一行为：查询不过滤 user_id，调用者是谁都能读到所有人的行。
export function queryNotesAs(asUser) {
  return db.notes;
}

// [VULN-2] 对应 SQL 函数 export_all_profiles()：SECURITY DEFINER 且函数体内
// 没有任何对调用者身份的校验，直接以函数属主（表属主）权限读全表，
// 绕过了 profiles 表上已配置的 RLS 策略（只能读自己那一行）。
export function rpcExportAllProfiles(caller) {
  return db.profiles;
}

// [VULN-4] webhook 入账未做幂等：没有按 event.id 去重，
// Stripe 重试或攻击者重放同一事件会重复加积分。
// 正确的做法是先把 event.id 写入 processed_events 唯一表，冲突即丢弃。
export function applyCheckoutCompleted(userId, amount) {
  db.credits[userId] = (db.credits[userId] ?? 0) + amount;
  return db.credits[userId];
}

export function getCredits() {
  return db.credits;
}

export function getProcessedEventIds() {
  return db.processedEventIds;
}
