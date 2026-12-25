# worklog.md — سجل العمل المستمر في ContentStudio

> آخر تحديث: 2026-12-25 — **Wave 2: الحصاد الشامل للمشاريع + التصوير الحي (Universal Project Harvester & Live Screen Capture)** — مكتمل ومُتحقَّق منه ومُدفَع على `main`.

---

## Wave 2 — محرك ربط وقراءة وتصوير كل المشاريع (هذا التسليم)

### المخرج 2.1 — سجل مصادر المشاريع `core/harvester/sources.py` + API
- CRUD كامل (`load/get/create/update/delete_sources`) على `config/project_sources.local.json` — يُنشأ فارغاً تلقائياً إن غاب، ومستبعد من Git (`.gitignore` يغطيه)، مع `config/project_sources.example.json` نظيف بـ 3 نماذج (`invist_egx`/`engineering`/`education`) بعناصر نائبة فقط (Rule 61 — لا مسارات شخصية).
- تحقق صارم: معرّف slug، `brand_id` من `brands/*/brand.json` حصراً، `workspace_path` أو `live_url` على الأقل، `capture_routes` ≤ 30 مساراً يبدأ بـ `/`، مقاس من `9:16|16:9|1:1`.
- **حارس SSRF من التصميم:** `live_url` — `http` للمضيف المحلي فقط، أي مضيف آخر يتطلب `https`، ممنوع `@`/مسافات/رموز تهريب؛ و`resolve_route_url` يحل كل مسار حصراً على أصل المصدر المسجّل ويرفض أي هروب. حارس مسارات اللقطات مستعار **كانونياً** من `remotion-engine/capture_screens.validate_capture_path` (Rule 28 — لا نسخة ثانية).

### المخرج 2.2 — الماسح + قارئ PDF + RAG + مستخرج الأفكار (`core/harvester/`)
- `scanner.py` — مسح قراءة فقط بحدود آمنة (تجاهل `.git`/`node_modules`/`.venv*`/`__pycache__`/`.next`/`dist`/`build`/ثنائي >10MB؛ عمق ≤ 6): مستندات مفتاحية (`README`/`worklog`/`CHANGELOG`/`docs/*.md`/`*.txt`) باقتطاع آمن، `git log -n 15` بخط `%h|%ad|%s` (تخطٍّ رشيق بلا `.git`)، صور `png/jpg/jpeg/webp` بأبعاد محلل رؤوس Python خالص، وPDF عبر `pdf_reader.py`.
- `pdf_reader.py` — PyMuPDF (`fitz`) ثم `pypdf` بسقوط رشيق: بلا مكتبات = رسالة عربية واضحة بأمر التثبيت — لا انهيار ولا نص مختلق (Rule 27).
- `rag_index.py` — تجزيء آمن بمراجع حقيقية + استرجاع بوضعين صادقين: `embeddings` عبر LMStudio (`text-embedding-nomic-embed-text-v1.5` — CPU-only، 0 VRAM) أو `bm25` حتمي Python خالص أوفلاين؛ الوضع يعاد بصدق في كل نتيجة.
- `story_miner.py` — 3–6 بطاقات `StoryIdea` (`title_ar`/`hook_ar`/`recommended_aspect`/`format_type`/`source_refs`/`suggested_assets`/`brief_ar`):
  - **AI Mode:** عبر `VRAMBaton.chat_and_release()` (`gpt-oss-20b`) مقيّد بقائمة مراجع المسح المسموحة حصراً — أي فكرة بلا مرجع حقيقي تُرفض.
  - **Instant Offline Mode (حتمي):** قواعد ثابتة فوق git commits + README + عناوين PDF + `live_url` — معلَّم `mode: "deterministic"`.
  - فشل LLM = سقوط رشيق للوضع الحتمي مع رسالة صادقة تشرح السبب.

### المخرج 2.3 — التصوير الحي `core/capture/live_capture.py`
- تعميم `remotion-engine/record_platform_walkthrough.py` لأي `ProjectSource` له `live_url`: تحقق الوصفة والمنفّذ العام `run_walkthrough(recipe, driver, out_dir)` مستعاران كانونياً منه (Rule 28) مع سائق جديد `LiveCaptureDriver` بنفس عقد السائق حرفياً — بمقاسات محاذاة الفيديو: `desktop 1920×1080` / `mobile 1080×1920`.
- **لقطات سريعة:** كل مسارات `capture_routes` → PNG عالية الدقة في `outputs/<brand>/captures/<source_id>/<timestamp>/` + `screenshots_manifest.json`.
- **جولة Screen-Studio:** `goto/click/scroll/wait` → إطارات PNG + `walkthrough_manifest.json` بإحداثيات النقر الفعلية (لـ Zoom-Follows-the-Click) + **فيديو شاشة اختياري** (`record_video=true` عبر `record_video_dir` → تحويل webm → `h264 yuv420p` MP4 عبر ffmpeg؛ بلا ffmpeg = يبقى webm برسالة صادقة).
- **فشل صريح (Rule 27):** غياب playwright / تطبيق غير متاح / عنصر مطلوب غير موجود = رسالة عربية واضحة قبل أي لقطة — التحقق SSRF لكل المسارات يجري **قبل إطلاق المتصفح**.

### المخرج 2.4 — موجّه الخلفية + تبويب الواجهة
- **فصل نظيف (SRP):** نواة المهام/SSE انتقلت إلى `backend/jobs.py` (`Job`/`JOBS`/`start_job`/`BatonState`/`BATON`/`job_events_stream`) — استيراد بلا دورية؛ `backend/server.py` انخفض من 1209 إلى 1085 سطراً وأضاف `app.include_router(projects_router)` فقط.
- `backend/routers/projects.py` تحت `/api/sources`: `GET/POST/PUT/DELETE` + `POST /{id}/scan` + `POST /{id}/mine-stories` (`use_llm` toggle) + `POST /{id}/import-asset` (نسخة قراءة فقط من صورة/صفحة PDF إلى `outputs/uploads` — حارس اجتياز مسارات: `..` ومخرجات الجذر مرفوضة) + `POST /{id}/capture` (مهمة خلفية + SSE عبر `/api/jobs/{id}/events`) + `GET /{id}/captures` + `POST /{id}/import-capture` (نسخة لقطة ملتقطة إلى مكتبة الأصول — مقيدة بجلسات هذا المصدر حصراً).
- **واجهة `studio-ui/`:** تبويب ثالث «مشاريعي والمصادر» في `page.tsx` (مصنع اليوم | مشاريعي والمصادر | المحرر اليدوي): `use-sources.ts` (عقود مطابقة للموجّه + تتبع SSE عبر `trackJob` المُصدَّرة — لا نسخة ثانية)، `ProjectSourcesHub.tsx` (بطاقات + نموذج إضافة/تعديل)، `SourceStoryPanel.tsx` (مسح + مفاتيح «ذكاء محلي gpt-oss-20b / سريع أوفلاين» + بطاقات أفكار بمراجعها الحقيقية + زر «حوّل لفيديو في مصنع اليوم» يعبّئ البراند/المقاس/الموضوع/الملخص ويستورد الأصول ويبدّل التبويب)، `SourceCapturePanel.tsx` (وضعا التصوير + المقاس + سجل SSE حي + معرض فوري + «إضافة لمكتبة الأصول»)، `SourceMediaGallery.tsx` (الصور المكتشفة بمقاساتها + استيراد بضغطة). `DailyFactoryHub` يعرض شريط «الأصول المرفقة» الصادق. ألوان emerald/teal/amber/rose على داكن RTL (بلا indigo/violet).
- `package.json`: `check:python` يغطي كل الملفات الجديدة + `test:wave2` — والنموذج الموثّق في `config/project_sources.example.json`.

### التحقق (تشغيل فعلي — بلا False Positives)
- `bun run check:all` = **0 أخطاء** (`py_compile` على 15 ملفاً Python شاملاً كل جديد + `tsc --noEmit` للمحرك والواجهة) · `bun run build` = **نجاح كامل** (337 kB، 4 صفحات).
- `bun run test:wave2` (`scripts/test_wave2_smoke.py`) = **17 تحقيقاً ناجحاً**:
  - CRUD كامل على سجل مؤقت؛ **مسح ContentStudio نفسه قراءة فقط بإثبات قاطع**: لقطة (حجم + mtime) لكل ملف قبل/بعد المسح متطابقة على مستوى المستودع كله؛ 6 مستندات + 13 إنجاز git + 4 صور حقيقية؛ 4 أفكار حتمية كل مراجعها موجودة حرفياً في المسح؛ 25 جزء RAG واسترجاع BM25 ناجح؛ حارس SSRF رفض 5 روابط + 5 مسارات + رفض مسار خبيث داخل التدفق الحقيقي قبل إطلاق المتصفح (صفر لقطات)؛ تحقق الوصفة الكانوني رفض نقرة بلا selector وجولة بلا goto؛ pdf_reader قرأ PDF حقيقياً عبر pymupdf؛ نموذج `example.json` يمر التحقق.
- **تصوير حي فعلي** (خادم اختبار محلي + Playwright Chromium): لقطات `1920×1080` و`1080×1920` مطابقة بالمقاس؛ جولة بضغطة زر حقيقية سجّلت إحداثيات النقر في المانيفست؛ **فيديو MP4 `h264 yuv420p` 1920×1080 مُتحقَّق منه بـ ffprobe**؛ تطبيق غير متاح → فشل عربي صادق (`ERR_CONNECTION_REFUSED`).
- **تدفق API كامل**: مهمة capture عبر `/api/sources/{id}/capture` + استهلاك SSE + `GET /{id}/captures` + `import-capture` ظهر فوراً في `/api/assets`؛ رفض اجتياز مسارات ورفض ملفات جلسة أجنبية.
- **الواجهة المبنية** (`next start :4000`): الصفحة 200 وتحتوي تبويب «مشاريعي والمصادر»، وCRUD/scan/mine عبر بروكسي `/api/backend/*` → `:4001` يعمل حية.
- حدود صادقة: وضع LLM في `mine-stories` يتطلب LMStudio شغّالاً على جهاز المالك (عصا VRAM كاملة) — في بيئة التحقق غطّه السقوط الرشيق للوضع الحتمي؛ تسجيل فيديو الجولة يتحول MP4 فقط عند توفر ffmpeg (متحقق فعلياً هنا).

---

## Wave 1 — نواة الاستوديو المحلي متعدد البراندات (مكتمل ومُتحقَّق)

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
