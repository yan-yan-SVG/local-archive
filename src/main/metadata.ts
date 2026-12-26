/**
 * 链接元信息抓取：在主进程用 Node 原生 https/http 请求抓取 HTML，
 * 解析 <title>、og:title、meta description。不引入额外依赖，离线环境安全降级。
 */
import http from 'node:http';
import https from 'node:https';
import { URL } from 'node:url';
import type { FetchedMeta } from '../shared/types';
import { BRAND } from '../shared/brand';

const UA =
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 ${BRAND.executableName}/${BRAND.version}`;

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

function pick(html: string, patterns: RegExp[]): string {
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1] && m[1].trim()) return decodeEntities(m[1]);
  }
  return '';
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function fetchRaw(target: string, timeout: number): Promise<{ body: string; finalUrl: string }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fn();
    };

    const request = (urlStr: string, redirects: number) => {
      let parsed: URL;
      try {
        parsed = new URL(urlStr);
      } catch (e) {
        done(() => reject(new Error('URL 格式不正确')));
        return;
      }
      const mod = parsed.protocol === 'http:' ? http : https;
      const req = mod.request(
        {
          protocol: parsed.protocol,
          hostname: parsed.hostname,
          port: parsed.port || (parsed.protocol === 'http:' ? 80 : 443),
          path: parsed.pathname + parsed.search,
          method: 'GET',
          headers: {
            'User-Agent': UA,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          },
          timeout,
        },
        (res) => {
          const status = res.statusCode || 0;
          if (status >= 300 && status < 400 && res.headers.location && redirects < 5) {
            res.resume();
            const next = new URL(res.headers.location, parsed).toString();
            request(next, redirects + 1);
            return;
          }
          if (status >= 400) {
            res.resume();
            done(() => reject(new Error(`HTTP ${status}`)));
            return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          res.on('data', (c: Buffer) => {
            size += c.length;
            if (size > 2 * 1024 * 1024) {
              req.destroy();
              return;
            }
            chunks.push(c);
          });
          res.on('end', () => {
            const ct = String(res.headers['content-type'] || '');
            const buf = Buffer.concat(chunks);
            const body = /charset|utf-?8|text\/html|application\/xhtml/i.test(ct)
              ? buf.toString('utf-8')
              : decodeCharset(buf, ct);
            done(() => resolve({ body, finalUrl: parsed.toString() }));
          });
          res.on('error', (e) => done(() => reject(e)));
        },
      );
      req.on('timeout', () => {
        req.destroy();
        done(() => reject(new Error('请求超时')));
      });
      req.on('error', (e) => done(() => reject(e)));
      req.end();
    };

    request(target, 0);
  });
}

function decodeCharset(buf: Buffer, contentType: string): string {
  const m = contentType.match(/charset=([\w-]+)/i);
  const cs = (m?.[1] || 'utf-8').toLowerCase();
  if (cs === 'utf-8' || cs === 'utf8') return buf.toString('utf-8');
  if (cs === 'gbk' || cs === 'gb2312' || cs === 'gb18030') {
    try {
      return new TextDecoder('gbk').decode(buf);
    } catch {
      return buf.toString('utf-8');
    }
  }
  return buf.toString('utf-8');
}

export async function fetchMeta(rawUrl: string, timeout = 8000): Promise<FetchedMeta> {
  const url = normalizeUrl(rawUrl);
  const base: FetchedMeta = { url, title: '', ok: false };
  if (!url) {
    return { ...base, error: '不是有效的链接地址' };
  }
  try {
    const { body, finalUrl } = await fetchRaw(url, timeout);
    const title = pick(body, [
      /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i,
      /<meta[^>]+name=["']title["'][^>]+content=["']([^"']+)["']/i,
      /<title[^>]*>([\s\S]{1,300}?)<\/title>/i,
    ]);
    const description = pick(body, [
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i,
      /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i,
      /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i,
    ]);
    const siteName =
      pick(body, [
        /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i,
      ]) || hostOf(finalUrl);
    return {
      url: finalUrl,
      title,
      description,
      siteName,
      ok: true,
    };
  } catch (err) {
    return { ...base, title: '', siteName: hostOf(url), error: (err as Error).message };
  }
}

/** 补全协议头；纯路径/非 http 链接返回空串 */
export function normalizeUrl(input: string): string {
  const s = (input || '').trim();
  if (!s) return '';
  if (/^(https?):\/\//i.test(s)) return s;
  if (/^(ftp|magnet|mailto|tel|thunder|ed2k):/i.test(s)) return s;
  // 形如 example.com/xxx 或 中文标题后面跟着的裸域名
  if (/^[\w-]+(\.[\w-]+)+(\/|$|\?|:)/.test(s) && !s.includes(' ')) return `https://${s}`;
  return '';
}

/** 判断是否是「可抓取的网页链接」 */
export function isFetchableUrl(input: string): boolean {
  return /^https?:\/\//i.test((input || '').trim());
}
