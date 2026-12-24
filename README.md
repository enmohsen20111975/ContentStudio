# ContentStudio — Multi-Brand Local AI Content & Ads Engine

مشروع مستقل تماماً يعمل **100% محلياً على اللابتوب** (لا يُنشر على الـ VPS) لإنتاج:
- إعلانات ريلز عمودية **9:16** (`1080×1920`)
- فيديوهات شرح ومادة علمية أفقية **16:9** (`1920×1080`)
- بودكاست صوتي ثنائي + تعليق صوتي بالعامية المصرية (`Habibi-TTS EGY CUDA`)
- صور وكاروسيل + Walkthrough مسجّل

## البراندات المدعومة (`brands/`)
1. `invist_egx` — منصة دليل الاستثمار (`https://invist.m2y.net` — اتصال قراءة فقط بالـ API).
2. `engineering` — المشاريع الهندسية (ملفات PDF / مخططات / صور / نصوص محلية).
3. `education` — المشاريع التعليمية (دروس / شرائح / Whiteboard / أسئلة).

## البنية المعمارية الموحّدة (Unified Monorepo)
```text
ContentStudio/
├── package.json                # جذر Workspace موحّد (node_modules واحد للـ UI والمحرك)
├── config/studio.config.json   # إعدادات LMStudio والـ GPU وبيئة الصوت
├── backend/server.py           # العقل المنسّق (FastAPI :4001) + SSE + API
├── core/
│   ├── vram_baton.py           # منسّق VRAM التسلسلي (LLM → Unload → Habibi-TTS → Remotion)
│   ├── brand_registry.py       # محمّل البراندات والـ Adapters
│   └── content_factory/        # محرك كتابة السكريبتات وحارس الأرقام
├── brands/                     # Brand Adapters المعزولة لكل مشروع
├── remotion-engine/            # محرك الريندر (12 تركيبة 9:16 و16:9 و1:1 + 25 مؤثراً)
├── studio-ui/                  # الواجهة الرسومية الكاملة (Next.js :4000 — CapCut-ستايل)
├── scripts/start_studio.sh     # تشغيل الاستوديو كاملاً بأمر واحد
├── .venv-gpu/                  # بيئة Python CUDA + PyTorch + Habibi-TTS (محلية)
└── outputs/<brand>/<date>/     # المخرجات الجاهزة للنشر
```

## التشغيل السريع
```bash
bun install        # تثبيت تبعيات الـ Monorepo في جذر واحد فقط
bun run dev        # تشغيل الخلفية (:4001) + الواجهة (http://localhost:4000)
bun run check:all  # فحص Python + TypeScript للمحرك والواجهة معاً
bun run build      # بناء الواجهة للإنتاج
```

## بروتوكول الـ VRAM (RTX 4000 8 GB + 23 GB Free RAM)
- **النموذج الافتراضي المختبر:** `gpt-oss-20b` (`--gpu 0.45 --context-length 8192` → `14.5 tok/s`, عامية مصرية ممتازة).
- **النموذج البديل بعد تحديث llama.cpp في LMStudio:** `glm-4.7-flash`.
- **نموذج RAG للـ PDF (CPU فقط):** `text-embedding-nomic-embed-text-v1.5`.
- **قاعدة منع OOM:** لا يعمل LLM وHabibi-TTS وRemotion معاً أبداً — `vram_baton.py` يفرّغ الـ VRAM تلقائياً بين المراحل.
