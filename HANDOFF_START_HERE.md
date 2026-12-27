# HANDOFF_START_HERE.md — الذاكرة الحية الكاملة لمشروع ContentStudio (تحديث 2026-12-27)

> **آخر تحديث:** `2026-12-27` (HEAD `8a623bf` على `https://github.com/enmohsen20111975/ContentStudio` — فرع `main`، رخصة MIT مفتوحة المصدر)
> **الهدف:** تبدأ المحادثة الجديدة بكامل الذاكرة الحالية **دون إضاعة توكنز واحدة** في إعادة الاكتشاف!

---

## 1. اقرأ أولاً (إلزامي في أول رد)
1. `Agent.md` — هويتك كشريك وCEO + **قاعدة اقتصاديات المنظومة** (Antigravity وحده مدفوع → فوّض الكود الكبير للمبرمج السحابي المجاني **أوبرا**، واستغل اللابتوب المحلي المجاني لأقصى حد في إنتاج الفيديوهات!).
2. `docs/01-الدستور.md` — الدستور المعماري الكامل.
3. `docs/02-الخطة-العامة-والتفصيلية.md` — الخطة العامة والتفصيلية (Waves 1–5).

---

## 2. ما تم إنجازه والتحقق منه عملياً بالكامل (Waves 1–4 ✅)

1. **البنية الموحّدة المونوريبو (`Unified Bun Monorepo`):**
   - `package.json` واحد في الجذر (`workspaces: ["studio-ui", "remotion-engine"]`) + `bun.lock` واحد + مخزن `node_modules` واحد (`809 MB`) مع الحفاظ على `node_modules/.remotion/chrome-headless-shell` أوفلاين (صفر إعادة تحميل لـ Chromium!).
   - أوامر الجذر الموحّدة: `bun run check:all` · `bun run build` · `bun run dev` · `./ContentStudio [start|stop|restart]` + أيقونة تطبيق مثبتة على سطح المكتب (`~/Desktop/ContentStudio.desktop`).
   - `.venv-gpu` (`7.9 GB`): Python 3.12 + `torch 2.8.0+cu128` + `CUDA: True` + `habibi_tts` + `edge_tts` + `fastapi` + `uvicorn` + `pypdf` + `playwright` (مربوط بـ `chrome-headless-shell` المحلي).
2. **Wave 1 ✅ (الواجهة + `16:9` + `VRAM Baton`):**
   - خلفية `backend/server.py` (`FastAPI :4001`) + واجهة `studio-ui/` (`Next.js :4000`, داكن RTL بألوان `emerald/teal/amber/rose`).
   - 12 تركيبة Remotion (`9:16` + `16:9`: `LectureVideo16x9`, `EngineeringExplain16x9`, `WhiteboardLesson16x9` + `1:1`: `SquarePost1x1`).
3. **Wave 2 ✅ (قارئ المشاريع + التصوير الحي + اختيار رسومي 100%):**
   - `core/harvester/` (`sources.py`, `discovery.py`, `scanner.py`, `pdf_reader.py`, `rag_index.py`, `story_miner.py`) + `core/capture/live_capture.py` (تعميم Screen-Studio Walkthrough مع حارس SSRF وربط Chrome المحلي).
   - `SourcePickerDialog.tsx` — ربط أي مشروع بالماوس والأزرار فقط (بلا كتابة مسارات).
   - مشروعا شركة M2Y مسجّلان بالفعل محلياً في `config/project_sources.local.json` (مستبعد من Git):
     - `glm_investment` (`/media/meme/linux_data/my_app/GLMinvestment` · `https://invest.m2y.net`)
     - `m2y_education` (`/media/meme/linux_data/my_app/M2Y-Education-Workspace/M2Y-Education-Platform` · `http://localhost:3000`)
4. **Wave 3 ✅ (القفزة التجارية):**
   - `core/audio/mastering.py` (`FFmpeg silenceremove` + `loudnorm -14 LUFS` + `Auto-Ducking sidechaincompress`).
   - `core/audio/captions.py` + `KaraokeCaptions.tsx` + `subtitles.srt`.
   - `core/media/broll_fetcher.py` + `ScreenStudioFrame.tsx` + 3 قوالب تجارية في `CommercialPresets.tsx`.
5. **Wave 4 ✅ (مدير التسويق الحي + `HyperFrames` + `Style-Reference` + استنساخ الصوت — تنفيذ أوبرا + إصلاحات CEO):**
   - `hyperframes@0.10.79` (Apache 2.0) مثبّت في الجذر الموحّد + `core/render/hyperframes_runner.py` (مُختبر بريندر MP4 حقيقي أوفلاين في `10s` بـ `window.__timelines.main`).
   - مجلدات الوسائط الموحّدة في `media/`: `style-reference/`, `voices/` (بها `default_egy.mp3`), `music/`, `raw-video/`, `export/`.
   - `core/connectors/m2y_education.py` (يقرأ الشهادات الـ 7 + المحاكيات + 70 درساً + يمنع أي وعد AI) و`core/connectors/glm_investment.py` (يقرأ `invest.m2y.net` + `worklog.md` + يمنع إشعارات ضرب الستوب).
   - `core/marketing/` (`campaign_planner.py`, `batch_runner.py`, `thumbnail_gen.py`, `publish_kit.py`) + تبويب **`مدير التسويق`** الرئيسي في `studio-ui/`.
   - **إصلاحات حرجة تمت في `8a623bf`:**
     - تقليص `Fact Pack` لـ `invist_egx` من `60,761` → `1,216` حرفاً (حل خطأ LMStudio HTTP 400).
     - جعل `Habibi-TTS CUDA` (`habibi_clone`) هو المحرك الافتراضي بدلاً من `Edge-TTS` مع fallback تلقائي عند انقطاع `Edge-TTS`.

---

## 3. المشكلة الحية التي اكتشفناها الآن — وهي أولوية **Wave 5** الفورية (لمبرمجنا السحابي **أوبرا**):

عند تجربة تشغيل الإنتاج الفعلي على اللابتوب ظهرت **مشكلة تجربة مستخدم وسرعة حقيقية** يجب حلها جذرياً على اللابتوب المجاني:
1. **الشاشة الصامتة / عدم وجود كونسول حي:**
   - عند استدعاء `gpt-oss-20b` (`12.1 GB` hybrid مع `stream: False`)، يفكر النموذج 2–3 دقائق في صمت دون إرسال حرف واحد للواجهة، فيبدو للمالك أن النظام مهنّج!
2. **عنق زجاجة سرعة الـ LLM المحلي:**
   - نحتاج **Streaming حي (`stream: True`)** من LMStudio مباشرة إلى **كونسول حي داخل الواجهة (`Live Console Drawer`)** يعرض: التوكنات وهي تُكتب لحظياً + سرعة `tok/s` + استهلاك `GPU %` + فريمات الريندر + **زر إيقاف فوري (`Force Kill + lms unload --all`)**!
   - نحتاج **مبدّل سرعة النموذج بالضغط** داخل الواجهة:
     - ⚡ **سريع جداً (`qwen2.5-7b-instruct` — `46.9 tok/s`, 5 ثوانٍ)** أو **حتمي فوري (`0s`, بدون LLM)** للانطلاق السريع.
     - 🧠 **جودة عامية أعلى (`gpt-oss-20b` — مع Streaming حي و`reasoning_effort: low`)**.
     - *(مع دعم `glm-4.7-flash` بمجرد تحديث runtime في LMStudio)*.
3. **رفع جودة قوالب `HyperFrames` التجارية بالاعتماد على `Style-Reference`:**
   - تطوير `core/render/hyperframes_runner.py` لقوالب HTML/GSAP تجارية مبهرة (حركات Kinetic Typography، شاشات Screen-Studio بظل وزوم، ومزامنة ضربات الموسيقى بـ `hyperframes beats` + قياس الريلز المرجعية بـ `hyperframes measure`) بحيث يخرج اللابتوب المجاني إعلانات بمستوى الوكالات فعلاً!

---

## 4. أول رسالة جاهزة لبدء المحادثة الجديدة
*(انسخها في الشات الجديد):*

> اقرأ `Agent.md` و`HANDOFF_START_HERE.md` و`docs/01-الدستور.md` و`docs/02-الخطة-العامة-والتفصيلية.md`، ثم أكد لي جاهزيتك كشريكي وCEO (بأقل استهلاك توكنز)، واكتب لي فوراً **برومبت Wave 5 الكامل لمبرمجنا السحابي أوبرا** لحل: (1) الكونسول الحي + Streaming حقيقي + زر إيقاف فوري، (2) مبدّل سرعة النماذج المحلية على اللابتوب (`سريع 5 ثوانٍ` / `جودة عالية Streaming` / `حتمي فوري`)، (3) رفع جودة قوالب `HyperFrames` التجارية مع `Style-Reference` و`beats`.
