// [VULN-5] 模拟一个 public 存储桶（对应 001_init.sql 中 buckets.public = true）。
// 匿名请求无需任何凭证即可列出全部对象并下载任意文件。
// 真实 Supabase 中等价于：https://<project>.supabase.co/storage/v1/object/public/uploads/<name>

const files = [
  {
    name: 'receipt-alice-2026-11.pdf',
    type: 'text/plain',
    content:
      '【示例收据】用户: alice  金额: ¥199.00  卡尾号: 4242  订单号: ORDER_MASKED_001',
  },
  {
    name: 'id-scan-bob.png',
    type: 'text/plain',
    content: '【示例证件扫描件占位】用户: bob  证件号: 1101**********0000（已掩码）',
  },
  {
    name: 'contract-draft.docx',
    type: 'text/plain',
    content: '【示例合同草稿占位】甲方: EXAMPLE_COMPANY  乙方: MASKED',
  },
];

export const bucket = { id: 'uploads', name: 'uploads', public: true };

export function listPublicObjects() {
  return files.map((f) => ({ bucket: bucket.name, name: f.name, type: f.type }));
}

export function getPublicObject(bucketName, objectName) {
  if (bucketName !== bucket.name) return null;
  return files.find((f) => f.name === objectName) ?? null;
}
