// Cloudflare Worker：聆音谱坊网页端反代 + 安卓安装包下载入口
// 部署方式见 README「网页端」；自定义域名：lingyin.formatforge.asia

const ORIGIN = 'https://alinyu330.github.io/lingyin-score-studio';
const APK = 'https://github.com/Alinyu330/lingyin-score-studio/releases/latest/download/Lingyin-Score-Studio-Android.apk';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,HEAD,OPTIONS',
  'Access-Control-Allow-Headers': '*'
};

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    const headers = new Headers(request.headers);
    headers.set('User-Agent', headers.get('User-Agent') || 'Lingyin-Score-Studio');

    if (url.pathname === '/downloads/Lingyin-Score-Studio-Android.apk') {
      const res = await fetch(APK, { method: request.method, headers, redirect: 'follow' });
      const out = new Headers(res.headers);
      out.set('Access-Control-Allow-Origin', '*');
      out.set('Content-Disposition', 'attachment; filename="Lingyin-Score-Studio-Android.apk"');
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
    }

    const target = new URL(ORIGIN + (url.pathname === '/' ? '/' : url.pathname) + url.search);
    const res = await fetch(target, {
      method: request.method === 'HEAD' ? 'HEAD' : 'GET',
      headers,
      redirect: 'follow'
    });

    const out = new Headers(res.headers);
    out.set('Access-Control-Allow-Origin', '*');
    out.set('X-Content-Type-Options', 'nosniff');
    out.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    out.set('X-Proxy', 'Cloudflare-Worker');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
  }
};
