import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // السماح لعمليات Habibi-TTS CUDA (تأخذ ~45 ثانية) بدون timeout عند 30 ثانية
    proxyTimeout: 180_000,
  },
  webpack(config) {
    // توحيد نسخة remotion من مخزن الـ Monorepo الموحّد (node_modules/.bun)
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      remotion: path.resolve(__dirname, 'node_modules/remotion'),
    };
    return config;
  },
  async rewrites() {
    const backend = 'http://127.0.0.1:4001';
    return [
      // خط الإنتاج الكامل عبر بروكسي محلي — لا CORS ولا منافذ مكشوفة
      { source: '/api/backend/:path*', destination: `${backend}/api/:path*` },
      // أصول المحرك العامة (الشعار/الصوت/الصور) — staticFile('x') في المعاينة
      { source: '/public/:path*', destination: `${backend}/studio-assets/:path*` },
      { source: '/studio-assets/:path*', destination: `${backend}/studio-assets/:path*` },
      // مخرجات خط الإنتاج ومكتبة التسويق — كما تعيدها الـ API حرفياً
      { source: '/api/outputs/:path*', destination: `${backend}/api/outputs/:path*` },
      { source: '/api/marketing/:path*', destination: `${backend}/api/marketing/:path*` },
      // لوجو البراند الحقيقي من مصنع الدروس (توافق خلفي مع أي مستند قديم)
      { source: '/api/lessons/:path*', destination: `${backend}/api/lessons/:path*` },
      // شعار المحرك الافتراضي داخل GenericAdReel (staticFile → /logo-square.png)
      { source: '/logo-square.png', destination: `${backend}/studio-assets/logo-square.png` },
    ];
  },
};

export default nextConfig;
