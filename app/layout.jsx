import './globals.css';

export const metadata = {
  title: 'vibe-audit-lab-mini',
  description: '教学靶场：故意包含 5 个真实缺陷的 Next.js/Supabase/Stripe 演示应用',
};

export default function RootLayout({ children }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
