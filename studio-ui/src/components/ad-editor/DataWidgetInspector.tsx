'use client';
/**
 * DataWidgetInspector.tsx — مفتش عناصر البيانات (Wave 2).
 * ================================================
 * معاينة/تعديل خصائص العناصر الأربعة (شارت/تدفقات/بطاقة سهم/شارة بودكاست):
 * الموضع والحجم، حركة الدخول والتأخير، العنوان، وحذف/نقل العنصر.
 * مفصول عن InspectorPanel حتى لا يتضخم فوق 500 سطر (§4E).
 */
import React from 'react';
import { Trash2, ChevronUp, ChevronDown, BarChart3 } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { NumField } from './InspectorPanel';
import {
  ENTRANCES, DATA_WIDGET_LABELS_AR,
  type AdElement, type AdElementEntrance, type AdDataWidgetElement, type AdPodcastSpeaker,
} from '@/lib/ad-project';

interface DataWidgetInspectorProps {
  el: AdDataWidgetElement;
  onUpdateElement: (patch: Partial<AdElement>) => void;
  onDeleteElement: () => void;
  onMoveElement: (dir: -1 | 1) => void;
}

export const DataWidgetInspector: React.FC<DataWidgetInspectorProps> = (p) => {
  const el = p.el;
  const up = (patch: Partial<AdDataWidgetElement>) => p.onUpdateElement(patch as Partial<AdElement>);
  const isPodcast = el.type === 'data-podcast-badge';
  const hasTitle = el.type === 'data-candlestick' || el.type === 'data-investor-flow';

  return (
    <div className="space-y-3" dir="rtl">
      {/* الرأس: نوع العنصر + نقل/حذف */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-teal-300">
          <BarChart3 className="w-3.5 h-3.5 text-teal-500" />
          {DATA_WIDGET_LABELS_AR[el.type]}
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" className="h-6 w-6 p-0 border-zinc-800 text-zinc-300"
            onClick={() => p.onMoveElement(-1)} aria-label="نقل لأعلى">
            <ChevronUp className="w-3 h-3" />
          </Button>
          <Button variant="outline" size="sm" className="h-6 w-6 p-0 border-zinc-800 text-zinc-300"
            onClick={() => p.onMoveElement(1)} aria-label="نقل لأسفل">
            <ChevronDown className="w-3 h-3" />
          </Button>
          <Button variant="outline" size="sm" className="h-6 w-6 p-0 border-rose-800 text-rose-400"
            onClick={p.onDeleteElement} aria-label="حذف العنصر">
            <Trash2 className="w-3 h-3" />
          </Button>
        </div>
      </div>

      {/* الموضع والحجم — نفس عقود السحب/التحجيم */}
      <div className="grid grid-cols-2 gap-2">
        <NumField label="الموضع X" value={el.x} onChange={v => up({ x: v ?? 0 })} />
        <NumField label="الموضع Y" value={el.y} onChange={v => up({ y: v ?? 0 })} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <NumField label="العرض (px)" value={el.width} min={40} max={2000} onChange={v => up({ width: Math.max(40, Math.floor(v ?? 952)) })} />
        <NumField label="الارتفاع (px)" value={el.height} min={40} max={2000} onChange={v => up({ height: Math.max(40, Math.floor(v ?? 700)) })} />
      </div>

      {/* حركة الدخول + التأخير + الشفافية */}
      <div className="grid grid-cols-2 gap-2 items-end">
        <div className="space-y-1">
          <Label className="text-[10px] text-zinc-400">حركة الدخول</Label>
          <Select value={el.entrance || 'fade'} onValueChange={v => up({ entrance: v as AdElementEntrance })}>
            <SelectTrigger className="h-7 text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
            <SelectContent>{ENTRANCES.map(en => <SelectItem key={en.value} value={en.value}>{en.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <NumField label="تأخير الظهور (فريم)" value={el.delay} min={0} max={600}
          onChange={v => up({ delay: Math.max(0, Math.floor(v ?? 0)) })} />
      </div>
      <NumField label="الشفافية (0-1)" value={el.opacity} min={0} max={1} step={0.05}
        onChange={v => up({ opacity: v })} />

      {/* العنوان (شارت/تدفقات) */}
      {hasTitle && (
        <div className="space-y-1">
          <Label className="text-[10px] text-zinc-400">العنوان</Label>
          <Input dir="rtl" className="h-7 text-[11px] ad-studio-surface border-zinc-800"
            value={el.type === 'data-candlestick' ? el.title : el.type === 'data-investor-flow' ? el.title : ''}
            onChange={e => up({ title: e.target.value } as Partial<AdDataWidgetElement>)} />
          <p className="text-[9px] text-zinc-500">الشموع/التدفقات تظهر كما وردت من البيانات — لا تعديل يدوي للأرقام (Rule 27).</p>
        </div>
      )}

      {/* بطاقة السهم: الاسم والرمز */}
      {el.type === 'data-stock-card' && (
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-[10px] text-zinc-400">اسم السهم</Label>
            <Input dir="rtl" className="h-7 text-[11px] ad-studio-surface border-zinc-800" value={el.nameAr}
              onChange={e => up({ nameAr: e.target.value } as Partial<AdDataWidgetElement>)} />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px] text-zinc-400">الرمز</Label>
            <Input dir="ltr" className="h-7 text-[11px] ad-studio-surface border-zinc-800" value={el.ticker}
              onChange={e => up({ ticker: e.target.value } as Partial<AdDataWidgetElement>)} />
          </div>
        </div>
      )}

      {/* شارة البودكاست: المتحدث الحالي والتسميات */}
      {isPodcast && el.type === 'data-podcast-badge' && (
        <div className="space-y-2">
          <div className="space-y-1">
            <Label className="text-[10px] text-zinc-400">المتحدث الحالي</Label>
            <Select value={el.speaker} onValueChange={v => up({ speaker: v as AdPodcastSpeaker })}>
              <SelectTrigger className="h-7 text-xs ad-studio-surface border-zinc-800"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="host_m">مذيع</SelectItem>
                <SelectItem value="host_f">مذيعة</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input dir="rtl" className="h-7 text-[11px] ad-studio-surface border-zinc-800" value={el.labelM || 'مذيع'}
              onChange={e => up({ labelM: e.target.value } as Partial<AdDataWidgetElement>)} />
            <Input dir="rtl" className="h-7 text-[11px] ad-studio-surface border-zinc-800" value={el.labelF || 'مذيعة'}
              onChange={e => up({ labelF: e.target.value } as Partial<AdDataWidgetElement>)} />
          </div>
        </div>
      )}
    </div>
  );
};
