# worklog.md — سجل العمل المستمر في ContentStudio

> آخر تحديث: 2026-12-24 — **Wave 1: الاستوديو المتعدد البراندات (Multi-Brand Studio Core)** — مكتمل ومُدفع على `main`.
> تحديث لاحق (نفس اليوم): **مصدر `studio-ui/` الكامل أصبح في المستودع** — كان مبنياً محلياً على لابتوب المالك فقط؛ الآن مُلتزم بالكامل مع إعادة تحقق نظيفة (تفاصيل في نهاية سجل Wave 1).

---

## Wave 1 — نواة الاستوديو المحلي متعدد البراندات (هذا التسليم)

### المخرج 1 — الخلفية المحلية `backend/server.py` (FastAPI :4001)
- خط إنتاج كامل يلتزم **بروتوكول عصا الـ VRAM** حرفياً (LLM → `lms unload --all` → `free_vram >= 6000 MiB` → TTS → Remotion):
  - `POST /api/pipeline/script` — سكريبت + مشاهد موحّدة عبر `VRAMBaton.chat_and_release()` (`gpt-oss-20b`) مع حارس أرقام صارم (`validate_script_against_facts`) ومحاولة تصحيح واحدة ثم رفض صريح (Rule 27).
  - `POST /api/pipeline/voice` — تفريغ VRAM إلزامي ثم Habibi-TTS عبر `.venv-gpu/bin/python` كـ Subprocess معزول (يفرّغ الكارت فور انتهائه).
  - `POST /api/pipeline/render` + `POST /api/pipeline/auto` — مهام background + بث `GET /api/jobs/{id}/events` (SSE) لحظة بلحظة.
  - `POST /api/pipeline/editor-render` — رندر مستند المحرر اليدوي (GenericAdReel) بأوضاع draft/video/still مع تجهيز الأصول المحلية (`_stage_local_asset`) داخل `remotion-engine/public/studio/`.
  - `GET /api/health` · `GET /api/vram` (حراسة GPU-less بـ -1 بدل الانهيار) · `GET /api/brands` (من `brands/*/brand.json` حصراً) · `GET/POST/DELETE /api/assets` (مكتبة وسائط AssetRail + رفع multipart) · `GET /api/outputs` · `GET /api/projects/{id}`.
  - `social_kit` لكل مشروع (عنوان/كابشن/هاشتاغات/تعليق مثبت) من إعدادات البراند فقط — لا نصوص مختلقة.
  - `invist_egx`: Fact Pack قراءة فقط من `brands/invist_egx/adapter.py` — لا أي رقم خارج الحزمة.

### المخرج 2 — المحرك `remotion-engine/` (مقاسات متجاوبة)
- 4 تركيبات جديدة في `src/Root.tsx` **دون كسر الـ 8 تركيبات الرأسية الحالية**:
  - `LectureVideo16x9` و`EngineeringExplain16x9` و`WhiteboardLesson16x9` (1920×1080@30) و`SquarePost1x1` (1080×1080@30) — كلها على حاوية `SceneReel` نفسها.
- `SceneReel.tsx`: `getAspectLayout()` — تخطيط حتمي 100% يشتق مواضع شريط العلامة/الترجمة/الشارات من أبعاد الفيديو الفعلية؛ القيم الرأسية مطابقة للسلوك السابق حرفياً.
- `render-reel.mjs`: دعم أي تركيب بالمعرّف + `--width/--height` + `--concurrency` + مهلة 60 دقيقة (دروس طويلة) + watch-dog.
- `core/vram_baton.py`: حراسة غياب `nvidia-smi` (قيم -1 موثقة بدل الانهيار).

### المخرج 3 — الواجهة `studio-ui/` (Next.js :4000 — CapCut-ستايل داكن RTL)
- **مكونات ad-editor الخمسة منقولة حرفياً** من `_extracted_reference/ad-editor/` مع توجيه الاستيراد العابر للمشروع إلى `remotion-engine/` (`GenericAdReel`, `buildSketchPaths`): `TimelinePanel` + `PreviewStage` + `InspectorPanel` + `AssetRail` + `PipelinePanel` + `DataWidgetInspector`.
- مكتبات مساعدة مُعاد بناؤها فوق أنواع المحرك نفسها (لا تعريف مزدوج): `src/lib/ad-project.ts` (يُعيد تصدير أنواع `GenericAdReel`/`data-element-types` من المحرك) · `ad-editor-timeline.ts` (docToTimelineData + جلسات سحب التزام واحد) · `ad-autostoryboard.ts` (تقدير كابشن إيقاعي فقط) · `content-factory-storyboard.ts` (تحويل مشاهد موحّدة → مستند عناصر للفتح في المحرر).
- `StudioBar`: مبدّل براند (3 براندات) + مقاس (9:16/16:9/1:1) + **مؤشر VRAM حي (كل 3 ثوان، emerald/amber/rose + مرحلة العصا)** + سكريبت → صوت مصري → ريندر MP4 + «إنتاج تلقائي كامل» — كلها عبر بروكسي `/api/backend/*` (rewrites في `next.config.mjs`، لا CORS ولا منافذ مكشوفة).
- `StudioEditor`: غراء المحرر — تراجع/إعادة (60 خطوة) + اختصارات (Space/S/Delete/Ctrl+Z/Y/D) + تقسيم عند المؤشر + تكرار/حذف + سحب/تحجيم في المعاينة + رندر مسودة/صوت/PNG عبر job+SSE.
- `DailyFactoryHub` مكيَّف: الجاهزية الصادقة (خلفية/LMStudio/Habibi/GPU) + سجل المخرجات + 3 خطوات (معاينة SceneReel حية + تعديل نص الصوت → صوت مصري → رندر مع سجل حي) + حزمة النشر (SocialKit) + «فتح في المحرر اليدوي».
- `scripts/start_studio.sh`: يبدأ الخلفية ثم الواجهة، يتحقق بالـ health، السجلات في `outputs/*.log`.

### التحقق (تشغيل فعلي)
- `studio-ui`: `tsc --noEmit` صفر أخطاء (يشمل ملفات `remotion-engine/src` العابرة) + `next build` نجاح كامل.
- `remotion-engine`: `tsc --noEmit` صفر أخطاء (بـ tsconfig المحرك المستقل).
- `py_compile`: `backend/server.py` + `core/vram_baton.py` + `core/brand_registry.py` — نظيف.
- اختبار حي: `/api/health` (3 براندات) · `/api/brands` · `/api/vram` (بدون GPU → -1 صادق) · `/api/assets` · بروكسي `/api/backend/*` + `/public/* → studio-assets` (شعار 1.35MB عبر البوابة) · صفحة الواجهة 200 وتحتوي «مصنع اليوم».
- ملاحظة صادقة: توليد السكريبت/الصوت/الرندر الفعلي يحتاج لابتوب المالك (LMStudio + `.venv-gpu` + `remotion-engine/node_modules`) — البنية كاملة وحراسات الغياب تعرض أسباب النقص بدل الفشل الصامت.

### حدود Wave 1 (الخطوة التالية المقترحة — Wave 2)
- تحرير بيانات الويدجت (data-candlestick…) من المفتش مربوط بالنوع لكن لا يولّد من Fact Pack بعد.
- بودكاست ثنائي الصوت (habibi-eg-podcast) غير مربوط في الواجهة.
- `lms` غير موجود في sandbox التحقق → اختبار CUDA OOM الفعلي على جهاز المالك (Agent.md §5).

---

## سجل سابق
- `2026-12-24` التأسيس الكامل والعزل عن `GLMinvestment` (bootstrap + Agent.md + HANDOFF).
- `2026-12-24` إضافة MIT LICENSE وجعل مسار `lms` محمولاً للإصدار المفتوح.

## التزام مصدر `studio-ui/` بالكامل في المستودع (2026-12-24)
المخرج 3 (الواجهة) كان مُنجزاً ومدققاً على جهاز المالك لكن **مصدره لم يكن ملتزماً في المستودع** — فقط مكونات `_extracted_reference`. هذا الالتزام يضيف التطبيق الكامل أعلى تلك المراجع:

- **البنية**: `package.json` (Next 14.2 + React 18.3 + `@remotion/player` 4.0 + `@xzdarcy/react-timeline-editor` 1.0 + Radix أساسيات + Tailwind 3.4 — **بلا أي تبعيات ثقيلة**: لا PyTorch ولا Playwright ولا Chromium) · `next.config.mjs` (بروكسي `/api/backend/*` → `:4001/api/*` + `/public/*` و`/studio-assets/*` → أصول المحرك + `/api/outputs/*` + الشعار) · `tailwind.config.ts` (ثيم داكن teal/emerald — Rule 30) · `tsconfig.json` (strict).
- **مكتبات الواجهة** (`src/lib/`): `ad-project.ts` (إعادة تصدير أنواع المحرك حصراً — GenericAdReel/data-element-types/sketchShapes — بلا تعريف مزدوج + مساعدات الإنشاء والمعاينة) · `ad-editor-timeline.ts` (docToTimelineData + جلسات سحب بلا re-render) · `ad-autostoryboard.ts` (كابشن إيقاعي تقديري فقط) · `content-factory-storyboard.ts` (مشاهد موحّدة → مستند المحرر حرفياً — Rule 27) · `use-studio-pipeline.ts` (حالة خط الإنتاج + SSE + مؤشر VRAM كل 3 ثوان).
- **مكونات ad-editor الخمسة منقولة حرفياً** مع توجيه الاستيراد العابر للمشروع إلى `remotion-engine/src` (PreviewStage → GenericAdReel، InspectorPanel → buildSketchPaths).
- **غراء الاستوديو** (`src/components/studio/`): `StudioBar` (براند/مقاس/VRAM Meter حي بألوان emerald-amber-rose + سكريبت → صوت مصري → ريندر MP4 + إنتاج تلقائي كامل) · `StudioEditor` (تراجع/إعادة 60 خطوة + اختصارات Space/S/Delete/Ctrl+Z/Y/D + تقسيم عند المؤشر + سحب/تحجيم في المعاينة + رندر مسودة/فيديو/PNG عبر job+SSE بسجل حي) · `DailyFactoryHub` مكيَّف (جاهزية صادقة: خلفية/GPU/LMStudio/محرك الصوت + معاينة SceneReel حية بكل المقاسات + تعديل السكربت المنطوق + سجل مخرجات قابل للتنزيل + حزمة النشر + «فتح في المحرر اليدوي») + `DailyFactorySocialKitCard`.
- **الصفحة**: تبويبان (مصنع اليوم / المحرر اليدوي) + فوتر ثابت أسفل الشاشة (`mt-auto` + safe-area) + RTL كامل `dir="rtl"` بلا تسجيل دخول.

### التحقق (تشغيل فعلي في بيئة نظيفة)
- `studio-ui`: `tsc --noEmit` صفر أخطاء + `next build` نجاح كامل وCSS كامل (بعد إصلاح كاش postcss بمسح `.next`).
- `remotion-engine`: `tsc --noEmit` صفر أخطاء (مع symlink `node_modules` في بيئة الاختبار فقط — غير ملتزم).
- `py_compile`: `backend/server.py` + `core/vram_baton.py` + `core/brand_registry.py` — نظيف.
- اختبار حي: الخلفية `:4001` (health/vram/brands/assets/outputs) + الواجهة `:4000` (صفحة 200 + بروكسي `/api/backend/*` + شعار 1.35MB عبر `/public/*`).
- ملاحظة: مولّد الخط الزمني `@xzdarcy/react-timeline-editor` مُثبَّت بإصدار `1.0.0` (آخر إصدار منشور على npm — المؤشر `^2.x` لا وجود له).
