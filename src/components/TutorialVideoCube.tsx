import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play,
  Check,
  Send,
  Upload,
  Menu,
  LogOut,
  Phone,
  MessageSquare,
  Zap,
  MousePointerClick,
  Plus,
  Users,
  Lock,
  Smartphone,
  Delete
} from 'lucide-react';
import sendNowLogo from '../assets/images/send_now_logo_1783803208454.jpg';

const PROMO_SMS_TEXT =
  'מבצע סוף עונה מטורף! 35% הנחה על כל החנות למשך 48 שעות בלבד 🎉 הכניסו קוד: SALE35';

const CLOSING_BANNER_TEXT =
  'ברוכים הבאים לאפליקציית SEND NOW — לחיצה אחת לכמות אנשים בלתי מוגבלת, בואו לשווק את העסק שלכם במינימום השקעה מקסימום פרסום';

const TOTAL_DURATION_MS = 28500;

const HEBREW_KEYBOARD_ROWS = [
  ['פ', 'ם', 'ן', 'ו', 'ט', 'א', 'ר', 'ק'],
  ['ף', 'ך', 'ל', 'ח', 'י', 'ע', 'כ', 'ג', 'ד', 'ש'],
  ['ץ', 'ת', 'צ', 'מ', 'נ', 'ה', 'ב', 'ס', 'ז'],
];

// Double dense wave of 28 smartphone screens bursting after clicking Send
const RECEIVER_PHONES = [
  { id: 1, owner: 'דניאל כ.', delay: 0.01 },
  { id: 2, owner: 'מיכל א.', delay: 0.03 },
  { id: 3, owner: 'יוסי מ.', delay: 0.05 },
  { id: 4, owner: 'נועה ל.', delay: 0.07 },
  { id: 5, owner: 'אורן ש.', delay: 0.09 },
  { id: 6, owner: 'שירה ד.', delay: 0.11 },
  { id: 7, owner: 'איתי ב.', delay: 0.13 },
  { id: 8, owner: 'תמר ג.', delay: 0.15 },
  { id: 9, owner: 'רוני פ.', delay: 0.17 },
  { id: 10, owner: 'מאיה ר.', delay: 0.19 },
  { id: 11, owner: 'עומר ח.', delay: 0.21 },
  { id: 12, owner: 'הילה נ.', delay: 0.23 },
  { id: 13, owner: 'גלעד ו.', delay: 0.25 },
  { id: 14, owner: 'ליאור צ.', delay: 0.27 },
  { id: 15, owner: 'קארין ס.', delay: 0.29 },
  { id: 16, owner: 'אלון ק.', delay: 0.31 },
  { id: 17, owner: 'עדי ט.', delay: 0.33 },
  { id: 18, owner: 'אבי ז.', delay: 0.35 },
  { id: 19, owner: 'ורד פ.', delay: 0.37 },
  { id: 20, owner: 'טל מ.', delay: 0.39 },
  { id: 21, owner: 'ירדן א.', delay: 0.41 },
  { id: 22, owner: 'בן ה.', delay: 0.43 },
  { id: 23, owner: 'אופיר נ.', delay: 0.45 },
  { id: 24, owner: 'יעל ב.', delay: 0.47 },
  { id: 25, owner: 'שחף כ.', delay: 0.49 },
  { id: 26, owner: 'אדם ר.', delay: 0.51 },
  { id: 27, owner: 'עינב ש.', delay: 0.53 },
  { id: 28, owner: 'מתן ל.', delay: 0.55 },
];

export default function TutorialVideoCube() {
  const [hasStarted, setHasStarted] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isEnded, setIsEnded] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);

  const startOrReplay = useCallback(() => {
    setHasStarted(true);
    setIsEnded(false);
    setProgress(0);
    setIsPlaying(true);
  }, []);

  const handleScreenClick = useCallback(() => {
    if (!hasStarted || isEnded) {
      startOrReplay();
      return;
    }
    setIsPlaying((prev) => !prev);
  }, [hasStarted, isEnded, startOrReplay]);

  useEffect(() => {
    if (!hasStarted || !isPlaying || isEnded) return;

    const tickMs = 50;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (tickMs / TOTAL_DURATION_MS) * 100;
        if (next >= 100) {
          setIsPlaying(false);
          setIsEnded(true);
          return 100;
        }
        return next;
      });
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [hasStarted, isPlaying, isEnded]);

  // Continuous tightly coupled phases (zero empty gaps between send -> phone flood -> closing screen)
  const inRegistration = hasStarted && progress < 22;
  const inRealApp = hasStarted && progress >= 22 && progress < 76.5;
  const inPhonesFlood = hasStarted && progress >= 76.5 && progress < 89;
  const inFinalBanner = hasStarted && progress >= 89;

  // Phase A: Registration typed values (business name: שליחת הודעה)
  const bizNameFull = 'שליחת הודעה';
  const emailFull = 'sales@urban-shop.co.il';
  const regBizTyped =
    progress < 3
      ? ''
      : bizNameFull.slice(0, Math.min(bizNameFull.length, Math.floor(((progress - 3) / 6) * bizNameFull.length)));
  const regEmailTyped =
    progress < 9
      ? ''
      : emailFull.slice(0, Math.min(emailFull.length, Math.floor(((progress - 9) / 6) * emailFull.length)));
  const regPasswordCount = progress < 15 ? 0 : Math.min(10, Math.floor(((progress - 15) / 3) * 10));
  const regKeyboardOpen = inRegistration && progress >= 2.5 && progress < 18.2;
  const regButtonPressed = inRegistration && progress >= 19.2;

  // Phase B: Exact Dashboard vertical scrolling & keyboard typing
  const getDashboardScrollY = (): number => {
    if (progress < 34) return 0;
    if (progress < 42) {
      const t = (progress - 34) / 8;
      return -Math.round(t * 265);
    }
    if (progress < 62) {
      return -265;
    }
    if (progress < 69) {
      const t = (progress - 62) / 7;
      return -Math.round(265 + t * 230); // -> -495
    }
    if (progress < 73) {
      const t = (progress - 69) / 4;
      return -Math.round(495 + t * 145); // -> -640
    }
    return -640;
  };

  const dashboardScrollY = inRealApp ? getDashboardScrollY() : 0;
  const excelLoaded = progress >= 28.5;
  const smsKeyboardOpen = inRealApp && progress >= 43 && progress < 62;

  const promoTypedLength =
    progress < 44
      ? 0
      : progress >= 61
      ? PROMO_SMS_TEXT.length
      : Math.floor(((progress - 44) / 17) * PROMO_SMS_TEXT.length);
  const currentPromoText = PROMO_SMS_TEXT.slice(0, promoTypedLength);
  const activeChar =
    regKeyboardOpen && regBizTyped.length > 0 && progress < 9
      ? regBizTyped[regBizTyped.length - 1]
      : smsKeyboardOpen && promoTypedLength > 0
      ? currentPromoText[currentPromoText.length - 1]
      : '';

  const sendButtonClicked = inRealApp && progress >= 74;

  return (
    <section
      aria-label="סרטון הדגמה של האפליקציה"
      className="max-w-3xl mx-auto px-4 sm:px-6 py-8"
    >
      {/* Pure Video Screen Cube (click anywhere on screen to Play / Pause / Replay — no cluttered buttons underneath) */}
      <motion.div
        role="button"
        tabIndex={0}
        aria-label={
          !hasStarted
            ? 'הפעל סרטון הסבר'
            : isEnded
            ? 'הפעל סרטון הסבר מחדש'
            : isPlaying
            ? 'השהה סרטון'
            : 'המשך ניגון סרטון'
        }
        onClick={handleScreenClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleScreenClick();
          }
        }}
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={{ once: true, amount: 0.05 }}
        transition={{ duration: 0.5 }}
        className="w-full rounded-3xl border border-white/15 bg-[#071124] shadow-[0_24px_70px_rgba(0,0,0,0.7)] overflow-hidden select-none cursor-pointer relative h-[390px] sm:h-[420px] flex flex-col focus-visible:outline-2 focus-visible:outline-sky-400"
      >
        {/* PRE-PLAY OVERLAY (Requires clicking the video screen / play icon to start) */}
        {!hasStarted && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center p-5 text-center bg-[#040b18]/85 backdrop-blur-[2px]">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl overflow-hidden border border-sky-400/40 shadow-lg shadow-sky-500/20 bg-[#081225]">
                <img src={sendNowLogo} alt="Send now" className="w-full h-full object-cover" />
              </div>
              <div className="text-right">
                <div className="text-lg font-black text-white leading-tight">Send now</div>
                <div className="text-xs text-sky-300 font-bold">הדגמת שימוש מתוך האפליקציה</div>
              </div>
            </div>

            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#0EA5E9] hover:bg-[#38BDF8] text-white flex items-center justify-center shadow-[0_0_40px_rgba(14,165,233,0.6)] transition-all border-2 border-white/40">
              <Play className="w-8 h-8 sm:w-9 sm:h-9 fill-white mr-1" aria-hidden="true" />
            </div>

            <span className="mt-3 text-xs font-bold text-gray-200">
              לחצו על המסך להפעלת הסרטון
            </span>
          </div>
        )}

        {/* PAUSED MID-VIDEO OVERLAY (Clicking screen pauses; clicking again resumes) */}
        {hasStarted && !isPlaying && !isEnded && (
          <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#040b18]/55 backdrop-blur-[1px]">
            <div className="w-16 h-16 rounded-full bg-[#0EA5E9]/95 text-white flex items-center justify-center shadow-[0_0_30px_rgba(14,165,233,0.6)] border-2 border-white/40">
              <Play className="w-8 h-8 fill-white mr-1" aria-hidden="true" />
            </div>
            <span className="mt-2.5 text-xs font-bold text-white">הסרטון נעצר · לחצו להמשך</span>
          </div>
        )}

        {/* PHASE A: REGISTRATION FORM */}
        {inRegistration && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex-1 flex flex-col items-center justify-start pt-4 px-4 bg-[#071124] relative"
          >
            <div className="w-full max-w-sm bg-[#091224] border border-white/15 rounded-2xl p-4 shadow-2xl text-right space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg overflow-hidden border border-sky-400/35">
                    <img src={sendNowLogo} alt="Send now" className="w-full h-full object-cover" />
                  </div>
                  <span className="text-xs font-black text-white">הצטרפו ל־Send now</span>
                </div>
                <span className="text-[10px] font-bold text-sky-300">הרשמה חדשה</span>
              </div>

              {/* שם העסק: שליחת הודעה */}
              <div className={`rounded-xl px-3 py-1.5 border ${progress >= 2.5 && progress < 9 ? 'border-sky-400 bg-[#0d1c36]' : 'border-white/10 bg-[#050d1c]'}`}>
                <div className="text-[9px] text-gray-400">שם העסק</div>
                <div className="text-xs font-bold text-white min-h-[16px]">
                  {regBizTyped}
                  {progress >= 2.5 && progress < 9 && <span className="inline-block w-0.5 h-3 bg-sky-400 align-middle mr-0.5 animate-pulse" />}
                </div>
              </div>

              {/* אימייל */}
              <div className={`rounded-xl px-3 py-1.5 border ${progress >= 9 && progress < 15 ? 'border-sky-400 bg-[#0d1c36]' : 'border-white/10 bg-[#050d1c]'}`}>
                <div className="text-[9px] text-gray-400">כתובת אימייל</div>
                <div className="text-xs font-mono text-sky-300 text-left min-h-[16px]" dir="ltr">
                  {regEmailTyped}
                  {progress >= 9 && progress < 15 && <span className="inline-block w-0.5 h-3 bg-sky-400 align-middle ml-0.5 animate-pulse" />}
                </div>
              </div>

              {/* סיסמה */}
              <div className={`rounded-xl px-3 py-1.5 border flex items-center justify-between ${progress >= 15 && progress < 18.2 ? 'border-sky-400 bg-[#0d1c36]' : 'border-white/10 bg-[#050d1c]'}`}>
                <div>
                  <div className="text-[9px] text-gray-400">סיסמה</div>
                  <div className="text-xs font-mono text-white tracking-widest min-h-[16px]">
                    {'•'.repeat(regPasswordCount)}
                  </div>
                </div>
                {regPasswordCount >= 8 && (
                  <span className="text-[10px] font-bold text-emerald-400">חזקה ✓</span>
                )}
              </div>

              {/* Submit button */}
              <div className="relative">
                <motion.div
                  animate={{ scale: regButtonPressed ? 0.96 : 1 }}
                  className={`w-full py-2 rounded-xl text-xs font-black text-center ${
                    regButtonPressed
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-gradient-to-r from-sky-400 via-sky-500 to-indigo-500 text-white'
                  }`}
                >
                  {regButtonPressed ? 'נרשמת בהצלחה! נכנס לאפליקציה...' : 'צור חשבון והתחל לשלוח'}
                </motion.div>
                {progress >= 18.2 && !regButtonPressed && (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: -2 }}
                    className="absolute bottom-0 left-1/3 text-amber-300 pointer-events-none"
                    aria-hidden="true"
                  >
                    <MousePointerClick className="w-5 h-5" />
                  </motion.div>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {/* PHASE B: EXACT REAL APPLICATION (Dashboard.tsx replica with live smooth scrolling) */}
        {inRealApp && (
          <div className="flex-1 flex flex-col bg-[#081324] overflow-hidden relative">
            {/* Real Sticky Dashboard Header */}
            <div className="relative z-20 border-b border-white/10 bg-[#142544] px-3 sm:px-4 py-2 flex items-center justify-between gap-2 shrink-0 shadow-lg">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-white/5 border border-sky-500/20 rounded-lg text-sky-400">
                  <Menu className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
                <div className="w-7 h-7 rounded-lg overflow-hidden border border-sky-400/30 bg-[#081225]">
                  <img src={sendNowLogo} alt="Send now" className="w-full h-full object-cover" />
                </div>
                <div>
                  <div className="text-xs font-black text-sky-300 leading-none">Send now</div>
                  <div className="text-[9px] text-gray-300 leading-none mt-0.5">דיוור סמס פשוט וחכם</div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="bg-white/5 border border-white/10 rounded-xl px-2.5 py-1 flex items-center gap-1.5 text-[10px]">
                  <span className="text-gray-300 hidden sm:inline">יתרת הודעות בחשבון:</span>
                  <span className="font-black font-mono text-sky-400 tabular-nums">2,500 SMS</span>
                  <span className="px-1.5 py-0.5 bg-violet-600 text-white font-bold rounded text-[9px]">
                    טען ₪
                  </span>
                </div>
                <div className="hidden sm:block text-right">
                  <div className="text-[9px] text-gray-400 leading-none">מחובר כעת</div>
                  <div className="text-[11px] font-bold text-white leading-tight">שליחת הודעה</div>
                </div>
                <div className="p-1.5 bg-white/5 border border-white/10 rounded-lg text-rose-400">
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
              </div>
            </div>

            {/* Scrollable Real Dashboard Content Track */}
            <div className="flex-1 overflow-hidden relative px-3 sm:px-5 pt-3">
              <motion.div
                animate={{ y: dashboardScrollY }}
                transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                className="max-w-xl mx-auto space-y-4 text-right pb-28"
              >
                {/* REAL CARD 1: 1. הוספת נמענים לשליחה (phone: 0501234567) */}
                <div className="bg-[#142544] border border-white/10 rounded-2xl p-3.5 shadow-xl space-y-2.5">
                  <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5 border-b border-white/10 pb-2">
                    <Phone className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    <span>1. הוספת נמענים לשליחה</span>
                  </h3>

                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div className="bg-[#081224] border border-white/10 rounded-xl px-2.5 py-1.5 text-gray-300">
                      שם הנמען: <span className="text-white font-bold">דניאל כהן</span>
                    </div>
                    <div className="bg-[#081224] border border-white/10 rounded-xl px-2.5 py-1.5 text-gray-300 flex items-center justify-between">
                      <span className="font-mono text-white" dir="ltr">0501234567</span>
                      <Plus className="w-3 h-3 text-sky-400" aria-hidden="true" />
                    </div>
                  </div>

                  {/* Excel / CSV Dropzone */}
                  <div className="border-2 border-dashed border-sky-400/40 bg-[#09152b] rounded-xl p-2.5 text-center space-y-1">
                    <Upload className="w-4 h-4 text-sky-400 mx-auto" aria-hidden="true" />
                    <div className="text-[11px] font-bold text-white">
                      העלאת נמענים (קובץ אקסל או CSV): לקוחות_מועדון.xlsx
                    </div>
                    <div className="w-3/4 mx-auto h-1.5 bg-white/10 rounded-full overflow-hidden">
                      <motion.div
                        initial={{ width: '0%' }}
                        animate={{ width: excelLoaded ? '100%' : '55%' }}
                        className="h-full bg-gradient-to-l from-emerald-400 to-sky-400"
                      />
                    </div>
                  </div>

                  {excelLoaded && (
                    <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between text-[11px]">
                      <span className="font-bold text-gray-200 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                        <span>רשימת נמענים פעילה לשידור</span>
                      </span>
                      <span className="text-emerald-400 font-black tabular-nums">
                        1,240 תקינים ✅
                      </span>
                    </div>
                  )}
                </div>

                {/* REAL CARD 2: 2. כתיבת תוכן ההודעה */}
                <div className="bg-[#142544] border border-white/10 rounded-2xl p-3.5 shadow-xl space-y-2.5">
                  <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5 border-b border-white/10 pb-2">
                    <MessageSquare className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    <span>2. כתיבת תוכן ההודעה</span>
                  </h3>

                  <div className="bg-[#081224] border border-white/10 rounded-xl px-3 py-1.5 flex items-center justify-between text-[11px]">
                    <span className="text-gray-300">מזהה שולח: <strong className="text-white">SEND NOW</strong></span>
                    <span className="flex items-center gap-1 text-[10px] text-rose-400 font-bold">
                      <Lock className="w-3 h-3" aria-hidden="true" /> מאושר
                    </span>
                  </div>

                  {/* Textarea where keyboard types promo message */}
                  <div
                    className={`rounded-2xl p-3 min-h-[82px] border transition-colors ${
                      smsKeyboardOpen
                        ? 'bg-[#0b1830] border-sky-400 shadow-[0_0_20px_rgba(14,165,233,0.2)]'
                        : 'bg-[#081224] border-white/15'
                    }`}
                  >
                    <div className="text-[10px] text-gray-400 mb-1">תוכן הודעת ה־SMS:</div>
                    <p className="text-xs font-semibold leading-relaxed min-h-[36px]">
                      {currentPromoText ? (
                        <span className="text-white">{currentPromoText}</span>
                      ) : (
                        <span className="text-gray-500">הקלידו את תוכן ההודעה...</span>
                      )}
                      {smsKeyboardOpen && (
                        <span className="inline-block w-0.5 h-3.5 bg-sky-400 align-middle mr-0.5 animate-pulse" />
                      )}
                    </p>
                  </div>

                  <div className="flex justify-between items-center bg-[#081224] border border-white/5 rounded-xl px-3 py-1.5 text-[10px]">
                    <span className="text-gray-300 tabular-nums">
                      מספר תווים: <strong className="text-sky-400 font-mono">{promoTypedLength}</strong>
                    </span>
                    <span className="text-emerald-400 font-bold">הודעה רגילה (עד 250 תווים)</span>
                  </div>
                </div>

                {/* REAL CARD 3: תצוגה מקדימה פשוטה של ה-SMS (תצוגה חיה) */}
                <div className="bg-[#142544] border border-white/10 rounded-2xl p-3.5 shadow-xl space-y-2.5">
                  <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5 border-b border-white/10 pb-2">
                    <MessageSquare className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    <span>תצוגה מקדימה פשוטה של ה־SMS (תצוגה חיה)</span>
                  </h3>

                  <div className="bg-[#081224] border border-white/10 rounded-2xl p-3 space-y-2">
                    <div className="flex justify-between text-[10px] border-b border-white/5 pb-1.5">
                      <span className="text-emerald-400 font-bold">נשלח בהצלחה</span>
                      <span className="text-gray-200 font-bold">שולח: SEND NOW</span>
                    </div>

                    <div className="bg-sky-500/15 border border-sky-400/30 rounded-2xl rounded-tr-none p-3 text-xs text-white leading-relaxed min-h-[48px]">
                      <div className="font-semibold">
                        {currentPromoText ? (
                          <span>{currentPromoText}</span>
                        ) : (
                          <span className="text-gray-500 font-normal">תוכן ההודעה יופיע כאן בזמן ההקלדה...</span>
                        )}
                      </div>
                      <div className="text-[10px] text-gray-400 mt-2 pt-1.5 border-t border-white/10">
                        להסרה השב &quot;הסר&quot;
                      </div>
                    </div>

                    <div className="flex justify-between text-[10px] text-gray-400 px-1">
                      <span>חלקים: <strong className="text-sky-400">{promoTypedLength > 0 ? 1 : 0}</strong></span>
                      <span className="tabular-nums">תווים: <strong className="text-sky-400">{promoTypedLength}</strong></span>
                    </div>
                  </div>
                </div>

                {/* REAL CARD 4: 3. מנוע שידור וקצב מהיר -> שלח עכשיו */}
                <div className="bg-[#142544] border border-white/10 rounded-2xl p-3.5 shadow-xl space-y-3">
                  <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-sky-400" aria-hidden="true" />
                    <span>3. מנוע שידור וקצב מהיר</span>
                  </h3>

                  <div className="relative">
                    <motion.div
                      animate={{
                        scale: sendButtonClicked ? [1, 0.94, 1.02, 1] : 1,
                      }}
                      transition={{ duration: 0.28 }}
                      className={`w-full py-3 rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-xl ${
                        sendButtonClicked
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-gradient-to-r from-sky-500 to-blue-600 text-white'
                      }`}
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                      <span>{sendButtonClicked ? 'נשלח לכולם! משגר למכשירים...' : 'שלח עכשיו'}</span>
                    </motion.div>

                    {progress >= 72.5 && !sendButtonClicked && (
                      <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: -3 }}
                        className="absolute bottom-0 left-1/3 text-amber-300 pointer-events-none"
                        aria-hidden="true"
                      >
                        <MousePointerClick className="w-6 h-6" />
                      </motion.div>
                    )}
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        )}

        {/* ON-SCREEN HEBREW MOBILE KEYBOARD (slides up during typing) */}
        <AnimatePresence>
          {(regKeyboardOpen || smsKeyboardOpen) && (
            <motion.div
              key="mobile-keyboard"
              initial={{ y: 160, opacity: 0.5 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 160, opacity: 0 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="absolute bottom-0 inset-x-0 z-30 bg-[#182133]/98 border-t border-white/15 px-2 pt-2 pb-2.5 shadow-[0_-10px_30px_rgba(0,0,0,0.75)] backdrop-blur-md space-y-1.5"
              aria-hidden="true"
            >
              {HEBREW_KEYBOARD_ROWS.map((row, rowIdx) => (
                <div key={rowIdx} className="flex items-center justify-center gap-1">
                  {row.map((keyChar) => {
                    const isPressed = activeChar === keyChar;
                    return (
                      <span
                        key={keyChar}
                        className={`h-7 flex-1 max-w-[34px] rounded-md flex items-center justify-center text-xs font-bold transition-colors ${
                          isPressed
                            ? 'bg-sky-400 text-slate-950 scale-105 shadow-md'
                            : 'bg-[#2a364f] text-white border border-white/5'
                        }`}
                      >
                        {keyChar}
                      </span>
                    );
                  })}
                </div>
              ))}
              <div className="flex items-center justify-center gap-1.5 px-1">
                <span className="h-7 px-3 rounded-md bg-[#222d44] text-gray-300 flex items-center justify-center">
                  <Delete className="w-3.5 h-3.5" />
                </span>
                <span
                  className={`h-7 flex-1 max-w-[210px] rounded-md flex items-center justify-center text-[10px] font-bold ${
                    activeChar === ' '
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-[#2a364f] text-gray-200'
                  }`}
                >
                  רווח
                </span>
                <span className="h-7 px-3.5 rounded-md bg-sky-500 text-slate-950 text-[10px] font-black flex items-center justify-center">
                  בוצע
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* PHASE C: DENSE DOUBLE FLOOD OF 28 PHONE SCREENS GLIMPSE-SCROLLING IMMEDIATELY AFTER SEND (zero gap into final banner) */}
        {inPhonesFlood && (
          <motion.div
            key="video-phones-flood"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.15 }}
            className="flex-1 p-2.5 sm:p-3.5 bg-[#061126] overflow-hidden relative flex flex-col"
          >
            <div className="relative z-10 text-center pb-2 bg-[#061126]/95 backdrop-blur-sm">
              <div className="inline-flex items-center gap-2 text-xs font-black text-emerald-400">
                <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>מאות טלפונים מקבלים את ההודעה בבת אחת!</span>
              </div>
            </div>

            {/* Fast brisk scroll past 28 densely packed phone cards */}
            <motion.div
              initial={{ y: 24 }}
              animate={{
                y: progress < 80 ? -30 : progress < 85 ? -440 : -920,
              }}
              transition={{ duration: 1.05, ease: [0.25, 0.1, 0.25, 1] }}
              className="grid grid-cols-2 sm:grid-cols-4 gap-2"
            >
              {RECEIVER_PHONES.map((phone) => (
                <motion.div
                  key={phone.id}
                  initial={{ opacity: 0, scale: 0.9, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ delay: phone.delay * 0.45, duration: 0.18 }}
                  className="bg-[#09152b] border border-slate-600/80 rounded-2xl p-2 text-right shadow-lg"
                >
                  <div className="w-6 h-1 bg-slate-700 rounded-full mx-auto mb-1" />
                  <div className="flex items-center justify-between text-[9px] text-gray-300 mb-1">
                    <span className="font-bold">{phone.owner}</span>
                    <span className="text-emerald-400 font-bold flex items-center gap-0.5">
                      <Check className="w-2.5 h-2.5" aria-hidden="true" /> עכשיו
                    </span>
                  </div>
                  <div className="bg-[#12284e] border border-sky-400/35 rounded-xl p-1.5">
                    <div className="text-[8px] font-black text-sky-300 mb-0.5">SEND NOW</div>
                    <p className="text-[9px] leading-tight text-white font-medium line-clamp-3">
                      {PROMO_SMS_TEXT}
                    </p>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </motion.div>
        )}

        {/* PHASE D: IMMEDIATE SEAMLESS OPENING OF CLOSING WELCOME SCREEN ON CLEAR CANVAS */}
        {inFinalBanner && (
          <motion.div
            key="video-final-banner"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.35 }}
            className="flex-1 p-6 flex flex-col items-center justify-center bg-[#061126] text-center space-y-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 }}
              className="w-14 h-14 rounded-2xl overflow-hidden border border-sky-400/40 shadow-lg shadow-sky-500/25 bg-[#081225]"
            >
              <img src={sendNowLogo} alt="Send now" className="w-full h-full object-cover" />
            </motion.div>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.18 }}
              className="max-w-xl text-sm sm:text-base md:text-lg font-black text-white leading-relaxed"
            >
              {CLOSING_BANNER_TEXT}
            </motion.p>
          </motion.div>
        )}
      </motion.div>
    </section>
  );
}
