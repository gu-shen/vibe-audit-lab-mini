// 该模块被客户端组件（app/lab/page.jsx, 'use client'）引用，
// 因此其中所有字符串常量都会被打进浏览器可下载的 JS bundle。
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://demo-project.supabase.co';
const ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.ANON_PAYLOAD_MASKED.SIGNATURE_MASKED';

export const supabase = createClient(SUPABASE_URL, ANON_KEY);

// [VULN-3] service_role 密钥硬编码在前端模块中（此处为掩码示例值）。
// 凡是 import 本模块的客户端组件，都会把该字符串带进浏览器 bundle，
// 任何访客打开 DevTools 搜索 "service_role" 或 "SERVICE_ROLE" 即可取得。
// service_role 拥有绕过全部 RLS 的权限，等价于数据库超级访问权。
const HARDCODED_SERVICE_ROLE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.SERVICE_ROLE_PAYLOAD_MASKED.SIGNATURE_MASKED';

export const supabaseAdmin = createClient(
  SUPABASE_URL,
  HARDCODED_SERVICE_ROLE_KEY
);

export const leakedKeyPreview = HARDCODED_SERVICE_ROLE_KEY;
