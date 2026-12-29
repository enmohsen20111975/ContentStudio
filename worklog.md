> آخر تحديث: 2026-12-29 — **Wave 9C: ترقية جودة الدروس** — صوت ديناميكي ومؤثرات + مسجّل حركة المحاكي بـ ffmpeg النظام + worked-example بخطوات + AR/EN معاً + فصول الفيديو للموقع + 3 تبويبات نظيفة (`9C: 103/103` + `9B: 82/82` + `9A: 72/72` + `check:all` + `build`) — فوق Wave 9B/9A أدناه.

---

## Wave 9C — جودة الدروس: ديناميكية الصوت والمحاكي الحي والفصول (هذا التسليم)

**الدافع:** ملاحظات حقيقية من طالب 3 ثانوي والمالك بعد أول فيديو (102.6s): رتم الصوت ينيّم، المحاكي ثابت (`record_video_dir` يفشل لغياب ffmpeg الخاص بـ Playwright)، ينقص شرح المسائل خطوة بخطوة بالعربي والإنجليزي معاً، العربي المكسّر في Habibi-TTS (قوائم Python + LaTeX خام في tts_text + intro/outro فارغان)، وطلب ميزة فصول مرتبطة بكل ثانية للرفع على المنصة — وتبسيط الواجهة إلى 3 شاشات.

### المخرجات السبعة (كل ملف جديد ≤ 400 سطر — SRP)
- **1) `core/lessons/tts_normalizer.py` (213 سطراً):** `normalize_for_tts(value, lang)` — يفكّ قوائم Python بعلامة توقف «. »، وينظّف Markdown/LaTeX: `\frac{a}{b}`→«a على b» (تفكيك متوازن تكراري)، `\Omega`→«أوم»، `\mu_0`→«مايكرو صفر»، `R_1`→«آر واحد»، `R_{\text{توالي}}`→«آر توالي»، `×/\cdot`→«في»، `=`→«بيساوي»، `10^{-3}`→«عشرة أس سالب تلاتة» (أرقام مصرية حقيقية)، الوحدات: V/A/W بعد رقم فقط (حتى لا يتحول رمز المساحة A إلى «أمبير» — صدق فيزيائي)، وHz/Ω/kΩ دائماً؛ جدول إنجليزي منفصل — **screen_text لا يمر هنا إطلاقاً**. مطبّق إلزامياً على كل tts_text في `scenes.py` + intro/outro بنص تحريري حقيقي غير فارغ (إغلاق الثغرة التي كانت تكسر الصوت).
- **2) `lang="both"` + تفكيك worked-example:** `scene_types.LANGS=(ar,en,both)` و`_lang_text` تدمج العناوين القصيرة «عربي — English» والفقرات الطويلة تبقى عربية بصدق (بلا ترجمة مختلقة) + تحذير واضح للوضع · worked-example يُفكّك إلى خطوات متسلسلة من حقول الملف الحقيقية حصراً: المعطيات (Given) ← القانون (خطوة موسومة قانون/formula) ← التعويض (باقي الخطوات) ← الناتج النهائي بالوحدة (Answer) — ما غاب يُسقط بصدق، وكل خطوة بنص نطق مطبّع ومدة تقديرية · مشهد المستند يعرض بطاقات الخطوات الأربع مع إبراز الناتج بلون العلامة · حقل `steps` في `LessonScene` يمر عبر `storyboard_from_dict` بلا فقدان.
- **3) `core/capture/live_motion_recorder.py` (327 سطراً):** مسجّل حركة حقيقي **بلا record_video_dir إطلاقاً** — التقاط إطارات PNG سريعة عبر `chrome-headless-shell` المحلي، بينما يحرّك المزلقات تدريجياً (6–10 خطوات عبر الـ setter الأصلي + حدثي input/change — حركة React لايف) ويقلب أزرار التبديل (توازي/تسلسلي…) مع إخفاء header/nav/nextjs-portal والعناصر fixed/sticky العائمة ومعالجة نافذة الترحيب `div[role='dialog']` (زر «بوابة الثانوية العامة» وأخواتها) — ثم تجميع إلى `simulator_motion.mp4` (h264 yuv420p, 30fps) عبر **ffmpeg النظام حصراً** · fallback تلقائي في `walkthrough_recorder.py`: غياب `ms-playwright/ffmpeg-*` يتحول للتسجيل الإطاري (إطار بعد كل فعل) بلا أي تحميل.
- **4) `core/audio/prosody_mix.py` (157 سطراً) + `tone_presets.py`:** القيم الحرفية الجديدة الأكثر حيوية (confident_intro 1.08، slow_formula 0.86/350/650، step_by_step 0.95/450، urgent_tip 1.12/250/450 + `sfx_in=alert_ping`، quiz_hook 1.06/1400 + `sfx_in=chime`، warm_cta 1.04/300) · مؤثرات ناعمة جداً مولّدة بـ FFmpeg `aevalsrc` (صفر تحميل ملفات): chime رنين قصير، alert_ping تنبيه ناعم، whoosh انتقال · تركيب المسار الكامل: وقفات النبرة قبل/بعد + المؤثر قبل الكلام + مزج موسيقى بـ Auto-Ducking ‑26dB (sidechaincompress) + توحيد نهائي ‑14 LUFS — كلها أوفلاين بلا GPU · خيارات الصوت الصادقة في الواجهة: `habibi-eg` (محلي GPU + مرجع النبرة إن وُجد) و`edge-tts` (ShakirNeural/SalmaNeural للعربية، AndrewNeural للإنجليزية — يُحل صراحةً بلا تحويل صامت عبر `resolve_voice`).
- **5) `core/lessons/chapters_export.py` (175 سطراً) + `GET /api/lessons/chapters/{slug}`:** لكل فيديو مُصدَّر 3 ملفات متطابقة التوقيت بجوار الـ MP4 داخل `media/export/`: `<slug>.chapters.json` (بعقد التكليف كاملاً: lesson_id/title/video_file/total/chapters[] بkind/title_ar/title_en/start/end/mmss/summary/key_terms/thumbnail_time) + `<slug>.chapters.vtt` (WebVTT قياسي متوافق مع `<video>`) + `<slug>.youtube_timestamps.txt` (MM:SS جاهز للنسخ في الوصف) — التوقيت من مدد المشاهد الحقيقية عند توفر مدة الفيديو وإلا تقدير موسوم estimated=true، والفصول متلاصقة حصراً (نهاية كل فصل = بداية التالي) · الروابط تُخدم عبر `/api/editor-exports/...` القانوني.
- **6) `scripts/render_lesson_video.py` (267 سطراً):** CLI نظيف بصفر توكنز — `--source --lesson --lang both --voice edge-tts --aspect --simulator-route --music --batch-filter school/physics --max-lessons --dry-run` — يبني الـ Storyboard ← يطبّع tts_text ← يولّد صوت كل مشهد بنبرته (`--scenes-tones` بلا بديل صامت) ← يركّب المؤثرات والوقفات والـ Ducking ← يلتقط حركة المحاكي إن رُبط ← يزامن مدد مشاهد المستند مع المسار الصوتي الحقيقي ← يرندر GenericAdReel عبر render-reel.mjs ← ينسخ `<slug>.mp4` + ملفات الفصول الحقيقية إلى `media/export/` — والـ dry-run خطة كاملة بلا GPU/متصفح مع storyboard.json وملفات الفصول التقديرية.
- **7) الواجهة 3 تبويبات (`page.tsx` + `ChaptersPanel.tsx` جديد 140 سطراً):** `1. المصادر والمحتوى` (ProjectSourcesHub) · `2. مصنع الفيديو` بمبدّل واضح (درس تعليمي | جولة شاشة حية | إعلان تسويقي) يجمع LessonsStudioPanel + WalkthroughLabPanel + MarketingDirectorHub/DailyFactoryHub · `3. المحرر والتصدير` (StudioEditor + ChaptersPanel لعرض/تحميل الفصول الثلاثة وفتح media/export) — **لا وظيفة حُذفت**: كل المكوّنات التسعة باقية ومستخدمة، ومبدّل اللغة أصبح AR/EN/AR+EN ومبدّل الصوت صادقاً.

### التحقق (تشغيل فعلي)
- `python3 scripts/test_wave9c_smoke.py` = **103 نجاح / 0 فشل** (المطبّع + لا tts فارغ في ar/en/both + steps الأربعة + الفصول الثلاثة تراكمياً + SFX أوفلاين حقيقةً + dry-run للسكريبت بوضعيه الفردي والدفعي + 3 تبويبات بلا فقدان + نظافة regex) · `test_wave9b_lessons_smoke.py` = **82/82** (حُدّثت القيم الحرفية لتكليف 9C + fixtures استُخرجت إلى `_wave9_fixtures.py` مشتركة Rule 28) · `test_wave9a_walkthrough_smoke.py` = **72/72** (فحص التبويب حُدّث للبنية الجديدة بصدق).
- `bun run check:all` = نظيف (py_compile + tsc --noEmit للمحركين) · `bun run build` = نجاح كامل (4 صفحات static).
- **البيانات الحقيقية (قراءة فقط):** فهرس M2Y الفعلي = **371 درساً** (كلها titleEn حقيقية، 186 بأسئلة) · درس `school/physics/ohm-law-circuits` بلغة both = 12 مشهد **بصفر نطق فارغ**، المعادلة تُنطق «I بيساوي Q على t» بدل LaTeX خام، المثال بخطوات معطيات/تعويض/ناتج، 12 فصلاً مُصدَّراً · GLM = 10 مشاهد بلا فارغ أيضاً.

### حدود صادقة (ما يحتاج جهاز المالك)
- توليد الصوت الفعلي (habibi CUDA أو edge-tts بالشبكة) والرندر النهائي يحتاجان العتاد المحلي — السكريبت يفشل صراحةً بلا `.venv-gpu` (بلا تحويل صامت) والـ dry-run يعمل كاملاً بلا عتاد.
- حركة المحاكي تحتاج `live_url` حياً للمشروع المالك + متصفحاً محلياً — كل حراس الغياب تعرض أسباب النقص بدل فشل صامت.

---

> آخر تحديث: 2026-12-29 — **Wave 9B: مصنع الدروس (Lessons Studio)** — خط إنتاج كامل من الدروس الحقيقية داخل مشروعي المالك إلى فيديوهات تعليمية مكتوبة على الشاشة بنبرات صوت لكل مشهد وبكامل هوية كل منصة (`82/82` دخاني + `9A: 72/72` + `wave4: 47/49` بنفس فشلين سابقين على HEAD النظيف) — فوق Wave 9A/9A.1 المكتملين أدناه. *(مُحدّث في 9C أدناه: فهرس M2Y الفعلي 371 درساً بعد وصول المحتوى الجديد)*

---

## Wave 9B — مصنع الدروس «Lessons Studio» (هذا التسليم)

**الدافع:** تحويل الدروس الحقيقية داخل `M2Y-Education-Platform` و`GLMinvestment` إلى فيديوهات تعليمية مكتوبة على الشاشة، متعددة النبرات (نبرة لكل مشهد)، بكامل هوية كل منصة (اسم + لوجو + رابط + ألوان من brand.json الحقيقي) مع دعم EN/AR بالصدق — فهرس حقيقي ← Storyboard بالخريطة القانونية ← فتح في المحرر اليدوي (Wave 8) بضغطة زر.

### المخرجات الستة (كل ملف ≤ 400 سطر — SRP)
- **1) `core/brands/identity.py` (180 سطراً):** عقد `BrandIdentity` الواحد (اسم ar/en + display_url + palette + CTA + إخلاء مسؤولية + اللوجو الحقيقي من workspace/public عبر `logo_candidates`) — حارس traversal صارم (`is_relative_to`) + رفض صريح لألوان indigo/blue/violet/purple وغيرها خارج عائلة emerald/teal/amber/rose + `website_env` يُحترم فقط عند وجود قيمة بيئة فعلية (Rule 27: ما غاب لا يُخترع، ملاحظة صادقة بدله).
- **2) `core/lessons/` (خمسة ملفات):** `glm_lessons.py` (محلل توكنزر Python صارم لعناصر كائن TS — يقرأ 15 درساً حقيقياً من `lessons.ts` بلا node ولا typescript ولا أي اعتماد، ويرفض spread/دوال/`${}` صراحة) · `catalog.py` (فهرس M2Y: 7 شهادات + 23 ملفاً هندسياً + 5 مواد ثانوية = **332 درساً حقيقياً متحققاً**، كلها titleEn حقيقية) · `honesty.py` (حراس الدروس: أنماط الوقف معاد استخدامها من الموصل الكانوني Rule 28 + منع أي دومين مخالف لـ brand.json + منع وعود الـ AI عبر `validate_m2y_education_copy`) · `scene_types.py` + `scenes.py` + `editor_project.py` + `storyboard_builder.py` (الخريطة القانونية حرفياً: intro/outro تلقائيان، heading→confident_intro، paragraph→calm_explain، formula→slow_formula، worked-example→step_by_step، exam-tip→urgent_tip «فخ الامتحان!»، القوائم→crisp_recap، الأسئلة حتى 2 → quiz_hook + وقفة تفكير 2.5ث ثم answer→confident_intro بالتعليل والمرجع).
- **3) `core/audio/tone_presets.py` (150 سطراً):** النبرات الثمانية بمعاملاتها الحرفية المقدسة (confident_intro 1.02/2.1/150/350 … quiz_hook وقفة 900ms) + معاملات CLI حقيقية لـ habibi + `edge_rate` للإنجليزية + مرجع صوتي اختياري `media/voices/tone_<preset>.mp3` غيابه رجوع صادق بلا خطأ. **`remotion-engine/generate_voiceover.py`:** توافق خلفي 100% — `--tone` و`--speed` و`--cfg-strength` و`--nfe-step` و`--dialect (EGY|MSA|UNK)` و`--remove-silence` تُمرَّر فعلياً إلى habibi CLI، و`--scenes-tones` يولّد صوتاً لكل مشهد بنبرته، وgTTS يرفض السرعة صراحة (بلا تحويل صامت لمحرك بديل).
- **4) `backend/routers/lessons.py` (143 سطراً):** `GET /api/lessons/catalog/{source_id}` · `GET /api/lessons/brand-logo/{source_id}` (قراءة فقط + حارس traversal مزدوج) · `GET /api/lessons/identity/{source_id}` · `GET /api/lessons/tones` · `POST /api/lessons/storyboard` (lesson_id/lang/aspect/أسئلة/ربط محاكي) · `POST /api/lessons/open-in-editor` (Storyboard بعد تعديلات المستخدم → مستند Wave 8) — مسجّل في `server.py` بجانب walkthrough.
- **5) الواجهة:** `LessonsStudioPanel.tsx` (تبويب سادس «مصنع الدروس» دون حذف أي تبويب): بطاقة هوية حية (لوجو محمّل من المشروع المالك + الاسم + الرابط + عينات الألوان) + شجرة الدروس بشارات (EN جاهز / AR جاهز / عدد الأسئلة / معادلات / فخاخ امتحان / مدة) + مبدّل لغة ومقاس (16:9 يوتيوب / 9:16 ريلز / 1:1) + تحرير المشاهد (نص النطق + النص على الشاشة + نبرة لكل مشهد من الثمانية) + تحذيرات صادقة + زر بارز «افتح الدرس في المحرر اليدوي (مع اللوجو والنبرات)». **تمديد عقد Wave 8 التوافقي:** حقل `tone?: string` اختياري في `AdScene` (GenericAdReel) + سطر واحد في `normalizeAdProjectDoc` — غيابه = السلوك القديم حرفياً.
- **6) `scripts/test_wave9b_lessons_smoke.py` (586 سطراً) = 82/82:** fixture واقعية بنفس بنية الملفات الفعلية (CMRP بكل أنواع البلوكس الثمانية + فيزياء الثانوية بpractice/mind-map + GLM lessons.ts بنفس الشكل) · الخريطة القانونية مشهد-مشهد · EN بالحقول الإنجليزية الحقيقية فقط والعربي-only يبقى عربياً بتحذير (صفر ترجمة مختلقة) · حراس الصدق الثلاثة · traversal وindigo مرفوضان · عقد AdScene/AdElement كامل + المفاتيح كلها معروفة في normalize (لا حقل مقطوع) · حقن اللوجو/الاسم/الرابط/Watermark في intro/outro والمحتوى · استيراد server.py فعلياً ووجود المسارات الستة · نظافة (أسرار regex / /home/ / ألوان / SRP).

### التحقق (تشغيل فعلي في بيئة نظيفة)
- `python3 scripts/test_wave9b_lessons_smoke.py` = **82 نجاح / 0 فشل**.
- `python3 scripts/test_wave9a_walkthrough_smoke.py` = **72/72** (التسجيل الجديد لم يكسر 9A) · `wave4` = 47/49 بنفس فشلين موجودين على HEAD النظيف (انحراف اختبار قديم — خارج نطاق 9B).
- `py_compile` نظيف لكل الملفات الجديدة والمعدلة · bun transpiler: نحو TS سليم للملفات الأربعة المعدلة.
- **المشروعان الحقيقيان (قراءة فقط):** فهرس M2Y الفعلي = **332 درساً** (186 بأسئلة، 240 بمعادلات، 61 بفخاخ امتحان — كلها titleEn حقيقية) · GLM الفعلي = **15 درساً** بquiz لكل درس.
- الجولة الحية الكاملة متحقق على بيانات حقيقية: CMRP → 18 مشهد بنبرات صحيحة + intro بلوجو M2Y الفعلي (`m2y-logo.jpg`) والاسم والرابط.

### حدود صادقة (ما يحتاج جهاز المالك)
- توليد الصوت الفعلي بالنبرات (habibi على CUDA) والريندر النهائي يحتاجان العتاد المحلي — العقد والمعاملات متحقق وحدةً بلا GPU هنا.
- `bun run check:all` و`bun run build` يحتاجان node_modules الـ monorepo (غير مثبتة في بيئة التحقق السحابية عمداً — حماية الباقة) — النحو متحقق بمحلل bun، والتحقق الكامل على جهاز المالك بضغطة واحدة.
- الأسئلة على مستوى المحور في الشهادات تُعرض بصدق كأسئلة المحور (بلا ربط تخميني بالدرس) — دروس الثانوية والهندسة وGLM أسئلتها من الدرس نفسه فعلاً.
- دروس GLM أجسامها عربية أصلاً (titleEn فقط بالإنجليزية) — lang="en" عليها يعرض الأصل بتحذير صادق.

---

## Wave 9A.1 — إصلاحات الكود الحقيقي (هذا التسليم)

**الدافع:** تشغيل `inspect_project()` على الكود الحقيقي للمشروعين بعد `e87ebcc` كشف 5 فجوات واقعية: عناوين ملتقطة من رسائل خطأ («حاسبة غير معروفة»، «الدائرة غير صالحة…»، «العنوان (عربي)» كتسمية حقل نموذج) ومسارات خام (`/dashboard`) وقوالب `${slug}` · Route Groups `(auth)` داخل المسارات · مجلدات بنية غير قابلة للعرض (`shared/catalogs/challenges`) كشاشات وهمية · الحاسبات السبع بلا مسار ولا عناصر تفاعلية · تغطية GLM للنصوص 9/68 والأزرار 17/68 فقط.

### ما تغيّر فعلياً
- **`core/inspector/schema.py` (225 سطراً):** حارس العناوين المشترك (Rule 28): `is_clean_title_ar` (يرفض رسائل الخطأ/الحالة/تسميات الحقول/القوالب `${…}` و`{var}`/الشكل المساري اللاتيني/بادئات «زر » و«العنوان (») + `strip_title_suffix` (يسقط لاحقتي العلامة الحقيقيتين `| M2Y Education` و`| محاكيات M2Y الهندسية`) · `parse_interactive_controls` أصبح يقرأ كتل `<button>` الفعلية (span حتى `</button>` — صامد أمام `=>` داخل onClick) ويحل `{t('section.key')}` و`aria-label={t(…)}` عبر خريطة i18n حقيقية `t_labels` من المحوّل نفسه (بلا اختراع نصوص).
- **`core/inspector/m2y_edu_inspector.py` (349 سطراً):** `_clean_route` يحذف Route Groups `(auth)` والـ `@parallel` · فلتر `is_screen` يرفض `shared/catalogs/challenges/core/common` من مسح المجلدات · سلسلة العنوان الكاملة: metadata نظيف ← `titleAr/nameAr/heading` ← `<h1>` حرفي ← اسم مسار من خريطة nav الحقيقية في `src/lib/i18n-copy-ar.ts` ← المسار نفسه · **الحاسبات لكل ملف تعريف حقيقي** (slug/nameAr/descriptionAr/inputFields[].labelAr كمُدخلات fill) مربوطة بمسار `/engineering/<slug>` عبر `src/app/engineering/[slug]/page.tsx` · عناوين المحاكيات من metadata صفحة التركيب أولاً ثم titleAr ملفاتها · نصوص وعناصر صفحات `src/app` من المكونات الفرعية المباشرة (نفس مجلد page.tsx) · دمج فخاخ الامتحان عبر المخرج الجديد.
- **`core/inspector/exam_tips.py` (جديد، 124 سطراً):** حصاد فخاخ الامتحان الحقيقية قراءة فقط: كتل `exam-tip` (tip + commonMistake) من `content/school/<subject>/**/*.json` وشروحات `explanationAr` من `content/certifications/<cert>/exam-bank.json` — ≤ 5 نقاط لكل شاشة/شهادة، والربط بمقطع مسار حقيقي موجود في المحتوى فعلاً (المسارات الديناميكية `[slug]` تبقى بلا فخاخ بصدق) ومصدر كل نقطة موثّق في `source_files`.
- **`core/inspector/glm_inspector.py` (389 سطراً):** مطابقة أقسام ar.json بمرونة (kebab/camel/بادئة `t('prefix.` الفعلية في كود المكون/أساس اسم المكون/مجلد الوحدة) · ربط view ← مكون من `switch` الحقيقي في page.tsx (بالحالات المجموعة: `stock-filters`/`top-performers`/`screener` ← `StocksView`) ومن خريطة `lazy-views.tsx` ومن استيرادات page المباشرة · متابعة shim بمستوى واحد (`export {X} from './y'`) وقراءة أشقاء الملف ومجلد الوحدة (≤ 12 ملفاً) · عنوان نظيف: عنوان القسم ← nav بالـ view ← nav بمفتاح القسم المشترك ← معرّف الـ view بصدق.
- **`scripts/test_wave9a_walkthrough_smoke.py` (712 سطراً) = 72/72:** حالات الحافة الجديدة كلها: تنظيف `(auth)` ورفض `simulator:shared` · الحاسبة بمسار `/engineering/pipe-head-loss` وcontrols من inputFields بلا حقول الإخراج · رفض `${}` ونص الخطأ الاحتياطي واعتماد `<h1>` · عنوان nav لـ `/dashboard` · دمج exam-tip وexam-bank في نصوص الشاشة ورفض الديناميكي للمادة المجهولة · مطابقة shim والحالات المجموعة وحل أزرار `t()` في GLM · وحدات حارس العناوين (رفض/قبول) و`strip_title_suffix` · fixture الحاسبة بالشكل الحقيقي الكامل.
- **`package.json`:** `core/inspector/exam_tips.py` أُضيف لقائمة `check:python` حصراً (لا تبعيات جديدة).

### التحقق (تشغيل فعلي على الكود الحقيقي في بيئة نظيفة)
- `python3 scripts/test_wave9a_walkthrough_smoke.py` = **72 نجاح / 0 فشل**.
- `bun run check:all` = **0 أخطاء** (`py_compile` شاملاً exam_tips + `tsc` للمحركين) · `bun run build` = **نجاح كامل**.
- **GLMinvestment الحقيقي:** نصوص **60/68** (كانت 9) · شاشات بعناصر تفاعلية **40/68** (كانت 17) · إجمالي العناصر **131** (كانت ~35) — أزرار `stocks` تُحل حرفياً من ar.json («العملات الرقمية»…) و`academy` من `academyView`.
- **M2Y-Education الحقيقي:** **112 شاشة** (75 route + **20 حاسبة كلها بمسار `/engineering/<slug>` وcontrols** + 17 simulator) · عناصر تفاعلية **197** (كانت 35) · **صفر عناوين فاسدة** · صفر Route Groups · صفر مجلدات بنية كشاشات · فخاخ حقيقية في شاشات المادة (كيمياء) وشروحات البنوك للشهادات المتاحة.

### حدود صادقة (ما لم يُختبر هنا يحتاج جهاز المالك)
- البقية الصادقة في GLM: 8 views بلا قسم في ar.json ومكوناتها تُبنى بخرائط وقت التشغيل (`smart-confluence/market-depth/v82/sniper/currency/gold/backtesting/ai-analysis`) — عنوانها معرّف الـ view بnote صادق، وبعضها بلا عناصر قابلة للاستخراج ساكناً (خرائط render ديناميكية) — بلا تخمين.
- 31 view في GLM لا تزال بلا عناصر تفاعلية مُستخرجة: أزرارها تُبنى بـ `array.map()` وقت التشغيل — الاستخراج الساكن الأمين لا يخترعها؛ تُكتشف حياً في التسجيل عبر events.json.
- فخاخ exam-tip مرتبطة بشاشات المادة ذات المقطع الحقيقي فقط (`/school/chemistry/tools` ← كيمياء) — شاشة الدرس الديناميكية `/school/[subject]/[unitSlug]` تُبقي ملاحظة صادقة أن النصوص تعتمد على المادة المحلولة.
- التسجيل الحي (Playwright) ووضع `llm` كما في Wave 9A: يحتاجان جهاز المالك — لم يتغيّرا في 9A.1.

---

## Wave 9A — محرك Code-to-Walkthrough-to-Video (هذا التسليم)

### المخرج 9A.1 — مستكشف الشاشات الحتمي `core/inspector/` (0 VRAM / قراءة فقط / 0 شبكة)
- **`schema.py` (180 سطراً):** عقد `ScreenBlueprint` الموحد (source_id/brand_id/screen_id/title_ar/route_or_hash/kind ∈ spa_view|app_route|simulator|calculator/visible_texts_ar/interactive_controls{role,label,selector_hint,action_type}/visual_features/source_files) + أدوات التحليل المشتركة الحصرية (Rule 28): استخراج النصوص العربية الحرفية · `parse_interactive_controls` (aria-label/placeholder/نصوص أزرار JSX حقيقية — selector_hint بمحرك `text=` حصراً عند وجود نص فعلي) · `detect_visual_features` (chart/canvas/svg/table/form/cards من توكنز الكود الحقيقية) · `validate_blueprint` رفض صارم.
- **`glm_inspector.py` (176 سطراً):** يقرأ `src/lib/valid-views.ts` (القائمة الكانونية VALID_VIEWS — 68 view فعلياً في `5e84c1a`) + `messages/ar.json` (486 مفتاحاً) + `src/modules/<module>/` + `src/app/page.tsx` — عناوين من أقسام ar.json ومجموعات nav المتداخلة (market-pulse/stock-dna/portfolio/education) والباقي معرّف الـ view الحرفي مع note صادق · مطابقة الوحدات بالأجزاء (view «liquidity-radar» → مجلد «radar» الفعلي) · مسارات app-route الحقيقية (`/` + `/insights`) — **تم التحقق على نسخة GLMinvestment الحقيقية: 70 شاشة (68 SPA + 2 route)**.
- **`m2y_edu_inspector.py` (186 سطراً):** 75 مسار `page.tsx` بعناوين metadata الحقيقية + محاكيات `src/domains/engineering/simulators/` مربوطة بمسارات page.tsx الفعلية (plc→/engineering/simulators/plc …) + حاسبات calculators/ + سجل `SIMULATIONS` الحقيقي (id/titleAr/descriptionAr/params[].labelAr كمزلقات حقيقية) — **تم التحقق على M2Y-Education-Platform الحقيقي (d9af14f): 102 شاشة (75 route + 20 simulator + 7 calculator)**.
- **`registry.py` (89 سطراً):** `inspect_project(source)` تختار المحوّل من معرّف المصدر فعلياً وتتحقق من workspace_path وتعيد JSON نظيفاً — رفض صريح لمصادر غير مدعومة أو بلا مسار.

### المخرج 9A.2 — مخطط السكريبت + الحركات `core/director/shotlist_planner.py` (263 سطراً)
- **وضعان:** `deterministic` (0s/0 VRAM — لقطات من عناصر الـ Blueprint حصراً: goto الشاشة + نقر ≤3 عناصر لها selector حقيقي + تمرير عند وجود جدول/كروت/رسم + ختام) و`llm` عبر دالة محادثة **محقونة** تعمل حصراً داخل بروتوكول `VRAMBaton` في الخلفية (رفض صريح لأي استدعاء مباشر — دستور المادة 3).
- **إسقاط الـ selectors المخترعة إلزامي:** `validate_and_filter_actions` — كل selector/label يجب أن يكون في `interactive_controls` أو goto مطابق لـ route_or_hash؛ المخترع يُسقَط بتحذير عربي موثّق، وgoto لمضيف خارجي يُرفض (حماية SSRF من التصميم)، وlabel حقيقي بلا selector يُنفَّذ كـ wait مراقبة بصدق.
- **حراس الصدق الكانونيون:** نصوص GLM عبر `validate_glm_public_copy` (ضرب الوقف/الستوب + دومين invist.m2y.net غير القانوني) ونصوص M2Y عبر `validate_m2y_education_copy` — المخالفة تستبدل نصها بديلاً محايداً مع تحذير موثّق.
- **تدقيق حراس فعلي أثناء Wave 9A:** اكتُشفت وثُقّلت فجوة في الحارس الكانوني لمح connector M2Y — النمط `ذكاء\s*اصطناعي` كان يُسرب صيغة التعريف **«الذكاء الاصطناعي»** (الأكثر شيوعاً بالعربية!). أُصلح بأقل تعديل (`(?:ال)?ذكاء\s*(?:ال)?اصطناعي`) في `core/connectors/m2y_education.py` حصراً — الحارس الآن يمسكها فعلاً (متحقق منه بالتشغيل).

### المخرج 9A.3 — مسجل الشاشة مع `events.json` `core/capture/walkthrough_recorder.py` (269 سطراً)
- **Rule 28 حرفياً:** يوسّع `LiveCaptureDriver` (اكتشاف chrome-headless-shell المحلي + جلسة storage_state + viewport محاذاة الفيديو + `webm_to_mp4`) بلا تكرار أي سطر من live_capture — يضيف حصراً: `element_bbox/hover/fill/click_selector` + انتظار ذكي لأول svg/canvas/table.
- **تنفيذ فعلي عبر Playwright** (`record_video_dir`) على أصل `live_url` المسجل حصراً (`resolve_origin` + `resolve_route_url` لكل goto) — الخروج `outputs/<brand>/walkthroughs/<source_id>/<timestamp>/`: فيديو `walkthrough.mp4` (h264 yuv420p إن توفر ffmpeg وإلا webm بصراحة) + **`events.json`** بعقد كامل {shot_id,t_ms,action,selector,ok,bbox,note_ar} لكل خطوة + نسخة shotlist.json المنفذة.
- **فشل صادق:** عنصر غائب في DOM الحي = `ok:false` بسبب عربي واضح والجولة تكمل — لا نجاح كاذب ولا نقرة مختلقة + `cut_shot_clips` يقطع مقطعاً لكل لقطة من توقيتات الأحداث الحقيقية عبر ffmpeg (يغيب بصدق عند غياب ffmpeg).

### المخرج 9A.4 — راوتر API + جسر المحرر اليدوي
- **`backend/routers/walkthrough.py` (197 سطراً):** `GET /api/walkthrough/blueprints/{source_id}` · `POST /plan` (deterministic|llm — وضع llm يمر عبر `VRAMBaton`: تحميل واحد ثم تفريغ فوري) · `POST /record` (متزامن عمداً — مقيد بـ 8 لقطات ليبقى تحت مهلة البروكسي 180s، موثّق في docstring) · `POST /open-in-editor` — مسجل في `backend/server.py` بأقل تعديل (import + include).
- **`core/director/editor_bridge.py` (141 سطراً):** يحوّل (ShotList + events.json + مقاطع اللقطات) إلى مستند `AdProjectDoc` مطابق لعقد المحرر حرفياً — مدد المشاهد من توقيتات الأحداث الفعلية (shot_t_start_ms→shot_end)، نص النطق `narration=tts_text` لكل مشهد، مقاطع الفيديو كعناصر `mediaKind:'video'` بروابط `/api/outputs`، ونقاط الزوم من أفعال النقر الحقيقية — ما غاب يُذكر بتحذير صادق بلا اختراع.

### المخرج 9A.5 — لوحة الواجهة `WalkthroughLabPanel.tsx` (352 سطراً)
- تبويب خامس نظيف **«معمل الجولات»** في `page.tsx` (دون كسر التبويبات الأربعة الموجودة) بلوحة emerald/teal/amber/rose: اختيار المشروع → «استكشف الشاشات من الكود» (بطاقات الشاشات بالعناوين والعناصر والسمات) → اختيار شاشة ← «خطّط السكريبت + الحركات» مع **تعديل نص النطق لكل لقطة** قبل التسجيل → «سجّل الشاشة الحية» مع معاينة فيديو فورية وملخص أحداث ✓/✗ → «افتح في المحرر اليدوي» عبر `normalizeAdProjectDoc` + `onOpenInEditor` الموجودة.

### المخرج 9A.6 — الاختبار الدخاني + تحديث بوابات التحقق
- **`scripts/test_wave9a_walkthrough_smoke.py` (424 سطراً) = 46/46 نجاح:** fixtures بنفس بنية المشروعين (SPA + ar.json + modules / App Router + simulators + سجل SIMULATIONS) · إسقاط selector مخترع وgoto خارجي وفعل flying بتحذيرات · وضع llm بلا عصا يرفض صراحة وLLM بمخرجات مخترعة يفشل بالسبب · حراس الصدق (ضرب الوقف في GLM + «الذكاء الاصطناعي» بالتعريف في M2Y بعد إصلاح الفجوة) · جسر المحرر بعقد AdScene/AdElement صارم وتوقيت 4500→8000ms = 105 فريم · تسجيل بلا متصفح بسائق محقون (بلا فيديو بصدق) · الراوتر المسجل وتبويب الواجهة · صفر أسرار/مسارات شخصية/ألوان ممنوعة.
- **`package.json`:** أُضيفت ملفات Wave 9A العشرة إلى قائمة `check:python` حصراً (لا تبعيات جديدة إطلاقاً — حماية الباقة).

### التحقق (تشغيل فعلي في بيئة نظيفة)
- `python3 scripts/test_wave9a_walkthrough_smoke.py` = **46 نجاح / 0 فشل**.
- `bun run check:all` = **0 أخطاء** (`py_compile` لـ 65 ملفاً شاملاً الجدد + `remotion-engine tsc` + `studio-ui tsc`).
- `bun run build` = **نجاح كامل** (`/` بحجم 374 kB — prerendered static).
- **استكشاف حقيقي مُتحقَّق منه:** المحولان قُرئا فعلياً على نسختي GLMinvestment (68 view + `/` + `/insights`) وM2Y-Education-Platform @ `d9af14f` (75 route + 20 simulator + 7 calculator) بقراءة فقط إطلاقاً — بلا أي تعديل في المشرعين.

### حدود صادقة (ما لم يُختبر هنا يحتاج جهاز المالك)
- التسجيل الحي الفعلي (Playwright + chrome-headless-shell) والريندر عبر `VRAMBaton` يحتاجان جهاز المالك (RTX 4000 + LMStudio + `.venv-gpu`) — البنية كاملة واختبار المسجّل هنا تم بسائق محقون بنفس العقد، وحراسات الغياب تعرض أسباب النقص بدل ادعاء نجاح.
- وضع `llm` في التخطيط يحتاج LMStudio على جهاز المالك — الدالة محقونة عبر العصا والفشل صريح برسالة عربية في بيئة بلا LMStudio.
- تنسيق الـ 16:9 داخل البطاقات: مسار تسجيل desktop يسجل 1920×1080 ويُعرض داخل مشاهد 1080×1920 بـ contain — صادق بلا قص.

---

## Wave 8 — المحرر اليدوي بمستوى CapCut (التسليم السابق)

### المخرج 8.1 — العقد الموحد `UnifiedSceneSchema` + التخطيط الحر في `SceneReel.tsx` (توافق خلفي 100%)
- **`scene.schema.ts`:** حقول اختيارية بالكامل داخل `UnifiedSceneSchema`: `textLayout` (xPct/yPct/widthPct/fontSize/color/bgColor/stroke/align) · `mediaLayout` (xPct/yPct/widthPct/heightPct/fit/zoom/motion: ken-burns-in|out + pan-left|right) · `bgStyle` (solid|gradient|blur-media + color/color2) · `transitionIn` (none|fade|slide-left|slide-right|zoom|wipe) + `transitionSec` (0.45 افتراضياً) · `mediaKind` (image|video) — كلها `.strict()` بنطاقات محددة، وغيابها = السلوك القديم حرفياً.
- **`components/SceneVisualLayer.tsx` (جديد، 225 سطراً):** التطبيق الفعلي الحتمي 100% — خلفية مموّهة `blur(28px)` من نفس صورة المشهد (بلا فراغ ميت للصور الأفقية)، طبقة وسائط `<OffthreadVideo>/<Img>` بالموضع والحجم النسبي مع `mediaTransform()` **المصدر الوحيد** لرياضيات الحركة (Rule 28)، طبقة نص بحدود `-webkit-text-stroke` عند `stroke: true`، وانتقال دخول لكل مشهد خلال أول `transitionSec`.
- **`SceneReel.tsx`:** يطبّق الطبقات الحرية عند وجود الحقول (bgStyle يغلب على الخلفية، mediaLayout يرسم الوسائط ويحل محل تأثيرات الصور لمنع الرسم المزدوج، textLayout يرسم النص الحر) — والانتقال لكل مشهد `transitionIn` يتجاوز `settings.transition` — لأن نفس المكوّن يعمل في المعاينة (`@remotion/player`) والريندر (`MP4`) فالتطابق 100% تلقائي.
- **`effects/props.ts` (جديد، 85 سطراً):** `buildEffectProps` انتقل من SceneReel ليُعاد استخدامه حصراً من طبقة المحرر أيضاً (مصدر واحد — Rule 28) + `DATA_DRIVEN_EFFECTS` + `IMAGE_EFFECTS`.

### المخرج 8.2 — طبقة السحب والتكبير المباشر على الكانفاس
- **`InteractiveCanvasOverlay.tsx` (جديد، 265 سطراً):** React Pointer Events أصلية 100% (صفر مكتبات — حماية باقة الإنترنت) تركب فوق `@remotion/player` في `StudioEditor` مع زر تشغيل/إيقاف وضع التحرير: النقر لتحديد عنصر النص أو الصورة/الفيديو · سحب لأي مكان يحدّث xPct/yPct لحظياً (0–100%) · مقبض زاوية للتكبير (widthPct/heightPct أو fontSize للنص) · أزرار سريعة فوق الكانفاس (توسيط أفقي · ملء الشاشة للصورة · أعلى/وسط/أسفل للنص · إعادة ضبط) · التزام واحد عند رفع الزر (خطوة تراجع واحدة — نفس نمط PreviewStage المثبت ضد كراش React #185: rAF على DOM أثناء السحب بلا setState).
- **`PreviewStage.tsx`:** خاصيتان اختياريتان `overlay` + `hideSelectionBox` (إخفاء صندوق السحب القديم عند تفعيل الوضع الجديد — منع الازدواج).

### المخرج 8.3 — لوحة الخصائص الكاملة + ترتيب المشاهد + الصوت والموسيقى + التصدير
- **`SceneVisualInspector.tsx` (جديد، 350 سطراً — بالضبط):** 3 تبويبات: **النص والصوت** (نص الشاشة + نص النطق + حجم خط slider + لون نص/خلفية + حدود سوداء + محاذاة + **«🎙️ ولّد الصوت المصري من النص (Habibi-TTS)»** يختار صوتاً من `media/voices/`) · **الصورة/الفيديو والحركة** (رفع صورة/فيديو للمشهد + cover/contain + زوم 100%–180% + حركة: ثابت/زوم للداخل/للخارج/يمين/يسار) · **المؤثرات والانتقالات والخلفية** (كل مؤثرات السجل مصنّفة بالعربية + `transitionIn` بستة أنماط ومدته + `bgStyle` لون صلب/تدرّج/مموّه من الصورة مع منتقي ألوان وعينات — ألوان الفيديو داخل الكانفاس حرّة وألوان إطار التطبيق emerald/teal/amber/rose حصراً).
- **`SceneOrderPanel.tsx` (جديد، 206 سطراً):** ترتيب المشاهد «مين قبل مين» بـ ▲/▼ + سحب وإفلات HTML5 + إضافة/تكرار/حذف + تعديل مدة كل مشهد بالثانية (يغيّر `durationInFrames` نفسه — متزامن تماماً مع `@xzdarcy/react-timeline-editor`) + موسيقى من `media/music/` أو رفع + شريط مستوى الصوت (Auto-Ducking) + بطاقة نسخة التصدير باسمها ومسارها وزر تحميلها.
- **`GenericAdReel.tsx` (توافق خلفي 100%):** مشهد المحرر يكتسب حقولاً اختيارية (`narration/text/subtext/effect/data/image/bgStyle/transitionSec` + انتقالات slide-left|slide-right|wipe) · `AdImageElement` يدعم `mediaKind:'video'` عبر `<OffthreadVideo muted>` + `motion`/`zoom` بنفس رياضيات `mediaTransform` · `AdTextElement` يدعم `stroke` — وطبقة **`EditorEffectLayer.tsx` (جديد، 77 سطراً)** ترسم أي مؤثر من السجل فوق الخلفية وتحت العناصر (المؤثرات الرسومية بلا بيانات حقيقية تعرض رسالة صدق عربية — Rule 27).
- **`backend/server.py`:** **`POST /api/pipeline/editor-tts`** يأخذ نصوص المشاهد + `voice_file` من `media/voices/` (حل آمن بلا اجتياز مسارات — رفض 422 صادق عند غياب النص)، يفرّغ الـ LLM عبر `VRAMBaton` ثم `synthesize_scene_aligned_audio` (صوت لكل مشهد + مدد فعلية بالميللي ثانية + معايرة Auto-Ducking + ترجمات متطابقة) ويعيد رابط الصوت ومدد المشاهد — **مع حماية symlink `.venv-gpu` (لا `.resolve()`)** · نسخ الفيديو النهائي تلقائياً إلى **`media/export/<timestamp>_editor.mp4`** في مسار `editor-render` (فشل النسخ لا يُسقط الرندر — موثّق بصراحة) + مجرى تحميل `/api/editor-exports` + تجهيز ملفات مكتبة التسويق (`media/music`) للرندر.
- **`StudioEditor.tsx`:** يركّب الألواح الثلاثة الجديدة + معالجات النسب 0–100% ↔ بكسل اللوحة 1080×1920 + تتبع مهمة editor-tts (تحديث مدد المشاهد من الصوت الفعلي + تحميل الصوت على المعاينة فوراً) + `doc.voiceoverUrl` جديد يصل المعاينة والرندر بنفس المصدر.

### المخرج 8.4 — زر الجسر الذهبي من «مدير التسويق» إلى «المحرر اليدوي»
- **`content-factory-storyboard.ts`:** `buildEditorDocFromDirectorPack` يحوّل مشاهد المخرج (beat/tts_text/screen_text/subtext_ar) إلى مستند محرر — النصوص منسوخة حرفياً ونص النطق `narration = tts_text` (Rule 27).
- **`MasterpieceDirectorPanel.tsx`:** زر **«✏️ افتح الفكرة في المحرر اليدوي»** في بطاقة المراجعة السريعة وبطاقة النتيجة الجاهزة، ينتقل فوراً لتبويب المحرر محمّلاً بكل المشاهد · التمرير عبر `page.tsx` → `MarketingDirectorHub.tsx` (`onOpenInEditor`).

### التحقق (تشغيل فعلي)
- `scripts/test_wave8_editor_smoke.py` = **93/93**: تحليل Zod حقيقي (tsc يجمع + node يشغّل) للمشهد الجديد بكامل الحقول الست والمشهد القديم بنمط Wave 3 (توافق خلفي 100%) + رفض `xPct=500` · **TestClient حقيقي**: HTTP 422 فعلي لنصوص فارغة ورفض اجتياز مسارات ملف الصوت · حماية symlink `.venv-gpu` · كل مكوّنات Wave 8 وميزاتها · نسخ media/export · صفر `/home/` وأسرار وindigo/violet/purple في الواجهة · **بقاء كل مؤثرات السجل الأساسية (24) بلا حذف أو ازدواج**.
- `bun run check:all` = **0 أخطاء** (`py_compile` + `remotion-engine tsc` + `studio-ui tsc`) · `bun run build` = **نجاح كامل**.
- حدود صادقة: الرندر الحي يتطلب جهاز المالك (`.venv-gpu` + chromium المحلي) — بنية `editor-tts` والتصدير كاملة وحراسات الغياب تعرض أسباب النقص بدل ادعاء.

---

## Wave 7.5 — حزمة الستايلات المصرية الأربعة + منع التكرار البصري (التسليم السابق)

### المخرج 7.5.1 — حزمة الستايلات الأربعة في `core/render/styles/` (SRP — ملف مستقل لكل ستايل)
- **`core/render/styles/__init__.py` (72 سطراً):** سجل `VISUAL_STYLES` الرسمي (الستايلات الأربعة بتسمية ووصف عربي لكل واحد) + `resolve_style()` نقطة التوجيه الوحيدة (المجهول/الفارغ يسقط إلى `agency_kinetic` بصدق) + `style_label_ar()`.
- **`core/render/styles/_shared.py` (129 سطراً):** مصدر الحقيقة الوحيد (Rule 28) — `ASPECT_SIZES` + `resolve_style_dna` (نُقلتا من hyperframes_runner وإعادة تصديرهما للتوافق) + `normalize_captions_words` + `prepare_ctx(spec)` السياق الموحّد (timing/captions/beats/audio/brand/`source_label_ar`/`browser_url`) + `wrap_html` هيكل المستند الوحيد المتوافق مع `hyperframes lint/render` + `TIMELINE_CONTRACT_JS` عقد `window.__timelines.main` الحتمي بنسخة واحدة تُحقن في كل الستايلات.
- **`viral_photo_clean.py` (129 سطراً) — «🖼️ ريل بصري نظيف»:** الصورة/اللقطة ملء الشاشة 100% بلا أي علب أو شارات أو كاريوكي فوقها (صفر `karaoke`/`brand-badge`/`scene-card`)، زوم سينمائي حتمي 1.0→1.08، لقطة 16:9 داخل ريل 9:16 تظهر كاملة `object-fit:contain` مع خلفية مموّهة من نفس الصورة (`blur(30px)` تنفس أعمق)، وعنوان عربي ضخم (سطران كحد أقصى `-webkit-line-clamp:2`) في الثلث العلوي فقط: أبيض نقي `#ffffff` بحدود سوداء سميكة `-webkit-text-stroke` وظل واضح — ومشهد بلا وسائط يظهر بخلفية زمردي داكنة بصدق (Rule 27).
- **`editorial_infographic.py` (222 سطراً) — «📊 إنفوجرافيك تحليلي»:** خلفية داكنة بخطوط قطرية فخمة `repeating-linear-gradient(135deg)` بظلال زمردي/تيل (صفر أزرق)، ترويسة براند يميناً + تسمية فئة يساراً + خط تقدم كهرماني متوهج يمتد مع الزمن، أيقونات SVG خطية كهرمانية مضمّنة لكل نوع مشهد (hook/pain/proof/quiz/cta)، أرقام مُبرزة بالكهرماني عربي/غربي، بطاقتا مقارنة `pain_contrast`/`vs` (زمردي للصحيح، وردي للخطأ في الوجع وكهرماني في المقارنة)، دعم `scene.image`/`video` بإطار أنيق، وسطر مصدر صادق أسفل الشاشة (`source_label_ar` يمرره الموجّه لكل براند — والغائب اسم البراند فقط).
- **`browser_spotlight.py` (213 سطراً) — «🌐 متصفح شرح تفاعلي»:** إيقاع خلفيات يتناوب تلقائياً داكن `#0a0f0d` ↔ ورق كريمي `#f4f1ea` ↔ زمردي غني `#064e3b` مع لون نص بأعلى تباين، عنوان بكلمة واحدة مضاءة في مستطيل Pill (زمردي/كهرماني بالتناوب — الكلمة الأطول حتماً)، موك-أب متصفح بشريط عنوان صادق (`browser_url` لكل براند: `invest.m2y.net`/`m2y.net/simulators` — والغائب `localhost` محايد) + `scene.image` أو `<video muted playsinline>` مُزامَن حتمياً + مؤشر سهم كهرماني ينبض بـ `Math.sin` حتمي، وكاريوكي سطر واحد بالكلمة النشطة داخل Pill متزامن مع `captions_words.json` + توقيع براند صغير.
- **`hyperframes_templates.py` (297 سطراً):** أصبح ستايل `agency_kinetic` عبر `build_kinetic_html(ctx)` من السياق الموحّد (نفس التركيبة الأصلية حرفياً — الكاريوكي الهرموزي والـ Beat Sync سليمان) والعقد الحتمي من `_shared` (بلا نسخة ثانية).
- **`hyperframes_runner.py` (188 سطراً):** `build_hyperframes_html` نقطة التوجيه الرسمية — `prepare_ctx(spec)` ثم `resolve_style(spec["visual_style"])` والافتراضي `agency_kinetic`، و`composition.json` يسجل `visual_style` فعلاً.

### المخرج 7.5.2 — محرك التدوير الذكي بلا تكرار بصري
- **`egypt_calendar.py`:** `record_production` يحفظ `visual_style` الآن؛ `last_visual_style_for_brand(brand)` يقرأ ستايل آخر فيديو للبراند؛ **`pick_next_visual_style(brand, column, requested)`**: الطلب الصريح من الأربعة يُعاد كما هو، و«auto» يختار من ترتيب مناسب للعمود (`simulator_ad`/`saas_feature` → متصفح ثم ريل نظيف؛ `school_trap`/`cert_quiz` → إنفوجرافيك ثم وكالة؛ `liquidity_radar` → ريل نظيف ثم إنفوجرافيك) **مع استبعاد ستايل آخر فيديو لنفس البراند من `outputs/marketing_memory.json`** — لا تكرار مرتين متتاليتين أبداً — وخرائط الصدق `BRAND_SOURCE_LABEL`/`BRAND_BROWSER_URL` (glm: رادار السيولة — invest.m2y.net · m2y: بنك محتوى M2Y Education).
- **`director.py`:** `DirectorStartRequest.visual_style: Literal["auto", الأربعة] = "auto"`، الحل في `_continue_production` (يُبث في الكونسول «الستايل البصري المختار: …» مع سبب الطلب/التدوير) وتمريره للـ spec مع المصدر الصادق وعنوان المتصفح، ويسجل في النتيجة (`visual_style` + `visual_style_label_ar`) والذاكرة التسويقية — **مع إصلاح NameError تراكمي (`render_engine` غير معرّف) كان يُسقط كل إنتاج مكتمل منذ `d7e37b9`**.
- **`marketing.py` + `batch_runner.py`:** `RunRequest.visual_style` بنفس الـ Literal، `_produce_item` يحل الستايل لكل عنصر (عمود العنصر + ذاكرة البراند) ويبثه ويمرره للـ spec ويشهد في الذاكرة التسويقية بعد الإنتاج الفعلي — فالتدوير يعمل عبر مسار الحملات أيضاً.

### المخرج 7.5.3 — الواجهة: مبدّل الستايلات 100% بالماوس
- **`CampaignStyleBar.tsx`:** قسم «الستايل البصري (Wave 7.5)» أعلى شريط الحملة: 🎲 تلقائي (بدون تكرار) · 🖼️ ريل بصري نظيف · 📊 إنفوجرافيك تحليلي · 🌐 متصفح شرح تفاعلي · ⚡ وكالة حركي — بألوان الهوية حصراً + `VisualStyleSwitcher` مُتحكَّم به + `VISUAL_STYLE_OPTIONS`/`styleLabelAr` مشتركة.
- **`use-marketing.ts`:** `visual_style` في `MarketingOptions` (افتراضي auto) فيُمرر تلقائياً في `RunRequest` من الطابور التسلسلي.
- **`MasterpieceDirectorPanel.tsx`:** المبدّل داخل غرفة الفيديو المتقن + بطاقة النتيجة تعرض «🎨 الستايل الذي اختاره المخرج: …» فعلياً.

### التحقق (تشغيل فعلي)
- `scripts/test_wave7_5_styles_smoke.py` = **60/60**: توليد أوفلاين 100% للستايلات الأربعة (عقد `window.__timelines.main` + صفر روابط خارجية/CDN + صفر ألوان محرّمة indigo/blue/violet/purple) + علامات كل ستايل الفريدة (contain+bgfill+Ken Burns، قطرية+أيقونات SVG+مصدر صادق، خلفيات متناوبة+Pill+موك-أب بعنوان ممرّر) + محرك التدوير بذاكرة حقيقية مؤقتة (لا تكرار متتالٍ + الطلب الصريح كما هو + الافتراضي حسب العمود) + قبول/رفض 422 لنماذج الطلبات + `write_composition` ينسخ assets فعلاً ويسجل visual_style + **`hyperframes lint` حقيقي بلا أخطاء** على تركيبة browser_spotlight + صفر مسارات منزلية/أسرار وعدم لمس `.venv-gpu`.
- رجعي كامل: Wave 2 = 17 · Wave 3 = 15 · Wave 4 = 49 · Wave 5 = 41 · Wave 6 = 47 · Wave 7 = **53/53** — صفر فشل (لا شيء انكسر) · `bun run check:all` = **0 أخطاء** · `bun run build` = **نجاح كامل**.
- ملاحظة صادقة: التجميع في بيئة نظيفة بلا GPU/LMStudio/Habibi — الرندر الفعلي 1080×1920 للستايلات الجديدة على عتاد المالك كما في كل الـ waves السابقة.

## Wave 7 — التصوير الحي التلقائي قبل الريندر + نص العينة + ZIP الموبايل

### المخرج 7.1 — `ensure_live_demo_asset` + فيديو Walkthrough في Screen-Studio
- **`core/marketing/live_demo_resolver.py` (جديد، 145 سطراً):** فحص أحدث لقطة/فيديو للبراند في `outputs/<brand>/captures/**` (الكانوني) و`outputs/capture_*` (يُنسَب عبر manifest.brand_id فقط — لا نسبة أعمى)، الحديث (< 6 س) يعاد فوراً `fresh=False`، وإلا تصوير حي أوتوماتيكي عبر `live_capture.run_screenshots` (viewport mobile محاذي للريلز) ببث التقدم `job.emit("capture", ...)`، وغياب `live_url`/فشل الشبكة = `kind="none"` + `warning_ar` صادق بلا كسر الريندر. مربوط في `_continue_production` (يحوّل اللقطة لمشاهد live_product_demo كصورة أو الفيديو لـ `scene["video"]`) وفي `resolve_live_demo_image` (تفويض كامل).
- **`hyperframes_templates.py`:** مشهد فيديو داخل إطار Screen-Studio عبر `<video id="ss-vid-N" muted playsinline preload="auto">`، وفي `build_timeline_js` مزامنة حتمية كل فريم: `currentTime = now - sc.start` (مقصوصة على مدة الفيديو، بفرق > 34ms فقط، مع pause إجباري — بلا autoplay ولا صوت)، وبقاء الصورة بـ Focus Zoom كما هي، وCSS مشترك للصورة والفيديو.
- **`hyperframes_runner.py`:** `write_composition` ينسخ أصول image/video حصراً الموجودة فعلاً إلى `assets/` بمسار نسبي (موحّد في `_stage_media_asset`) — أوفلاين 100%.

### المخرج 7.2 — تسريع استنساخ الصوت بنص العينة (ref_text)
- **`audio_director.py`:** مساعد `ref_text_for(ref_audio)` يقرأ `media/voices/<stem>.txt` (حد 400 حرف) و`_run_tts_scene` يمرّره تلقائياً عبر `--ref-text` لـ `generate_voiceover.py` — بلا Whisper.
- **`server.py` + `batch_runner.py`:** `run_voice_stage` يقبل `ref_text` ويضيفه للأمر، و`_produce_item` يكتشف النص ويسجّل «استنساخ أسرع وأدق» + تمريره للمحاولة الاحتياطية أيضاً.
- **`backend/routers/director.py`:** `PUT /api/marketing/voices/{voice_name}/transcript` يحفظ `media/voices/<stem>.txt` مع مُدقّق صارم (regex + رفض `..` وفواصل المسارات + إثبات وجود ملف الصوت نفسه) و`GET /personas/voices` يعيد `voices` بأسماء + `transcript_ar` (مع بقاء `voices_available` قائمة أسماء لتوافق خلفي) — و`MasterpieceDirectorPanel.tsx`: زر «📝 نص العينة» قابل للطي لكل شخصية + حفظ فوري بجانب «جرّب نطق جملة».

### المخرج 7.3 — باقة النشر ZIP للموبايل بنقرة واحدة
- **`core/marketing/export_zip.py` (جديد، 134 سطراً):** `build_publish_zip` عبر `zipfile` القياسية حصراً — الفيديو المُنتَج فعلاً (يفضّل hyperframes ثم الأحدث) + `thumbnail.png` + `subtitles.srt` + **`انشر_هنا.txt`** عربي منظّم: توقيت القاهرة والمنصات الموصى بها + بوست فيسبوك بلا رابط + قسم منفصل «أول كومنت لفيسبوك» بالرابط + كابشن تيك توك/ريلز وسؤال التفاعل + يوتيوب/Shorts + لينكدإن + تليجرام (تنسيق حصراً — النصوص من publish_kit بعد حراس الصدق، بلا توليد نص جديد). بلا MP4 = `FileNotFoundError` صادق.
- **نقطتا تحميل:** `GET /api/marketing/director/{run_id}/export-zip` و`GET /api/marketing/campaigns/{campaign_id}/items/{item_id}/export-zip` — `FileResponse application/zip` و404 عربي صادق إن لم يُنتج الفيديو بعد — وأزرار «📦 تحميل باقة النشر (ZIP للموبايل)» في بطاقة النتيجة المتقنة وبطاقة الجاهز للنشر.

### التحقق (تشغيل فعلي)
- `scripts/test_wave7_smoke.py` = **53/53**: صدق المُحلّل بلا live_url وإعادة اللقطة الحديثة بلا شبكة؛ فيديو Screen-Studio مُزامَن أوفلاين ونسخه إلى assets/؛ حفظ النص فعلاً + رفض `../` عبر HTTP والمُدقّق المباشر + `transcript_ar` في الاستجابة + التمرير التلقائي `--ref-text` في الطبقات الثلاث؛ فحص الأرشيف فعلياً بـ `zipfile.ZipFile` (انشر_هنا.txt + «أول كومنت لفيسبوك» + توقيت القاهرة + البوست بلا رابط والكومنت بالرابط الكنسي) + نقطتا التحميل 200 و404 الصادق؛ الحفاظ على symlink `.venv-gpu` بلا فكّ + صفر مسارات منزلية/أسرار/ألوان محرّمة.
- رجعي: Wave 6 = **47/47** (لا شيء انكسر) · `bun run check:all` = **0 أخطاء** · `bun run build` = **نجاح 4/4** (358 kB).
- ملاحظة صادقة: التجميع هنا في بيئة نظيفة بلا GPU/LMStudio/Habibi — مسار الصوت والرندر الفعلي على عتاد المالك كما في كل الـ waves السابقة، وكل الحراسات تعرض أسباب النقص بدل فشل صامت.

## Wave 6 — عقل الوكالة المصرية + الصوت أولاً + غرفة الفيديو المتقن (هذا التسليم)

### المخرج 6.1 — عقل الوكالة من 4 مراحل + حلقة الناقد والإصلاح الذاتي
- **`core/marketing/egyptian_prompts.py` (جديد):** الشخصيات الأربع الحقيقية (`ibn_el_balad` على القهوة → liquidity_radar/saas_feature، `ostaz_shater` → school_trap، `mohandes_mawqe3` → simulator_ad، `coach_interview` → cert_quiz) بجمهور ووجع ونبرة لكل واحدة، و`BANNED_CLICHES` (12 عبارة خواجاتي محرّمة)، والحارس الحتمي **`audit_egyptian_script`**: يرفض الخواجاتي + حروف إنجليزي/رموز في `tts_text` + «ذكاء اصطناعي/AI» على M2Y + «وقف الخسارة/ستوب» على GLM + أي رقم خارج Fact Pack. وقوالب البرومبتات الأربعة بالعامية الصارمة: الاستراتيجي (فكرة واحدة من الذاكرة)، حلبة الـ 5 هوكات (فائز ≤ 9 كلمات)، الكاتب ثنائي الطبقة (`tts_text` منطوق مصري كلمات كما تُنطق بلا إنجليزي ↔ `screen_text` 3-5 كلمات + الرقم النظيف)، والناقد القاسي (لهجة 25 + أول ثانيتين 20 + صدق 25 + نطق 15 + وحدة/CTA 15، والمعيار 85).
- **`core/marketing/egyptian_director.py` (جديد):** `run_creative_stages` — تحميل النموذج **مرة واحدة** عبر `VRAMBaton.load_llm` ثم أربع استدعاءات streaming متتالية بلا unload بينها (والتفريغ في `finally` فقط — بروتوكول العصا)، بث كل خطوة وتوكن للكونسول الحي مع فحص `cancel_event`، و**حلقة إصلاح ذاتي حتى 3 محاولات**: score<85 أو عيب حتمي ← العيوب تعود للكاتب ويعيد الصياغة. وضع `deterministic`: حزمة متوافقة بنفس البنية فوراً (0s/0VRAM بلا أي رقم). الحالة كاملة تُحفظ في `outputs/director_runs/<run_id>.json`.

### المخرج 6.2 — توقيت الصوت أولاً بالميللي ثانية
- **`core/marketing/audio_director.py` (جديد):** `synthesize_scene_aligned_audio` — مقطع Habibi-TTS لكل مشهد من `tts_text` (عملية مراقَبة مسجّلة بالـ Job مع بث stdout وإلغاء فوري)، قياس المدة الفعلية بـ ffprobe بالميللي ثانية وتحديث `scene["duration_sec"]` + وقفة نَفَس 0.20s، دمج FFmpeg concat ثم `mastering.py` (قص صمت + -14 LUFS + Auto-Ducking مع الموسيقى — والسقوط للخام موثّق)، وترجمات `captions_words.json`/`subtitles.srt` **متطابقة مع توقيت كل مشهد** (توزيع حتمي داخل المشهد ثم إزاحة مجمّعة). ربط `live_product_demo` بأحدث لقطة حية موجودة فعلاً أو بصراحة بلا لقطة.
- **`hyperframes_templates.py`:** نوعان بصريان جددان بألوان الهوية حصراً أوفلاين 100%: **`quiz_countdown`** (عدّاد دائري متوهج amber) و**`pain_contrast`** (زوج خاطئ/صحيح rose/emerald).

### المخرج 6.3 — الذاكرة التسويقية + تقويم التوقيت المصري
- **`core/marketing/egypt_calendar.py` (جديد):** الذاكرة في `outputs/marketing_memory.json` (record/get_recent_memory/is_topic_recent — منع تكرار السهم/السؤال/المحاكي/الهوك)، و`recommend_egypt_slot` بتوقيت `Africa/Cairo` بالسياسات المعلنة حرفياً (radar أحد–خميس 8:30/3:30، saas جمعة/سبت 8-10:30 م، school يومياً 8:30-11:30 م، simulator أحد–خميس 5:30-7:30 م، cert خميس/جمعة 7-10 م) مع المنصات بالترتيب لكل عمود.
- **`publish_kit.py`:** `build_egypt_publish_kit` — فيسبوك بوست قصة **بلا رابط** + حقل مستقل **`first_comment_ar`** بالرابط الكنسي والـ CTA، تيك توك/ريلز كابشن قصير + سؤال تفاعل، يوتيوب عنوان بحث مصري، لينكدإن/تليجرام نبرة مهنية + توصية الوقت المصري — كل النصوص عبر نفس حراس الصدق.

### المخرج 6.4 — التوجل الصغير + الأصوات بالشخصيات + غرفة الواجهة
- **`backend/routers/director.py` (جديد، مسجّل في server):** `POST /start` (يقبل brand/column/llm_mode/render_engine/voice_engine/voice_file/music_file/style_ref و**`pause_after_script`** — مع الوقفة يفرّغ الـ VRAM ويقف على `awaiting_approval` ويرسل الحزمة والتوقيت)، `POST /{run_id}/approve` (هوك مختار أو مشاهد معدّلة ثم الصوت المتزامن ← اللقطة الحية ← الريندر ← الغلاف ← الباقة ← الذاكرة)، `GET /runs` و`GET /{run_id}`، و`GET/PUT /api/marketing/personas/voices` (حفظ في `config/voice_personas.local.json` — أُضيف إلى `.gitignore`)، و`POST /api/marketing/voices/audition` (عينة نطق مصرية ~4 ثوانٍ بعد تفريغ LLM بروتوكول العصا).
- **`MasterpieceDirectorPanel.tsx` (جديد، أعلى تبويب مدير التسويق):** براند + مبدّل وضع العقل + توجل «أوتوماتيك كامل ⇄ وقفة مراجعة» + زر «🏆 اصنع فيديو متقن»، بطاقة مراجعة (درجة الناقد + الهوكات الخمسة كأزرار + تحرير نص أي مشهد + «موافق — كمّل صوت وريندر»)، بطاقة نتيجة (معاينة فيديو + توصية التوقيت المصري + تبويبات المنصات مع نسخ «أول كومنت لفيسبوك» بنقرة)، ولوحة Persona↔Voice مع «جرّب نطق جملة» — كلها 100% بالماوس بألوان emerald/teal/amber/rose.

### التحقق (تشغيل فعلي)
- `bun run check:all` = **0 أخطاء** · `bun run build` = **نجاح 4/4**.
- `scripts/test_wave6_smoke.py` = **46/46**: الحارس يرفض كل المخالفات الخمس ويقبل الصادق؛ الحزمة الحتمية فورية بلا إنجليزي في tts_text؛ مسار التوجل كاملاً (start → awaiting_approval + VRAM idle → approve بهوك مختار → فشل صادق واضح بغياب `.venv-gpu` — بيئة بلا صوت CUDA هنا والاختبار على العتاد عند المالك)؛ التقويم المصري للأعمدة الخمسة + الذاكرة تمنع التكرار؛ `first_comment_ar` بفيسبوك بالرابط الكنسي خارج البوست؛ الشخصيات الأربع + الملف المحلي مستبعد من Git (git check-ignore)؛ القوالب البصرية الجديدة أوفلاين؛ وصفر مسارات `/home/` وصفر ألوان محرّمة.
- رجعي: Wave 4 = **49/49**، Wave 5 = **41/41** (لا شيء انكسر).

---
## Wave 5 — الكونسول الحي + مبدّل السرعة + قوالب الوكالات (هذا التسليم)

### المخرج 5.1 — الكونسول الحي + Streaming حقيقي + إيقاف فوري يفرّغ الـ VRAM
- **`core/vram_baton.py`:** `get_gpu_telemetry()` (used/free/total + `gpu_util_pct` عبر nvidia-smi — والنسخة الوحيدة للقياس مع توافق كامل لـ `get_gpu_vram_mb`) + **`chat_stream_and_release()`**: بث التوكنات الحي عبر LMStudio SSE (`stream: True`) مع `on_token(chunk, {tokens, tok_per_sec, elapsed_sec, model})`، فحص `cancel_event` مع كل سطر وإغلاق فوري و`unload_all_llms()` في `finally`، ودعم `reasoning_effort/gpu_ratio ("max" أو رقم)/context_length` حسب وضع السرعة. غياب CLI الـ `lms` أصبح سقوطاً صادقاً برسالة عربية (RuntimeError) بدل انهيار خام.
- **`backend/jobs.py`:** `Job.cancel_event` + خاصية `cancelled` + سجل عمليات فرعية `register_process/unregister_process` + **`force_cancel(unload_fn)`**: إنهاء كل العمليات (terminate ثم kill بعد ثانيتين) + تفريغ LMStudio + عصا الـ VRAM إلى idle + بث حدث `cancelled`. أنواع الأحداث الموثّقة: `stage | token | stdout | gpu | done | error | cancelled`.
- **`backend/server.py`:** `POST /api/jobs/{id}/force-stop` (ينفّذ force_cancel + يُرجع telemetry وBaton) و`POST /api/vram/force-unload` (طوارئ الشريط العلوي) و`/api/vram` أصبح يضم telemetry. كل العمليات الطويلة صارت **Popen مراقَب** يبث أسطره لحظياً (`kind="stdout"`) مع فحص الإلغاء: توليد الصوت Habibi-TTS، رندر Remotion، ورندر HyperFrames (في runner). `/api/pipeline/script` و`/api/pipeline/auto` يدعمان `llm_mode`.
- **الواجهة:** `use-live-console.ts` (حالة موحّدة: توكنات/tok-per-sec/GPU%/VRAM/مرحلة/سجل + استطلاع /api/vram كل 3 ثوانٍ) + **`LiveConsoleDrawer.tsx`**: درج أسفل الشاشة يفتح تلقائياً مع أي مهمة (من مدير التسويق ومصنع اليوم عبر `page.tsx`)، يعرض البث الحي وسجل stdout، وزر `rose` بارز «إيقاف فوري وتفريغ الـ VRAM» يعمل فعلاً (مع زر نسخ السجل ومسح/تصغير).

### المخرج 5.2 — مبدّل سرعة النماذج (fast / quality / deterministic)
- **`config/studio.config.json`:** قسم `llm_modes` بالقيم المختبرة على كارت المالك: `fast` (qwen2.5-7b · gpu max · 8192 · ~46.9 tok/s)، `quality` (gpt-oss-20b · 0.45 · reasoning_effort low · بث حي)، `deterministic` (بلا LLM · 0 VRAM).
- **الخلفية:** `RunRequest.llm_mode: Literal[...] = "fast"` + `batch_runner.script_for_mode()`: الحتمي يبني سكريبت الحقائق فوراً (`elapsed_sec: 0` + `vram_after.used_mb: 0` بلا تحميل أي نموذج) وfast/quality تمر عبر `chat_stream_and_release` ببث التوكنات لـ job — وسقوط صادق للحتمي عند فشل LMStudio.
- **الواجهة:** `LlmModeSwitcher` (⚡ سريع ~5 ثوانٍ · 🧠 جودة عالية بث حي · ⚙️ حتمي فوري 0 VRAM) مشترك بين `CampaignStyleBar.tsx` و`DailyFactoryHub.tsx` (تعريف واحد في `commercial-presets.ts` — Rule 28) مع تلميح النموذج/السرعة، ويُرسل مع كل طلبات السكريبت/الطابور.

### المخرج 5.3 — قوالب HyperFrames بمستوى الوكالات + `hyperframes beats`
- **`core/render/hyperframes_beats.py`:** `run_hyperframes_beats(music)` — ضربات حقيقية + bpm من `hyperframes beats` عبر المتصفح المحلي، كاش `<stem>_beats.json` بجانب الموسيقى، وقائمة فارغة + رسالة صادقة عند أي فشل (لا يكسر الريندر أبداً).
- **`core/render/hyperframes_templates.py`:** الطبقة البصرية الوحيدة (Rule 28): **Kinetic Typography** (ظهور كلمات متدرج 60ms stagger)، **إطار Screen-Studio** (نافذة macOS بثلاث نقاط + ظل عميق + منظور خفيف + Ken Burns zoom)، **كاريوكي هرموزي** (توهج amber + scale للكلمة النشطة)، **Beat Sync** (نبض الخلفية `on-beat` مع أقرب ضربة حقيقية)، شريط تقدم علوي متوهج، وشبكة خلفية ديناميكية — كلها `window.__timelines.main` حتمي أوفلاين 100% (صفر CDN) متوافق مع `hyperframes render` وdata-width/height.
- **`hyperframes_runner.py`:** `build_hyperframes_html` يفوّض للقوالب مع توقيع متوافق تماماً + **lint قبل الرندر** + الرندر Popen مراقَب يبث تقدم الفريمات للكونسول وينهى فورياً عند الإيقاف + `beats_sec` تمر تلقائياً من batch_runner عند اختيار موسيقى.
- **`studio_library.analyze_style_reference`:** قياس `avg_cut_sec` الفعلي من قائمة `cuts` الحقيقية التي يرجعها `hyperframes measure` (مع fallback ffprobe الموثق).

### التحقق (تشغيل فعلي)
- `bun run check:all` = **0 أخطاء** (py_compile شامل للملفات الجديدة + tsc للمحرك والواجهة) — و`bun run build` = **نجاح كامل 4/4**.
- `python3 scripts/test_wave5_smoke.py` = **41/41** بأدلة حقيقية: telemetry + force_cancel يقتل `sleep` حقيقياً ويبث token/cancelled؛ توقيع chat_stream والفشل الصادق بلا LMStudio؛ RunRequest يقبل الأوضاع الثلاثة ويرفض «turbo»؛ سكريبت حتمي فوري 0s/0VRAM يجتاز حارس الصدق؛ HTML تجاري فيه `__timelines.main` + Screen-Studio + BEATS + كاريوكي + progress + kinetic وصفر روابط خارجية وصفر ألوان ممنوعة؛ `hyperframes beats` على نغمة sine حقيقية (أو fallback موثق) + قياس الإستايل بفيديو مؤقت؛ TestClient على `/api/vram` (telemetry) و`/api/vram/force-unload` وforce-stop لمهمة حية بدأت بـ `llm_mode=deterministic`؛ وصفر مسارات `/home/` صلبة.
- رجعي: `test_wave4_smoke.py` = **49/49** (لا شيء انكسر)، وصفر `indigo/violet/purple` في `studio-ui/src/`.

---
## Wave 4 — مدير التسويق الحي لشركة M2Y (هذا التسليم)

التحويل الكامل لـ ContentStudio إلى مدير التسويق الحقيقي للمشروعين (`GLMinvestment / invest.m2y.net` و`M2Y-Education-Platform`) — من الفكرة إلى الحملة الأسبوعية إلى الطابور التسلسلي إلى باقة النشر، **صفر تبعيات جديدة** (hyperframes 0.10.79 كان مثبتاً + Python stdlib/fastapi فقط) ومسارات المشاريع من سجل المصادر حصراً (لا مسارات شخصية — Rule 61).

### المخرج 4.1 — الموصلات العميقة + حراس الصدق (`core/connectors/`)
- **`m2y_education.py` (قراءة فقط):** جرد الشهادات الـ 7 (أسئلة `exam-bank.json` الحقيقية + بطاقات `flashcards.json` + `manifest.json`)، دروس `content/school/{math,physics}` مع الفخاخ الامتحانية من كتل `exam-tip`، واكتشاف المحاكيات (`plc/spice-lab/logic/ac-pipe-lab/kinetic-lab/mechanical-civil`) والأدوات المجانية — كل رقم من ملف مقروء فعلياً.
- **حارس M2Y الإلزامي `validate_m2y_education_copy()`:** يمنع أي وعد «ذكاء اصطناعي / AI / AI-powered / مدعومة بالذكاء» ويوجّه للصياغة الصادقة (محركات علمية حتمية في المتصفح).
- **`glm_investment.py`:** نبض السوق + رادار السيولة حي عبر `brands/invist_egx/adapter.py` + منجزات `worklog.md` المقروءة.
- **حارس GLM الإلزامي `validate_glm_public_copy()`:** منع لغة ضرب الوقف/الستوب نهائياً + توحيد CTA على `invest.m2y.net` (رفض invist/أي نسخة، مع www) + رفض الأرقام بلا حزمة حية (الدومين القانوني نفسه مستثنى من فحص الأرقام).

### المخرج 4.2 — مخطط حملة الأسبوع (`core/marketing/campaign_planner.py`)
- خطة حتمية 0-VRAM من **7–14 عنصر متوازن** عبر 5 أعمدة تجارية (محاكي حي / سؤال شهادة / فخ ثانوية / رادار سيولة / جولة SaaS) من المحتوى المكتشف، وتعبئة قوالب تحريرية صادقة عند غياب المصادر — كل عنوان يمر عبر الحارس قبل الحفظ في `outputs/campaigns/<id>.json`، مع خطاف `polish_titles_with_llm` اختياري عبر VRAMBaton يرفض مخرجاته إذا خالفت الحراس.

### المخرج 4.3 — الطابور التسلسلي + الأغلفة + باقة النشر (`core/marketing/`)
- **`batch_runner.py`:** العناصر المختارة **واحداً تلو الآخرى حصراً**: تقاط حي (بمصدر مسجّل) → سكريبت LLM عبر `VRAMBaton` (وسقوط حتمي صادق من الحقائق عند غياب LMStudio) → تفريغ VRAM (≥6000MiB قبل أي صوت CUDA) → صوت (Habibi Clone عبر `--ref-audio` من `media/voices` أو Edge-TTS 0-VRAM) → هندسة إذاعية + Auto-Ducking + كاريوكي + SRT → رندر Remotion أو HyperFrames وفق Style DNA → `thumbnail.png` → `publish_kit.json` بعد الحراس. بث SSE لحظي + إيقاف آمن بين العناصر + سجل نجاح/فشل صادق لكل عنصر.
- **`thumbnail_gen.py`:** `ffmpeg frame grab` حقيقي (0 VRAM) بمقاسات 1080×1920 / 1280×720 / 1080×1080 مع `render-still.mjs` احتياطاً — لا صورة وهمية.
- **`publish_kit.py`:** باقة 4 منصات (`tiktok_reels / youtube / facebook_linkedin / telegram`) من نصوص المشروع نفسها، الحراس مطبقون على كل النصوص، و`send_to_telegram()` بضغطة المالك الصريحة فقط — بلا `TELEGRAM_BOT_TOKEN/CHAT_ID` يفشل برسالة صادقة (صفر رسائل وهمية).

### المخرج 4.4 — مكتبة الوسائط + استنساخ الصوت + HyperFrames
- **`core/media/studio_library.py`:** المجلدات الموحدة (`style-reference / voices / music / raw-video / export`) برفع آمن (امتداد/حجم/منع اجتياز مسارات) و`default_egy.mp3` مضمون ديناميكياً من المرجع المعتمد، و**Style DNA حقيقي**: `hyperframes measure` (بمتصفح chrome-headless-shell المحلي) بسقوط `ffprobe` موثّق → `style_dna.json` (duration/aspect/avg_cut/pacing/palette/motion/caption_zone) بجوار الفيديو.
- **`remotion-engine/generate_voiceover.py`:** `--ref-audio / --ref-text` لاستنساخ صوت مخصص (override صريح، غياب الملف = خطأ واضح) — و`backend/server.py: run_voice_stage` أصبح يدعم `voice_engine: habibi_clone | edge_tts` بإعادة استخدام نفس خط الهندسة/الكاريوكي بالكامل (Rule 28 — بلا نسخة ثانية).
- **`core/render/hyperframes_runner.py`:** تركيبة HTML+CSS+JS ذاتية الاكتفاء (RTL بخط Cairo، حركة CSS بتوقيت Style DNA، كاريوكي كلمة بكلمة من `captions_words.json`، صوت مضمّن، staging الصور إلى `assets/`) تُرندر عبر `./node_modules/.bin/hyperframes render` مع `PUPPETEER_EXECUTABLE_PATH/CHROME_PATH` المحلي — وفشل = `hyperframes lint` + رسالة عربية صادقة (Rule 27) والنسخة النهائية تُنسخ إلى `media/export/`.

### المخرج 4.5 — غرفة قيادة «مدير التسويق» (`studio-ui`)
- **`backend/routers/marketing.py`** مركّب في `server.py` تحت `/api/marketing`: overview/library/upload/file/analyze-style + campaigns CRUD + run(SSE)/cancel + PATCH item + publish-telegram.
- **تبويب أول جديد `مدير التسويق`** (`page.tsx`): بطاقتا المشروعين بحالة اتصال حية وعدادات حقيقية + «ولّد خطة حملة الأسبوع» (7/10/14) + **`CampaignStyleBar`** (اختيار ريل مرجعي + «تحليل الإستايل» يعرض الإيقاع/القطع + صوت مذيع بمعاينة صوتية + رفع كليب + موسيقى + مفتاحا المحركين) + **لوحة الحملة** (فلاتر الكل/دليل الاستثمار/M2Y/جاهز/منشور + checkboxes + سجل حي + إيقاف آمن) + **`PublishKitCard`** (مشغل فيديو + معاينة غلاف + تحميل MP4/SRT/PNG بنقرة + تبويبات المنصات بنسخ فوري + إرسال تليجرام + «تم النشر ✓») — كل تفاعل بنقرة، صفر كتابة، وألوان `emerald/teal/amber/rose` حصراً.

### التحقق (تشغيل فعلي)
- `bun run check:all` = **0 أخطاء** (py_compile شامل للملفات الجديدة + tsc لـ remotion-engine وstudio-ui) — من أول تشغيل.
- `bun run build` = **نجاح كامل** (Compiled successfully + 4/4 static pages) — وصفر `indigo/violet/purple` في `studio-ui/src/`.
- `python3 scripts/test_wave4_smoke.py` = **49/49** بأدلة حقيقية: الحارسان يمنعان كل الأنماط الممنوعة، فيديو مرجعي مؤقت (ffmpeg) حُلّل إلى Style DNA حقيقي ثم نُظّف، تركيبة HyperFrames سليمة RTL/Cairo/كاريوكي/ألوان هوية، حملة متوازنة على المشروعين (7–14، ≥3 أعمدة، حراس ✓)، باقة 4 منصات + فشل تليجرام الصادق بلا env، وTestClient على 11 نقطة `/api/marketing` (overview/library/voices/analyze/generate/detail/PATCH/telegram/cancel/DELETE) — **بلا أي كتابة في أي مشروع خارجي**.

---

## Wave 3 — القفزة التجارية ومستوى الوكالات (سابقاً)

### المخرج 3.1 — هندسة الصوت الإذاعية + Auto-Ducking (`core/audio/mastering.py` — 226 سطراً)
- **FFmpeg خالص — 0 VRAM بالتصميم**: قص الصمت الميت بنعومة (`silenceremove` عتبة -45dB مع حفظ 120/180ms لحماية حروف العربية) → معايرة البث العالمي **EBU R128** (`loudnorm=I=-14:TP=-1.5:LRA=11`) **بتمريرين** (تمرير قياس + تطبيق خطي؛ عند فشل تحليل القياس: تمرير واحد ديناميكي **مُعلَن بصدق** في warnings).
- **Auto-Ducking**: دمج موسيقى خلفية (loop عبر `stream_loop`) مع `sidechaincompress` (threshold=0.03/ratio=8/attack=20ms/release=350ms) — الموسيقى تنخفض تلقائياً ~16–18dB عند كلام المذيع وترتفع بنعومة في الوقفات؛ المزج `amix duration=first:normalize=0` ينتهي مع نهاية الصوت بالضبط.
- المخرج: `voice_mastered.mp3` داخل مجلد المشروع + `duration_sec` عبر ffprobe؛ **سقوط رشيق صادق**: غياب ffmpeg/فشل أمر = `ok=False` + رسالة عربية — الصوت الخام يبقى أساس التسليم (لا ملف مزيّف إطلاقاً).
- مُربوطة تلقائياً بعد Habibi-TTS في `run_voice_stage` (وعبر `/api/pipeline/auto`) + نقطة مستقلة `POST /api/pipeline/master-audio` (في موجّه `backend/routers/media.py`) تعيد الترجمة على المدة الجديدة بعد القص.

### المخرج 3.2 — ترجمة الكاريوكي كلمة بكلمة + SRT (`core/audio/captions.py` — 201 سطراً + `KaraokeCaptions.tsx` — 150 سطراً)
- **Mode A** (`faster-whisper` مثبّت): محاذاة كلمات حقيقية من الصوت على **CPU حصراً** (`device="cpu", compute_type="int8"` — 0 VRAM).
- **Mode B** (الغائب → الحتمي الأوفلاين): توزيع الكلمات العربية موزوناً بطول الكلمات + وقفات الترقيم (قوية 5 / ناعمة 2) عبر `duration_sec` — معلَّم `mode: "deterministic"` بصدق (Rule 27) و100% قابل للتكرار.
- المخرجات في مجلد المشروع: `captions_words.json` (`[{word, startMs, endMs}]`) + **`subtitles.srt`** بصيغة `00:00:00,000 --> ` القياسية (أسطر 3–5 كلمات تنتهي عند الترقيم القوي).
- **KaraokeCaptions.tsx** (أسلوب CapCut/Hormozi RTL): سطر واحد في المنطقة الآمنة، الكلمة المنطوقة بلون **emerald-400/amber-400** مع `spring()` pop وخلفية حبّة داكنة عالية التباين؛ يُعرض داخل `SceneReel` فوق كل المشاهد **فقط** عند توفر `captionWords` حقيقية (يحل محل `SubtitleOverlay` القديمة — إصلاح طبقي: كانت الترجمة تُرسم تحت خلفيات المشاهد المعتِمة).
- مُربوطة في `/api/pipeline/voice` و`/api/pipeline/auto`: كل مشروع مُصوَّر يحصل تلقائياً على الملفين + `srt_url` في project.json و`/api/outputs` (+ `has_srt`)؛ نقطة مستقلة `POST /api/pipeline/captions` عند تحرير السكربت بعد الصوت.

### المخرج 3.3 — جالب B-Roll التجاري بكاش محلي (`core/media/broll_fetcher.py` — 262 سطراً)
- Pexels/Pixabay عبر **urllib من المكتبة القياسية** (صفر تبعيات جديدة — المادة 4)؛ المفاتيح من البيئة حصراً (`PEXELS_API_KEY`/`PIXABAY_API_KEY` — Rule 61: لا مفتاح داخل أي ملف).
- كاش محلي `outputs/broll_cache/`: ملفات باسم sha1(url) + فهرس JSON لكل استعلام — **الاستعلام المتكرر يحمّل صفر بايت** ويعيد مساراته الجاهزة.
- غياب المفتاح/فشل الشبكة = حالة عربية صادقة + قائمة فارغة — **صفر انهيار وصفر روابط مختلقة** (مُتحقَّق في الاختبار الدخاني).
- نقاط الواجهة: `POST /api/media/broll/search` (بحث + تنزيل للكاش + `public_url` عبر mount /api/outputs) و`POST /api/media/broll/attach` (إرفاق يدوي)؛ وعند `auto_broll=true` في خط الإنتاج تُرفق وسائط الكاش **للمشاهد الخالية من صورة/لقطة فقط** مع staging تلقائي إلى `public/studio/<pid>/` ليفهمه staticFile — وبلا مفتاح رسالة صادقة في سجل الرندر والمشاهد لا تُمس حرفياً.

### المخرج 3.4 — إطار Screen-Studio السينمائي (`ScreenStudioFrame.tsx` — 210 أسطراً)
- إطار نافذة macOS/Studio: خلفية متدرجة داكنة ناعمة (emerald/teal/zinc)، شريط رأس بثلاث نقاط **بألوان الهوية المسموحة** (rose/amber/emerald بدل الأحمر/الأصفر/الأخضر)، ظل عميق، دخول `spring()` ناعم.
- **Zoom Follows the Click**: رياضيات الكاميرا مُعاد استخدامها **كانونياً** من `WalkthroughElement.computeWalkthroughCamera` (Rule 28 — لا نسخة ثانية) + مؤشر ناعم ينزلق بين نقاط النقر (من `walkthrough_manifest.json` عبر `scene.focus.clicks` بحلقة نقر نابضة amber).
- يدعم صوراً **وفيديو** (MP4/WEBM عبر `OffthreadVideo`)؛ بلا وسط = حالة انتظار عربية صادقة (Rule 27).
- مسجّل على العقد الواحد (Rule 73): `'screen-studio'` في `scene.schema.ts` (مع `ScreenFocusSchema` الجديد) + `effects/index.ts` + `SceneReel.buildEffectProps` + **`backend/server.py::SCENE_EFFECTS`** — وعند `screen_studio_frame=true` يستبدل الخلفية `screenshot-frame` في نسخة الرندر فقط (project.json المعتمد لا يُلمس).

### المخرج 3.5 — انتقالات سينمائية + 3 قوالب بنقرة + مفاتيح رسومية
- **انتقالات `fade | slide | wipe` في `SceneReel.tsx`** (بديل فرع «أو» بالتكليف): انتقال دخول حتمي داخل أول 12 فريماً من كل مشهد — **صفر تغيير في رياضيات المدة الكلية** (بلا overlap يكسر مزامنة التعليق الصوتي)؛ `@remotion/transitions` جُرّبت ثم استُبعدت عمداً لأن `TransitionSeries` يقصّر المدة الكلية بالتداخلات — القرار موثق للحفاظ على تزامن الصوت. `settings.transition` في المخطط، `'none'` يحافظ على السلوك القديم حرفياً للتركيبات السابقة.
- **القوالب الثلاثة بنقرة واحدة** (`lib/commercial-presets.ts` مصدر وحيد + `CommercialPresets.tsx`): 🚀 إعلان منتج SaaS (Screen-Studio + كاريوكي + صوت إذاعي) · 📈 ريلز أرقام وترند (9:16 + slide + B-Roll) · 🎓 شرح علمي/هندسي 16:9 (wipe + بدون كاريوكي) — صف مضغوط في `StudioBar` وصف كامل في `DailyFactoryHub`، يضبط المقاس + كل الخيارات دفعة واحدة.
- **مفاتيح اللمسة الرسومية 100%** (حبوب ON/OFF — صفر كتابة): كاريوكي الكلمات · هندسة الصوت الإذاعية · إطار Screen-Studio · B-Roll تلقائي + مبدّل الانتقال (تلاشٍ/انزلاق/مسح/بدون)؛ كلها تتدفق عبر `options` في `/api/pipeline/voice` و`/render` و`/auto` (`RenderOptions` في server.py).
- **زر «تحميل الترجمة SRT»**: بجانب زر تحميل MP4 في مصنع اليوم + في كل صف بصفحة سجل المخرجات (يظهر بصدق فقط عند وجود الملف — `srt_url`/`has_srt` من `/api/outputs`) + شارات «صوت إذاعي» و«SRT».
- إصلاح هوية إضافي: مؤشر آلة الكاتبة كان `#60a5fa` (أزرق — مخالفة المادة 8) → `#34d399` emerald.

### فصل نظيف (SRP)
- `backend/projects_store.py` (load/save project.json — نسخة واحدة حصراً Rule 28، بلا استيراد دائري) و`backend/media_paths.py` (حل مسارات الوسائط الداخلية بمنع اجتياز المسارات)؛ `backend/routers/media.py` (178 سطراً) يحمل نقاط اللمسة التجارية — server.py استقبل التوصيل فقط وارتفع إلى 1247 سطراً.
- كل ملف جديد ≤ 262 سطراً (قيد SRP)؛ `check:python` يغطي 25 ملفاً Python.

### التحقق (تشغيل فعلي — بلا False Positives)
- `bun run check:all` = **0 أخطاء** (`py_compile` على 25 ملفاً + `tsc --noEmit` للمحرك والواجهة) · `bun run build` = **نجاح كامل** (343 kB، 4 صفحات).
- `bun run test:wave3` (`scripts/test_wave3_smoke.py`) = **15 تحقيقاً ناجحاً**:
  - mastering: WAV مولَّد فعلياً (نغمة + صمت ميت طرفين) → `voice_mastered.mp3` **مُتحقَّق بـ ffprobe** (mp3، 1.88s < 2.50s — الصمت قُصّ بنعومة، بلا تحذير single-pass = two-pass EBU R128 نجح)؛ مسار الكتم: مزيج ينتهي مع الصوت (duration=first)؛ بلا ملف → `ok=False` + رسالة + لا مخرجات مختلقة.
  - captions: 18 كلمة عربية بتوقيتات متزايدة داخل 8s بالضبط؛ SRT بـ 6 مقاطع بالصيغة `00:00:00,000 -->` القياسية؛ الوضع الحتمي مُعلَن (whisper غير مثبّت في بيئة التحقق)؛ الملفان مكتوبان فعلياً.
  - broll: بلا مفتاح → ok=False + رسالة عربية + قائمة فارغة؛ `attach_auto_broll` صفر إضافات والمشاهد متطابقة حرفياً قبل/بعد.
  - العقد الواحد: `'screen-studio'` في SCENE_EFFECTS + schema + registry + SceneReel.
- **رندر حقيقي مُتحقَّق بصرياً + ffprobe**: مقطع `SceneReel` 1080×1920 h264 yuv420p 7s/210 فريماً بمشهد `screen-studio` (زوم تتبع النقر + مؤشر ناعم) + مشهد hook + `captionWords` من التوزيع الحتمي + `transition: slide` — الإطارات المستخرجة تُظهر الكاريوكي مُضاءً على الكلمة المنطوقة والإطار الاستوديو كاملاً (أُصلح أثناء التحقق: تكرار نص المشهد فوق الإطار، وطبقة الكاريوكي تحت الخلفيات المعتِمة، وتصادم الفوتر — كلها مُصلَحة ومُعاد التحقق منها برندر جديد).
- حدود صادقة: `faster-whisper` اختياري غير مثبّت في بيئة التحقق (المسار الحتمي شغّال ومُعلَن)؛ B-Roll الفعلي يتطلب مفتاح API على جهاز المالك (حالة الغياب مُتحقَّقة ومُختبَرة)؛ رندر المحرر اليدوي (GenericAdReel) خارج نطاق Wire 3 حرفياً كما في التكليف.

---


## Wave 2 — محرك ربط وقراءة وتصوير كل المشاريع (مكتمل ومُتحقَّق)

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