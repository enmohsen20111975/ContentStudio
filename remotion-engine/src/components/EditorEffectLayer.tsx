/**
 * EditorEffectLayer.tsx — طبقة المؤثرات (الـ 25) داخل المحرر اليدوي (Wave 8).
 * ============================================================
 * يسمح لكل مشهد في مستند المحرر (AdScene) باختيار أي مؤثر من سجل
 * effects/index.ts — يُرسم كطبقة كاملة فوق الخلفية وتحت العناصر اليدوية
 * (نص/صورة/رسم) في كل من المعاينة (@remotion/player) والريندر (MP4)
 * لأن نفس المكوّن يعمل في المسارين.
 * صدق البيانات (Rule 27): التأثيرات الرسومية (رسوم/عدادات/قوائم) بلا
 * بيانات حقيقية على المشهد تعرض رسالة عربية واضحة — لا أرقام مختلقة.
 */
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { EFFECTS_BY_ID } from '../effects';
import { buildEffectProps, DATA_DRIVEN_EFFECTS } from '../effects/props';
import { resolvePalette } from '../presets/colors';
import type { UnifiedScene } from '../schemas/scene.schema';
import type { AdScene } from '../compositions/GenericAdReel';

const DEFAULT_EDITOR_FONT = "'Cairo','Noto Sans Arabic',system-ui,sans-serif";

/** يبني مشهد موحد مصغّر من محتوى مشهد المحرر الحقيقي (نص/بيانات/صورة كما هي). */
function toUnifiedLike(scene: AdScene): UnifiedScene {
  return {
    id: scene.id,
    type: 'text',
    text: scene.text ?? undefined,
    subtext: scene.subtext ?? undefined,
    data: (scene.data ?? []).map((d) => ({ label: d.label, value: d.value, color: d.color })),
    image: scene.image,
  } as UnifiedScene;
}

/** رسالة صدق داخل الفريم — التأثيرات الرسومية تحتاج بيانات حقيقية. */
const HonestDataHint: React.FC<{ label: string; accent: string }> = ({ label, accent }) => (
  <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', padding: 60 }}>
    <div style={{
      border: `2px dashed ${accent}66`, borderRadius: 20, padding: '28px 40px',
      textAlign: 'center', maxWidth: 780,
    }}>
      <p style={{ color: accent, fontSize: 30, fontWeight: 900, fontFamily: DEFAULT_EDITOR_FONT, margin: 0 }}>
        المؤثر «{label}» يعرض أرقاماً حقيقية فقط
      </p>
      <p style={{ color: '#94a3b8', fontSize: 22, fontWeight: 600, fontFamily: DEFAULT_EDITOR_FONT, marginTop: 12 }}>
        أضف بيانات للمشهد (من عناصر البيانات أو خط الإنتاج) ليُرسم المؤثر — لا أرقام مختلقة هنا.
      </p>
    </div>
  </AbsoluteFill>
);

/**
 * طبقة المؤثر المختار — scene.effect اسم من السجل (الـ 25) وscene.data بيانات
 * حقيقية إن وُجدت. لا تأثير → null (طبقة شفافة بلا أي رسم).
 */
export const EditorEffectLayer: React.FC<{ scene: AdScene }> = ({ scene }) => {
  const effectId = String(scene.effect || '');
  if (!effectId) return null;
  const meta = EFFECTS_BY_ID[effectId as keyof typeof EFFECTS_BY_ID];
  if (!meta) {
    // اسم غير معروف — رسالة صادقة بدل فراغ صامت (لا تخمين)
    return (
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ color: '#f59e0b', fontSize: 28, fontFamily: DEFAULT_EDITOR_FONT }}>
          مؤثر غير معروف: {effectId}
        </span>
      </AbsoluteFill>
    );
  }
  const accent = '#2dd4bf';
  const pal = resolvePalette('dark');
  const themed = { ...pal, accent };
  const needsData = DATA_DRIVEN_EFFECTS.has(effectId) && !(scene.data ?? []).length;
  if (needsData) return <HonestDataHint label={meta.labelAr} accent={accent} />;
  const unified = toUnifiedLike(scene);
  const props = buildEffectProps(unified, meta.id, themed);
  const EffectComponent = meta.component;
  return <EffectComponent {...props} />;
};
