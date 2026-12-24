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

## البنية المعمارية
```text
ContentStudio/
├── config/studio.config.json   # إعدادات LMStudio والـ GPU وبيئة الصوت
├── core/
│   ├── vram_baton.py           # منسّق VRAM التسلسلي (LLM → Unload → Habibi-TTS → Remotion)
│   ├── brand_registry.py       # محمّل البراندات والـ Adapters
│   └── content_factory/        # محرك كتابة السكريبتات والـ Fact Packs المنقول
├── brands/                     # Brand Adapters المعزولة لكل مشروع
├── remotion-engine/            # محرك الريندر (8 قوالب + 25 مؤثراً بصرياً + Habibi-TTS)
├── studio-ui/                  # الواجهة الرسومية الكاملة (localhost:4000)
├── .venv-gpu -> ...            # رابط مباشر لبيئة CUDA الجاهزة (صفر إعادة تحميل)
└── outputs/<brand>/<date>/     # المخرجات الجاهزة للنشر
```

## بروتوكول الـ VRAM (RTX 4000 8 GB + 23 GB Free RAM)
- **النموذج الافتراضي المختبر:** `gpt-oss-20b` (`--gpu 0.45 --context-length 8192` → `14.5 tok/s`, عامية مصرية ممتازة).
- **النموذج البديل بعد تحديث llama.cpp في LMStudio:** `glm-4.7-flash`.
- **نموذج RAG للـ PDF (CPU فقط):** `text-embedding-nomic-embed-text-v1.5`.
- **قاعدة منع OOM:** لا يعمل LLM وHabibi-TTS وRemotion معاً أبداً — `vram_baton.py` يفرّغ الـ VRAM تلقائياً بين المراحل.
