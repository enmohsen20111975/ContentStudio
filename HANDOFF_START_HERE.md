# HANDOFF_START_HERE.md — الذاكرة الحية الكاملة لمشروع ContentStudio (تحديث 2026-12-29)

> **آخر تحديث:** `2026-12-29` (فرع `main` على `https://github.com/enmohsen20111975/ContentStudio` — رخصة MIT مفتوحة المصدر — **Waves 1–8 مكتملة ومُتحقَّق منها بالكامل**)
> **الهدف:** تبدأ المحادثة الجديدة بكامل الذاكرة الحالية **دون إضاعة توكنز واحدة** في إعادة الاكتشاف!

---

## 1. اقرأ أولاً (إلزامي في أول رد)
1. `Agent.md` — هويتك كشريك وCEO + **قاعدة اقتصاديات المنظومة** (Antigravity وحده مدفوع → فوّض الكود الكبير للمبرمج السحابي المجاني، واستغل اللابتوب المحلي المجاني 100% في الإنتاج اليومي).
2. `docs/01-الدستور.md` — الدستور المعماري الكامل.
3. `docs/02-الخطة-العامة-والتفصيلية.md` — الخطة العامة والتفصيلية (Waves 1–8 + خطة الـ OCR المحلي للمذكرات المصوّرة).
4. `worklog.md` — سجل التنفيذ والتحقق التفصيلي لكل Wave.

---

## 2. ما تم إنجازه والتحقق منه فعلياً على عتاد المالك (Waves 1–8 ✅)

1. **البنية الموحّدة (`Bun Monorepo`):** جذر `package.json` + `bun.lock` + مخزن `node_modules` واحد يضم `studio-ui` (`Next.js 14 :4000`, `proxyTimeout: 180s`) و`remotion-engine` مع `hyperframes@0.10.79` ومتصفح أوفلاين (`node_modules/.remotion/chrome-headless-shell`). `.venv-gpu` (`7.9 GB`): Python 3.12 + `torch 2.8.0+cu128` + `CUDA: True` + `habibi_tts` + `fastapi` + `playwright`.
2. **Waves 1–4 ✅** — `backend/server.py` (`FastAPI :4001`) + `VRAMBaton` + 12 تركيبة Remotion (`9:16`, `16:9`, `1:1`) + `core/harvester/` (`Read-Only`) + `core/capture/live_capture.py` + هندسة الصوت `-14 LUFS` + كاريوكي + موصلات `GLMinvestment` و`M2Y-Education-Platform` بحراس الصدق + مكتبة `media/`.
3. **Wave 5 ✅ (`68280cf`)** — الكونسول الحي (`LiveConsoleDrawer.tsx`: بث توكنات + `tok/s` + `GPU%` + `stdout` + زر إيقاف فوري يفرّغ الـ VRAM) + مبدّل سرعة العقل (`حتمي 0s` / `⚡ سريع Qwen 7B` / `🧠 جودة Streaming GPT-OSS 20B`) + قوالب `HyperFrames` أوفلاين 100% عبر `window.__timelines.main` + `hyperframes beats`.
4. **Wave 6 ✅ (`233cc41` + `76ae10f`)** — **مدير التسويق المصري (الجودة لا الكم):** 4 شخصيات مصرية (`ibn_el_balad`, `ostaz_shater`, `mohandes_mawqe3`, `coach_interview`) + حلبة 5 هوكات + كاتب ثنائي الطبقة (`tts_text` منطوق بلا إنجليزي ↔ `screen_text` بصري) + ناقد مصري قاسي بحلقة إصلاح ذاتي (المعيار `>= 85/100`) على تحميل واحد للـ LLM + توقيت الصوت أولاً بالميللي ثانية (`audio_director.py`) + تقويم القاهرة + أول كومنت فيسبوك + توجل «وقفة مراجعة بعد السكريبت» + ربط Persona↔Voice (`config/voice_personas.local.json`).
5. **Wave 7 ✅ (`c6171ab` + إصلاحات CEO `ae5ebe1..933f93e`)** — التصوير الحي التلقائي قبل الريندر (`live_demo_resolver.py` + `domcontentloaded` لـ `https://invist.m2y.net` + إغلاق نوافذ الترحيب + دعم جلسات `storage_state` المحلية المستبعدة من Git عبر `scripts/save_capture_session.py`) + فيديو Walkthrough متزامن داخل `Screen-Studio` + تسريع استنساخ الصوت بـ `ref_text` (`media/voices/<name>.txt`) + **باقة نشر ZIP للموبايل بنقرة واحدة** (`export_zip.py` + `انشر_هنا.txt`) + **مجلد الخرج الموحّد `media/export/`** (نسخة واحدة فقط لكل فيديو بلا تكرار!).
6. **Wave 7.5 ✅ (`21918a0`)** — **4 ستايلات مصرية مميزة مستوحاة من عينات المالك في `media/raw-video/`** (`viral_photo_clean`, `editorial_infographic`, `browser_spotlight`, `agency_kinetic` في `core/render/styles/`) + تدوير ذكي تلقائي لمنع التكرار البصري (`pick_next_visual_style`).
7. **Wave 8 ✅ (`7d9f5d6`)** — **ترقية «المحرر اليدوي» إلى محرر بصري كامل بقوة CapCut فوق الـ 25 مؤثراً الموجودة:**
   - توسيع `UnifiedSceneSchema` بحقول حرة (`textLayout`, `mediaLayout`, `bgStyle`, `transitionIn`, `transitionSec`, `mediaKind`) متطبّقة في `SceneReel.tsx` + `SceneVisualLayer.tsx` (المعاينة = الريندر 100%).
   - **`InteractiveCanvasOverlay.tsx`:** سحب وتكبير النص والصورة/الفيديو بالماوس مباشرة فوق `@remotion/player` (Pointer Events أصلية بلا مكتبات ثقيلة).
   - **`SceneVisualInspector.tsx` + `SceneOrderPanel.tsx`:** تعديل النص + توليد الصوت المصري `Habibi-TTS` (`POST /api/pipeline/editor-tts`) + رفع صور/فيديوهات لكل مشهد + زوم وحركة + اختيار أي من الـ 25 مؤثراً والانتقالات والخلفية + ترتيب المشاهد + موسيقى خلفية + نسخ تلقائي إلى `media/export/<timestamp>_editor.mp4`.
   - **زر الجسر الذهبي «✏️ افتح الفكرة في المحرر اليدوي»** داخل `MasterpieceDirectorPanel.tsx`.
   - **دليل التحقق:** `94/94` اختبار دخاني (`scripts/test_wave8_editor_smoke.py`) + `bun run check:all` (`0` أخطاء) + `bun run build` (`371 kB`).

---

## 3. الدروس الميدانية المستفادة مع المالك (مهمة جداً للـ CEO!)
1. **قاعدة المراجعة البصرية الإلزامية:** لا تكتفِ بـ `ffprobe` أبداً عند تسليم فيديو للمالك — شاهد إطاراته فعلياً بـ `read_file` قبل إرساله للتأكد أن الكادر والصورة والخط نظيفون فعلاً!
2. **أصوات `Habibi-TTS`:** الصوت مقبول وجيد لكن العينة الافتراضية القصيرة تنطق أحياناً حرف الجيم معطّشاً (فصحى). الحلان: (أ) تسجيل المالك لعينة قاهرية 12 ثانية في `media/voices/` + `.txt`، أو (ب) إضافة **`Trelis Egyptian Arabic TTS`** (`$0.12`/ساعة، `0 VRAM`) كمحرك صوت ثالث اختياري بعد سماع عينة منه.
3. **تصوير مشاريع المالك الحية:**
   - `GLMinvestment`: الدومين الحي الفعلي **`https://invist.m2y.net`** (بالـ `i` وليس `e`)، ويعمل تلقائياً الآن مع إغلاق نافذة الترحيب؛ وللدخول بالأدمن يدعم `scripts/save_capture_session.py glm_investment` بالإيميل والباسورد (أو تشغيل المشروع محلياً على `localhost`).
   - `M2Y-Education-Platform`: يعمل محلياً على `http://localhost:3000`.
4. **مجلد الخرج الوحيد للمالك:** `media/export/` — كل فيديو نهائي ينسخ إليه نسخة واحدة فقط.

---

## 4. الأولويات القادمة (عند طلب المالك)
1. **تجربة المحرر اليدوي الجديد (`Wave 8`) فعلياً** (`./ContentStudio restart` → `http://localhost:4000`) وضبط أي ملاحظة بصرية حقيقية تظهر مع المالك.
2. **تحسين الصوت المصري:** تجربة عينة المالك الشخصية في `media/voices/` أو إضافة محرك `Trelis Egyptian TTS` الاختياري.
3. **Wave 9 (المخططة في `docs/02-الخطة-العامة-والتفصيلية.md`):** محرك **OCR محلي متدرّج** (`pypdf` ← `Tesseract/OCRmyPDF` ← `Docling/Marker` ← `LMStudio Vision`) لقراءة المذكرات والكتب المصوّرة في التعليم والهندسة.

---

## 5. أول رسالة جاهزة لبدء المحادثة الجديدة
*(انسخها في الشات الجديد):*

> اقرأ `Agent.md` و`HANDOFF_START_HERE.md` و`docs/01-الدستور.md`، ثم أكد لي جاهزيتك كشريكي وCEO (بأقل استهلاك توكنز — مع التزامك بمراجعة أي فيديو بعينك قبل تسليمه). نحن أنهينا **Waves 1–8** (حتى المحرر اليدوي البصري بقوة CapCut ورفع صورك وتوليد الصوت المصري ومجلد الخرج الموحّد `media/export/`). جاهز أجرب المحرر اليدوي دلوقتي وأرجعلك بملاحظاتي الواقعية!
