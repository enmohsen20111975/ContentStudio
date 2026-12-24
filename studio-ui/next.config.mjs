/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    const backend = 'http://127.0.0.1:4001';
    return [
      // خط الإنتاج الكامل عبر بروكسي محلي — لا CORS ولا منافذ مكشوفة
      { source: '/api/backend/:path*', destination: `${backend}/api/:path*` },
      // أصول المحرك العامة (الشعار/الصوت/الصور) — staticFile('x') في المعاينة
      { source: '/public/:path*', destination: `${backend}/studio-assets/:path*` },
      { source: '/studio-assets/:path*', destination: `${backend}/studio-assets/:path*` },
      // مخرجات خط الإنتاج (صوت/فيديو/صور PNG) — كما تعيدها الـ API حرفياً
      { source: '/api/outputs/:path*', destination: `${backend}/api/outputs/:path*` },
      // شعار المحرك الافتراضي داخل GenericAdReel (staticFile → /logo-square.png)
      { source: '/logo-square.png', destination: `${backend}/studio-assets/logo-square.png` },
    ];
  },
};

export default nextConfig;
