// @ts-check
/**
 * 等待结果或超时，结束后清理定时器。
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @param {() => void} [onTimeout]
 */
export function withTimeout(promise, ms, onTimeout) {
  let timer;
  const timeout = /** @type {Promise<never>} */ (new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('timeout'));
      onTimeout?.();
    }, ms);
  }));
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * HTTP 请求超时时同时取消底层传输。
 * @param {string} resource
 * @param {RequestInit | undefined} options
 * @param {number} ms
 */
export function fetchWithTimeout(resource, options, ms) {
  const controller = new AbortController();
  const request = fetch(resource, { ...options, signal: controller.signal });
  return withTimeout(request, ms, () => controller.abort());
}
