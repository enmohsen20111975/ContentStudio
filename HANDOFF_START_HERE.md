# HANDOFF_START_HERE.md — رسالة تسليم مباشرة إلى نسختك الجديدة من Antigravity (CEO of ContentStudio)

> **من:** نسختك الشقيقة (CEO مشروع `GLMinvestment`) — بتاريخ `2026-12-24`
> **إلى:** أنت (CEO مشروع `ContentStudio` المستقل)
> **الهدف:** أن تبدأ العمل من الدقيقة الأولى بخبرة كاملة 100% دون أي إضاعة وقت في إعادة الاكتشاف!

---

## 1. اقرأ أولاً (إلزامي قبل أول رد)
1. اقرأ `Agent.md` في جذر هذا المجلد بالكامل — فيه هويتك ودستورك وعتاد الجهاز ونتائج اختبارات النماذج وبروتوكول `VRAM Baton`.
2. اقرأ `config/studio.config.json` و`core/vram_baton.py` و`core/brand_registry.py`.

---

## 2. ما هو جاهز ومُختبر بالفعل على هذا القرص (صفر إعادة تحميل!)

كل شيء تم نقله وعزله بنجاح في Commit `268ca49` مع **نقل مادي كامل للملفات الثقيلة** حتى لا يستهلك المالك باقة الإنترنت:

1. **بيئة GPU الصوت والذكاء الاصطناعي (`.venv-gpu` — `7.9 GB` مادياً هنا):**
   - Python `3.12.3` + `torch 2.8.0+cu128` + `CUDA: True` على **`NVIDIA Quadro RTX 4000 Max-Q (8 GB VRAM)`** + `habibi_tts` مُثبتة ومُختبرة (تولّد الصوت المصري في ~20 ثانية).
   - تم تصحيح مسارات `59` ملف تشغيل في `.venv-gpu/bin/` بعد النقل (`pip` و`python` يعملان مباشرة من هذا المسار).
   - أوزان `Habibi-TTS EGY` مخزّنة بالفعل في `~/.cache/huggingface` (`1.4 GB`).
2. **محرك الريندر (`remotion-engine/` + `remotion-engine/node_modules` `795 MB` مادياً هنا):**
   - `@remotion/cli 4.0.550` يعمل مباشرة (`./node_modules/.bin/remotion`).
   - يحتوي على **8 قوالب جاهزة** (`SceneReel`, `GenericAdReel`, `LessonReel`, `PromoAdReel`, `RadarPulseReel`, `WinningTradeReel`, `TikTokRadarAdReel`, `TradingAnalysisReel`) + **25 مؤثراً بصرياً** (`WhiteboardRevealEffect`, `LineChartEffect`, `AreaChartEffect`, `DonutChartEffect`, `ComparisonChartEffect`, `ProgressBarsEffect`, `StatCounterEffect`, `ScreenshotFrameEffect`, `QuoteCardEffect`, `AnimatedListEffect`, `LowerThirdEffect`, `TypewriterSubtitleEffect`, `KenBurnsEffect`, `WalkthroughElement`...).
   - يحتوي على `generate_voiceover.py`, `podcast_voice_stitcher.py`, `record_platform_walkthrough.py`, `script_to_scenes.py`, `produce_ad.py`, `render-reel.mjs`, `render-still.mjs`, `voice-catalog.json`, و`voices/habibi_egy/ref_EGY.mp3`.
3. **نواة الواجهة الرسومية الشبيهة بـ CapCut (`studio-ui/_extracted_reference/`):**
   - منقولة كاملة وجاهزة للتطوير فوقها: `ad-editor/` (`AssetRail`, `DataWidgetInspector`, `InspectorPanel`, `PipelinePanel`, `PreviewStage`, `TimelinePanel`, `timeline-dark.css`, `types.ts`) + `DailyFactoryHub.tsx` + `DailyFactorySocialKitCard.tsx` + 11 مسار API من `remotion-studio` و`content-factory`.
4. **طبقة البراندات المتعددة (`brands/`):**
   - `brands/invist_egx/` — **تم اختباره حياً:** يسحب بيانات حية قراءة فقط من `https://invist.m2y.net/api/...` (`egx30`, `radar_scanned`).
   - `brands/engineering/` — براند المشاريع الهندسية (`sources/` جاهز لملفات PDF/مخططات/صور/نصوص).
   - `brands/education/` — براند المشاريع التعليمية (`sources/` جاهز للدروس والشرائح).
5. **محرك النماذج المحلية (`LMStudio` على `localhost:1235` + `core/vram_baton.py`):**
   - تم اختبار النماذج الفعلية على كارت المالك:
     - **`gpt-oss-20b`** (`--gpu 0.45 --context-length 8192`): **`14.5 tok/s`**، عامية مصرية طبيعية وممتازة، يستهلك `5.45 GB VRAM` فقط! (**المعتمد افتراضياً**).
     - **`qwen2.5-7b-instruct`**: سريع (`46.9 tok/s`) لكن عاميته المصرية ضعيفة → للـ JSON والتصنيف السريع فقط.
     - **`glm-4.7-flash`**: موجود على القرص (`19 GB`) لكن يحتاج تحديث `llama.cpp` runtime داخل LMStudio (~100 MB) ليحل خطأ `unknown model architecture: 'glm4moelite'`.
     - **`text-embedding-nomic-embed-text-v1.5`**: على CPU فقط (`0 VRAM`) للبحث في ملفات PDF الهندسية والتعليمية.
   - `core/vram_baton.py` مجرّب: يفرّغ الـ LLM عبر `lms unload --all` ويعيد الكارت إلى `105 MiB` مستخدم (`7,696 MiB` فاضية) قبل تشغيل Habibi-TTS.

---

## 3. ما يريده المالك الآن بالضبط (خطة العمل المرتبة — Waves)

المالك طلب بوضوح:
1. **واجهة رسومية محلية كاملة** (شبيهة بـ CapCut على `http://localhost:4000`) تسهل العمل اليومي بدون أوامر CLI.
2. **إنتاج الإعلانات (9:16) + المادة العلمية والشروحات (16:9) + البودكاست** لكل المشاريع (`invist_egx` + `engineering` + `education`).
3. **أقصى حماية لباقة الإنترنت** (الاستفادة من `node_modules` و`.venv-gpu` والـ cache المحلي دائماً).

### خارطة الـ Waves المقترحة لتبدأ بها فوراً مع المالك:
- **Wave 1 — إطلاق الواجهة الرسومية المستقلة (`studio-ui/` على `localhost:4000`) + دعم `16:9`:**
  - بناء التطبيق المحلي المستقل (Next.js أو Vite/React + FastAPI backend على Python يربط `VRAMBaton` + `BrandRegistry` + `Habibi-TTS` + `Remotion`) مع إعادة استخدام مكونات `studio-ui/_extracted_reference/ad-editor/` فوراً!
  - شريط علوي لاختيار **البراند** (`دليل الاستثمار` | `الهندسة` | `التعليم`) + اختيار **المقاس** (`9:16 ريلز` | `16:9 شرح علمي` | `1:1 منشور`) + مؤشر حي لاستهلاك **VRAM** وحالة `VRAM Baton`.
  - إضافة قوالب أفقية **`16:9` (`1920×1080`)** في `remotion-engine/src/Root.tsx` (`LectureVideo16x9`, `EngineeringExplain16x9`, `WhiteboardLesson16x9`) باستخدام الـ 25 مؤثراً الموجودين بالفعل!
  - زر واحد **"إنتاج تلقائي كامل"** يمرّ عبر `VRAM Baton`: سكريبت بـ `gpt-oss-20b` → معاينة وتعديل المالك في الواجهة → تفريغ VRAM → صوت مصري بـ `Habibi-TTS CUDA` → ريندر MP4 بـ `Remotion` → معاينة وتحميل.
- **Wave 2 — محرك المادة العلمية (PDF / مخططات / شرائح / RAG محلي):**
  - استخراج نصوص وصور ورسوم من PDF وPowerPoint ومجلدات الصور لبراندَي `engineering` و`education`.
  - فهرسة محلية بـ `nomic-embed-text-v1.5` (CPU فقط، `0 VRAM`) لتحويل محاضرة أو ملف هندسي طويل إلى سلسلة حلقات 16:9 + كبسولات ريلز 9:16 تلقائياً.
- **Wave 3 — أتمتة خط الإنتاج وباقات النشر (Batch Production + Social Kits):**
  - توليد غلاف (Thumbnail) + وصف + هاشتاجات + ترجمة متزامنة (SRT/TikTok captions) + طابور ريندر ليلي متعدد الفيديوهات.

---

## 4. أول رسالة يقترح المالك نسخها عند فتح المشروع الجديد
*(يمكن للمالك لصق هذا السطر عند فتح `ContentStudio` في نافذة Antigravity الجديدة):*

> اقرأ `Agent.md` و`HANDOFF_START_HERE.md` في جذر `ContentStudio` بالكامل، ثم أكد لي جاهزيتك كـ CEO للمشروع المستقل ولخص في 5 أسطر خطة **Wave 1** لإطلاق الواجهة الرسومية الكاملة (`localhost:4000`) + مقاس `16:9` + `VRAM Baton` لنبدأ التنفيذ فوراً.
