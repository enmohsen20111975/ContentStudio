"""core/inspector/ — مستكشف الشاشات الحتمي من كود المشاريع (Wave 9A — المخرج 1).
================================================================================
قراءة فقط (دستور المادة 2) — 0 VRAM — بلا أي شبكة: كل ScreenBlueprint مستخرج
فعلياً من ملفات المشروع الخارجي (workspace_path) عبر المحوّلات:

- `glm_inspector.inspect_glm` — GLMinvestment (SPA + Hash Routing + messages/ar.json)
- `m2y_edu_inspector.inspect_m2y_education` — M2Y-Education-Platform (App Router
  + simulators + calculators + سجل SIMULATIONS)
- `registry.inspect_project` — البوابة الموحدة التي تختار المحوّل المناسب.

قواعد ملزمة: Rule 27 (صفر بيانات مختلقة) + Rule 28 (أدوات التحليل المشتركة في
schema.py حصراً — لا نسخة ثانية) + SRP ≤ 400 سطر للملف.
"""
