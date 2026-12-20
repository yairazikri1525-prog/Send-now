import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Accessibility,
  X,
  Type,
  Eye,
  Sun,
  PauseCircle,
  Link2,
  Focus,
  RotateCcw,
  FileText,
  Phone,
  CheckCircle2,
  BookOpen,
  Contrast
} from 'lucide-react';

export interface AccessibilitySettings {
  fontSize: 'normal' | 'large' | 'xlarge';
  highContrast: boolean;
  lightMode: boolean;
  grayscale: boolean;
  highlightLinks: boolean;
  readableFont: boolean;
  stopAnimations: boolean;
  strongFocus: boolean;
}

export const DEFAULT_A11Y_SETTINGS: AccessibilitySettings = {
  fontSize: 'normal',
  highContrast: false,
  lightMode: false,
  grayscale: false,
  highlightLinks: false,
  readableFont: false,
  stopAnimations: false,
  strongFocus: false,
};

interface AccessibilityWidgetProps {
  settings: AccessibilitySettings;
  onChange: React.Dispatch<React.SetStateAction<AccessibilitySettings>>;
  isStatementOpen: boolean;
  onOpenStatement: () => void;
  onCloseStatement: () => void;
  /** Offset from bottom when dashboard notification/layout needs spacing */
  positionClass?: string;
}

export default function AccessibilityWidget({
  settings,
  onChange,
  isStatementOpen,
  onOpenStatement,
  onCloseStatement,
  positionClass = 'bottom-5 left-5',
}: AccessibilityWidgetProps) {
  const [isPanelOpen, setIsPanelOpen] = useState(false);

  // Sync settings directly onto <html> so rem units, focus rings, contrast, and motion rules apply globally
  useEffect(() => {
    const root = document.documentElement;

    if (settings.fontSize === 'large') {
      root.style.fontSize = '18.5px';
    } else if (settings.fontSize === 'xlarge') {
      root.style.fontSize = '21px';
    } else {
      root.style.fontSize = '';
    }

    root.classList.toggle('a11y-high-contrast', settings.highContrast);
    root.classList.toggle('a11y-light-mode', settings.lightMode);
    root.classList.toggle('a11y-grayscale', settings.grayscale);
    root.classList.toggle('a11y-highlight-links', settings.highlightLinks);
    root.classList.toggle('a11y-readable-font', settings.readableFont);
    root.classList.toggle('a11y-stop-animations', settings.stopAnimations);
    root.classList.toggle('a11y-strong-focus', settings.strongFocus);

    return () => {
      root.style.fontSize = '';
      root.classList.remove(
        'a11y-high-contrast',
        'a11y-light-mode',
        'a11y-grayscale',
        'a11y-highlight-links',
        'a11y-readable-font',
        'a11y-stop-animations',
        'a11y-strong-focus'
      );
    };
  }, [settings]);

  // Allow closing drawer or statement modal with Escape key (WCAG keyboard requirement)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isStatementOpen) {
          onCloseStatement();
        } else if (isPanelOpen) {
          setIsPanelOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPanelOpen, isStatementOpen, onCloseStatement]);

  const toggleSetting = (key: keyof Omit<AccessibilitySettings, 'fontSize'>) => {
    onChange((prev) => {
      // High-contrast dark and light modes are mutually exclusive for clear readability
      if (key === 'lightMode' && !prev.lightMode) {
        return { ...prev, lightMode: true, highContrast: false };
      }
      if (key === 'highContrast' && !prev.highContrast) {
        return { ...prev, highContrast: true, lightMode: false };
      }
      return { ...prev, [key]: !prev[key] };
    });
  };

  const resetAll = () => {
    onChange(DEFAULT_A11Y_SETTINGS);
  };

  const activeCount =
    (settings.fontSize !== 'normal' ? 1 : 0) +
    (settings.highContrast ? 1 : 0) +
    (settings.lightMode ? 1 : 0) +
    (settings.grayscale ? 1 : 0) +
    (settings.highlightLinks ? 1 : 0) +
    (settings.readableFont ? 1 : 0) +
    (settings.stopAnimations ? 1 : 0) +
    (settings.strongFocus ? 1 : 0);

  return (
    <>
      <div className={`fixed ${positionClass} z-[90] flex flex-col items-start gap-3`} dir="rtl">
        <AnimatePresence>
          {isPanelOpen && (
            <motion.div
              id="accessibility-panel-dialog"
              role="dialog"
              aria-modal="false"
              aria-label="תפריט התאמות נגישות"
              initial={{ opacity: 0, y: 15, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 15, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className="bg-slate-900 border border-white/15 p-5 rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.75)] w-80 max-w-[calc(100vw-2.5rem)] max-h-[75vh] overflow-y-auto text-right text-white"
            >
              <div className="flex justify-between items-center pb-3 border-b border-white/10 mb-4">
                <div className="flex items-center gap-2">
                  <Accessibility className="w-5 h-5 text-sky-400" aria-hidden="true" />
                  <h2 className="font-extrabold text-sm text-white">תפריט נגישות (ת&quot;י 5568)</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPanelOpen(false)}
                  aria-label="סגור תפריט נגישות"
                  className="text-gray-300 hover:text-white p-1.5 hover:bg-white/10 rounded-lg transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-4">
                {/* Font Size Group */}
                <div>
                  <div className="flex items-center gap-1.5 mb-2 text-xs text-gray-200 font-bold">
                    <Type className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    <span>הגדלת טקסט</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 bg-slate-950/70 p-1 rounded-xl border border-white/10" role="group" aria-label="בחירת גודל טקסט">
                    {(
                      [
                        { id: 'normal', label: 'רגיל' },
                        { id: 'large', label: 'גדול' },
                        { id: 'xlarge', label: 'ענק' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={settings.fontSize === item.id}
                        onClick={() => onChange((prev) => ({ ...prev, fontSize: item.id }))}
                        className={`py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          settings.fontSize === item.id
                            ? 'bg-sky-500 text-slate-950 font-black'
                            : 'text-gray-300 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Toggle Controls */}
                <div className="space-y-1.5" role="group" aria-label="התאמות תצוגה וניווט">
                  {[
                    {
                      key: 'highContrast' as const,
                      label: 'ניגודיות גבוהה (כהה)',
                      icon: Contrast,
                      active: settings.highContrast,
                    },
                    {
                      key: 'lightMode' as const,
                      label: 'תצוגה בהירה / היפוך צבעים',
                      icon: Sun,
                      active: settings.lightMode,
                    },
                    {
                      key: 'grayscale' as const,
                      label: 'מצב גווני אפור (מונוכרום)',
                      icon: Eye,
                      active: settings.grayscale,
                    },
                    {
                      key: 'highlightLinks' as const,
                      label: 'הדגשת קישורים וכפתורים',
                      icon: Link2,
                      active: settings.highlightLinks,
                    },
                    {
                      key: 'readableFont' as const,
                      label: 'גופן קריא ומרווח טקסט מוגדל',
                      icon: BookOpen,
                      active: settings.readableFont,
                    },
                    {
                      key: 'stopAnimations' as const,
                      label: 'עצירת אנימציות ותנועה',
                      icon: PauseCircle,
                      active: settings.stopAnimations,
                    },
                    {
                      key: 'strongFocus' as const,
                      label: 'הדגשת פוקוס ניווט במקלדת',
                      icon: Focus,
                      active: settings.strongFocus,
                    },
                  ].map((control) => {
                    const Icon = control.icon;
                    return (
                      <button
                        key={control.key}
                        type="button"
                        role="switch"
                        aria-checked={control.active}
                        onClick={() => toggleSetting(control.key)}
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          control.active
                            ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                            : 'bg-slate-950/40 border-white/10 text-gray-200 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Icon className={`w-4 h-4 ${control.active ? 'text-sky-300' : 'text-gray-400'}`} aria-hidden="true" />
                          <span>{control.label}</span>
                        </div>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-md font-black ${
                            control.active ? 'bg-sky-500 text-slate-950' : 'bg-white/10 text-gray-300'
                          }`}
                        >
                          {control.active ? 'פעיל' : 'כבוי'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Actions: Accessibility Statement & Reset */}
                <div className="pt-2 border-t border-white/10 space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsPanelOpen(false);
                      onOpenStatement();
                    }}
                    className="w-full py-2.5 px-3 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-300 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <FileText className="w-4 h-4" aria-hidden="true" />
                    <span>הצהרת נגישות מלאה</span>
                  </button>

                  <button
                    type="button"
                    onClick={resetAll}
                    className="w-full py-2 px-3 bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>איפוס הגדרות נגישות</span>
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          onClick={() => setIsPanelOpen((prev) => !prev)}
          aria-expanded={isPanelOpen}
          aria-controls="accessibility-panel-dialog"
          aria-label="פתח תפריט נגישות והצהרת נגישות"
          title="נגישות האתר (ת״י 5568)"
          className="relative bg-slate-900 hover:bg-slate-800 text-sky-400 w-12 h-12 rounded-full shadow-[0_8px_28px_rgba(0,0,0,0.65)] flex items-center justify-center transition-all border border-sky-400/40 cursor-pointer"
        >
          <Accessibility className="w-6 h-6" aria-hidden="true" />
          {activeCount > 0 && (
            <span
              className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-sky-500 text-slate-950 text-[10px] font-black flex items-center justify-center border border-slate-950"
              aria-label={`${activeCount} התאמות נגישות פעילות`}
            >
              {activeCount}
            </span>
          )}
        </button>
      </div>

      {/* Accessibility Statement Modal (הצהרת נגישות תקנית) */}
      <AnimatePresence>
        {isStatementOpen && (
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto"
            dir="rtl"
            onClick={onCloseStatement}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="a11y-statement-title"
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl bg-[#0b1529] border border-sky-500/30 rounded-3xl p-6 md:p-8 text-right text-white shadow-2xl relative max-h-[88vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/10 mb-5">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
                    <Accessibility className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 id="a11y-statement-title" className="text-xl font-black text-white">
                      הצהרת נגישות – Send now
                    </h2>
                    <p className="text-xs text-gray-300 mt-0.5">
                      בהתאם לתקנות שוויון זכויות לאנשים עם מוגבלות (ת&quot;י 5568 / WCAG 2.1 ברמה AA)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onCloseStatement}
                  aria-label="סגור הצהרת נגישות"
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-5 text-sm text-gray-200 leading-relaxed">
                <p>
                  אנו ב־<strong>Send now</strong> רואים חשיבות רבה במתן שירות שוויוני, מכבד ונגיש לכלל המשתמשים, לרבות אנשים עם מוגבלויות, ופועלים להנגשת האתר והמערכת הדיגיטלית בהתאם לתקן הישראלי <strong>ת&quot;י 5568</strong> ולהנחיות <strong>WCAG 2.1 ברמה AA</strong>.
                </p>

                <div className="bg-slate-950/60 border border-white/10 rounded-2xl p-4 space-y-2">
                  <h3 className="font-black text-sky-300 text-sm flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                    <span>התאמות הנגישות המרכזיות שבוצעו באתר</span>
                  </h3>
                  <ul className="list-disc list-inside space-y-1.5 text-xs text-gray-300">
                    <li><strong>ניווט מלא במקלדת:</strong> תמיכה במעבר רציף בעזרת מקשי Tab / Shift+Tab, הפעלת פקדים עם Enter / Space, סגירת חלוניות ב־Escape, וקישור &quot;דלג לתוכן המרכזי&quot; בראש העמוד.</li>
                    <li><strong>תפריט נגישות זמין בכל עמוד:</strong> הגדלת גופן, ניגודיות גבוהה, מצב תצוגה בהיר, גווני אפור, גופן קריא מרווח, הדגשת קישורים, הדגשת סמן פוקוס ועצירת אנימציות.</li>
                    <li><strong>תאימות זום וגלילה:</strong> האתר מאפשר הגדלת תצוגה (Zoom) בדפדפן ובמכשירים ניידים עד 200% ויותר ללא הגבלה.</li>
                    <li><strong>סמנטיקה וקוראי מסך:</strong> הגדרת שפה וכיוון (`lang=&quot;he&quot; dir=&quot;rtl&quot;`), ציוני ARIA, אזורי תוכן מובחנים (`main`, `header`, `footer`, `dialog`) ותוויות נגישות לכפתורים ושדות טפסים.</li>
                    <li><strong>כיבוד העדפות מערכת:</strong> תמיכה אוטומטית בהגדרת הפחתת תנועה במערכת ההפעלה (`prefers-reduced-motion`).</li>
                  </ul>
                </div>

                <div className="bg-amber-500/10 border border-amber-500/25 rounded-2xl p-4 text-xs text-amber-200 space-y-1.5">
                  <h3 className="font-black text-amber-300 text-sm">סייגים ורכיבי צד ג&apos;</h3>
                  <p>
                    אנו ממשיכים לשפר ולתחזק את נגישות המערכת באופן שוטף. ייתכן שחלונות או ממשקים חיצוניים המוטמעים או נפתחים באמצעות צד שלישי (כגון מסכי אימות חיצוניים של Google או ספקי סליקה עתידיים) אינם בשליטתנו הישירה וכפופים להצהרות הנגישות של אותם ספקים.
                  </p>
                </div>

                <div className="bg-slate-950/60 border border-sky-500/20 rounded-2xl p-4 space-y-2.5 text-xs">
                  <h3 className="font-black text-white text-sm">פרטי רכז/ת נגישות ופניות</h3>
                  <p className="text-gray-300">
                    נתקלתם בבעיית נגישות באתר או זקוקים להתאמה או מסמך בפורמט נגיש? נשמח לסייע ולטפל בפנייה בהקדם:
                  </p>
                  <div className="space-y-1.5 text-gray-200 font-medium">
                    <div><strong>רכז נגישות:</strong> Send - now</div>
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                      <span><strong>טלפון:</strong> <a href="tel:0559349841" dir="ltr" className="text-sky-400 underline">0559349841</a></span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-gray-400 pt-2 border-t border-white/10">
                  <span>תאריך עדכון ההצהרה: 15.11.2026</span>
                  <button
                    type="button"
                    onClick={onCloseStatement}
                    className="px-4 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-black rounded-xl text-xs cursor-pointer"
                  >
                    סגירה
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
