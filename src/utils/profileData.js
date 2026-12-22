// @ts-check

/** @param {string} raw 持久化的个人资料，保留旧版本的扩展字段。 */
export function parseProfile(raw) {
  try {
    const value = JSON.parse(raw);
    if (value && typeof value === 'object' && !Array.isArray(value) &&
        (value.nickname === undefined || typeof value.nickname === 'string')) return value;
  } catch { /* 无效 JSON 与无效字段同样处理 */ }
  return null;
}
