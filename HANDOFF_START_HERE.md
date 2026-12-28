# HANDOFF_START_HERE.md — الذاكرة الحية الكاملة لمشروع ContentStudio (تحديث 2026-12-28)

> **آخر تحديث:** `2026-12-28` (فرع `main` على `https://github.com/enmohsen20111975/ContentStudio` — رخصة MIT مفتوحة المصدر — **Waves 1–7 مكتملة ومُتحقَّق منها**)
> **الهدف:** تبدأ المحادثة الجديدة بكامل الذاكرة الحالية **دون إضاعة توكنز واحدة** في إعادة الاكتشاف!

---

## 1. اقرأ أولاً (إلزامي في أول رد)
1. `Agent.md` — هويتك كشريك وCEO + **قاعدة اقتصاديات المنظومة** (Antigravity وحده مدفوع → فوّض الكود الكبير للمبرمج السحابي المجاني، واستغل اللابتوب المحلي المجاني لأقصى حد في إنتاج الفيديوهات!).
2. `docs/01-الدستور.md` — الدستور المعماري الكامل.
3. `docs/02-الخطة-العامة-والتفصيلية.md` — الخطة العامة والتفصيلية (Waves 1–7 + مقترح Wave 8+).
4. `worklog.md` — سجل التنفيذ والتحقق التفصيلي لكل Wave.

---

## 2. ما تم إنجازه والتحقق منه فعلياً (Waves 1–7 ✅)

1. **البنية الموحّدة (`Bun Monorepo`):** جذر `package.json` + `bun.lock` واحد + مخزن `node_modules` واحد يضم `studio-ui` (`Next.js 14 :4000`) و`remotion-engine` مع `hyperframes@0.10.79` ومتصفح أوفلاين (`node_modules/.remotion/chrome-headless-shell`) — صفر إعادة تحميل Chromium. `.venv-gpu` (`7.9 GB`): Python 3.12 + `torch 2.8.0+cu128` + `habibi_tts` + `fastapi` + `playwright`.
2. **Wave 1 ✅** — الخلفية `backend/server.py` (`FastAPI :4001`) + واجهة داكنة RTL بألوان `emerald/teal/amber/rose` + 8 تركيبات (9:16 / 16:9 / 1:1) + `VRAMBaton`.
3. **Wave 2 ✅** — `core/harvester/` (قراءة Read-Only + PDF + RAG CPU) + `core/capture/live_capture.py` (تصوير حي + حارس SSRF + chrome-headless-shell المحلي) + `SourcePickerDialog.tsx`.
4. **Wave 3 ✅** — هندسة إذاعية (`mastering.py` `-14 LUFS` + Auto-Ducking) + كاريوكي كلمة بكلمة + `subtitles.srt` + `ScreenStudioFrame.tsx` + قوالب تجارية + مشغّل `./ContentStudio`.
5. **Wave 4 ✅** — موصلات المشروعين بحراس الصدق (M2Y: ممنوع وعد AI — GLM: ممنوع ضرب الستوب + الرابط الكنسي `invest.m2y.net`) + مخطط حملة أسبوعية + طابور تسلسلي آمن + أغلفة + `publish_kit.json` + مكتبة وسائط `media/` + مدير التسويق في الواجهة.
6. **Wave 5 ✅** — الكونسول الحي (بث توكنات + tok/s + GPU% + زر إيقاف فوري يفرّغ VRAM) + مبدّل سرعة العقل (حتمي فوري / ⚡ سريع / 🧠 جودة) + قوالب HyperFrames HTML/GSAP أوفلاين 100% عبر `window.__timelines.main` (Kinetic + Screen-Studio + هرموزي + Beat Sync).
7. **Wave 6 ✅** — الوكالة المصرية: 4 شخصيات + حلبة 5 هوكات + ناقد قاسي بإصلاح ذاتي (المعيار 85) + توقيت الصوت أولاً بالميللي ثانية + ذاكرة تسويقية + تقويم القاهرة + أول كومنت فيسبوك + غرفة «الفيديو المتقن» بتوجل وقفة مراجعة.
8. **Wave 7 ✅** — التصوير الحي **التلقائي** قبل الريندر (`ensure_live_demo_asset`: يُعيد اللقطة الحديثة أو يصور طازة أو يصدُح بلا شيء — بلا تزييف) + دعم فيديو Walkthrough داخل Screen-Studio مُزامَن مع `window.__timelines.main` (`<video muted playsinline>`) + تسريع الاستنساخ بنص العينة (`media/voices/<name>.txt` → `--ref-text` بلا Whisper، مع `PUT /voices/{name}/transcript` محمي من Path Traversal وحقل قابل للطي في الواجهة) + **باقة نشر ZIP للموبايل بنقرة** (`export_zip.py` + `انشر_هنا.txt` + نقطتا تحميل + زر 📦 في البطاقتين).

---

## 3. أوامر التحقق الموحّدة (كلها من الجذر)
- `bun run check:all` — `py_compile` لكل ملفات Python + `tsc` للمحرك والواجهة = **0 أخطاء**.
- `bun run build` — `next build` = **نجاح كامل** (358 kB).
- `bun run test:wave7` (وبقيّة الـ waves 2–6) — اختبارات دخانية بأدلة تشغيل حقيقية.
- `bun run dev` أو `./ContentStudio [start|stop|restart]` — تشغيل الاستوديو (`:4000` واجهة + `:4001` خلفية).

## 4. القيود الحرجة التي لا تُنكَر (موجودة في الدستور بالتفصيل)
- **بروتوكول عصا الـ VRAM:** ممنوع LLM + Habibi-TTS + Remotion في نفس اللحظة على كارت 8 GB.
- **symlink `.venv-gpu`:** ممنوع `.resolve()` على `venv_python` (أُصلح في `76ae10f` وما زال محفوظاً — عليه اختبار في `test_wave7_smoke.py`).
- **حماية باقة الإنترنت:** ممنوع تحميل PyTorch/Chromium/نماذج جديدة — كل الأصول الثقيلة محلية بالفعل.
- **الصدق (Rule 27):** بلا بيانات مختلقة وبلا نجاح مزيّف — كل فشل برسالة عربية واضحة.
- **الهوية البصرية:** `emerald/teal/amber/rose` فقط — ممنوع `indigo/blue/violet/purple`.

## 5. أول رسالة جاهزة لبدء المحادثة الجديدة
*(انسخها في الشات الجديد):*

> اقرأ `Agent.md` و`HANDOFF_START_HERE.md` و`docs/01-الدستور.md` و`docs/02-الخطة-العامة-والتفصيلية.md`، ثم أكد جاهزيتك كشريكي وCEO بأقل استهلاك توكنز، واقترح عليّ خطة Wave 8 (التوسع المفتوح: قوالب براندات للمجتمع + CI على GitHub Actions) أو أي أولوية أراها أنسب على العتاد.
