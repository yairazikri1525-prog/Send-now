import React from 'react';
import { motion, useScroll, useTransform, useSpring } from 'motion/react';
import {
  Sparkles,
  CheckCircle2,
  ArrowLeft,
  LogIn,
  UserPlus,
  Accessibility
} from 'lucide-react';
import { PRICING_PACKAGES } from '../data';
import { PricingPackage } from '../types';
import TutorialVideoCube from './TutorialVideoCube';
import sendNowLogo from '../assets/images/send_now_logo_1783803208454.jpg';

interface LandingPageProps {
  onLogin: (mode: 'login' | 'register') => void;
  onSelectPackage: (pkg: PricingPackage) => void;
  onOpenAccessibilityStatement?: () => void;
}

const MARQUEE_ITEMS = [
  'שליחת SMS המונית בלחיצת כפתור',
  'תמיכה מלאה בקבצי Excel ו־CSV',
  'סינון כפילויות וניקוי מספרים שגויים',
  'חבילות ללא דמי מנוי חודשיים',
  'יתרת הודעות ללא הגבלת תוקף',
  'מותאם מלא למובייל ולמחשב',
];

export default function LandingPage({ onLogin, onSelectPackage, onOpenAccessibilityStatement }: LandingPageProps) {
  // Global scroll progress & parallax (never depends on a conditionally hydrated target ref inside AnimatePresence)
  const { scrollY, scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 140, damping: 24, restDelta: 0.001 });

  const heroTextY = useTransform(scrollY, [0, 450], [0, 55]);
  const heroTextOpacity = useTransform(scrollY, [0, 420], [1, 0.25]);
  const heroOrbScale = useTransform(scrollY, [0, 500], [1, 1.25]);

  const GLASS_STYLE = {
    background: '#142544',
    borderRadius: '20px',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    boxShadow: '0 10px 35px rgba(0,0,0,0.45)',
    transition: 'transform 0.25s ease, box-shadow 0.25s ease',
  };

  return (
    <div className="w-full text-white font-sans relative" dir="rtl">
      {/* Fixed Top Bar in App Color (stays locked above logo on mobile & desktop, never moves on scroll) */}
      <div
        aria-hidden="true"
        style={{
          backgroundColor: '#142544',
          height: 'calc(env(safe-area-inset-top, 0px) + 18px)',
        }}
        className="fixed top-0 left-0 right-0 z-50 border-b border-sky-400/25 shadow-[0_4px_20px_rgba(2,8,19,0.55)] pointer-events-none"
      >
        <motion.div
          style={{ scaleX: smoothProgress, transformOrigin: '100% 50%' }}
          className="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-l from-sky-400 via-cyan-300 to-violet-500"
        />
      </div>

      {/* Hero Section with Scroll-Linked Parallax & Kinetic Floating Stage */}
      <section
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 52px)' }}
        className="max-w-7xl mx-auto px-6 pb-12 text-center flex flex-col items-center justify-center relative overflow-hidden"
      >
        {/* Parallax Glow Orb */}
        <motion.div
          style={{ scale: heroOrbScale }}
          className="absolute top-6 w-96 h-96 rounded-full bg-sky-500/15 blur-[110px] pointer-events-none"
          aria-hidden="true"
        />

        <motion.div
          style={{ y: heroTextY, opacity: heroTextOpacity }}
          className="flex flex-col items-center text-center gap-6 max-w-4xl mx-auto z-10"
        >
          {/* Floating Interactive Brand Emblem */}
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.55, type: 'spring' }}
            className="relative flex items-center justify-center mb-1"
          >
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
              className="absolute -inset-3 rounded-3xl border border-dashed border-sky-400/40 pointer-events-none"
            />
            <motion.div
              animate={{ y: [-4, 4, -4] }}
              transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
              className="w-16 h-16 rounded-2xl overflow-hidden shadow-[0_0_40px_rgba(14,165,233,0.4)] border border-sky-300/40 bg-slate-900"
            >
              <img src={sendNowLogo} alt="Send now" className="w-full h-full object-cover" />
            </motion.div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-white/5 border border-white/15 rounded-full text-xs text-sky-300 font-bold"
          >
            <Sparkles className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span>מערכת הדיוור המתקדמת בישראל – מותאמת לכל מכשיר</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.18 }}
            className="text-4xl md:text-6xl font-black leading-tight tracking-tight text-white"
          >
            שלחו אלפי הודעות SMS <br />
            <span className="text-white">
              בלחיצת כפתור אחת
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.28 }}
            className="text-base md:text-lg text-gray-300 max-w-2xl leading-relaxed mx-auto"
          >
            ברוכים הבאים ל־Send now! פלטפורמה פשוטה ונוחה לשליחת הודעות SMS לכמות גדולה של אנשים בלחיצת כפתור אחת. בלי הגדרות מסובכות ובלי אותיות קטנות – פשוט מעלים רשימת נמענים ושולחים לכולם ברגע!
          </motion.p>

          {/* Dedicated Separate Entry & Registration Boxes (side-by-side on all screens) */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.36 }}
            className="grid grid-cols-2 gap-2.5 sm:gap-4 w-full max-w-xl mt-2 items-stretch"
          >
            {/* Dedicated Login Box */}
            <button
              type="button"
              onClick={() => onLogin('login')}
              className="h-full p-3 sm:p-5 rounded-2xl bg-[#142544] hover:bg-[#193058] border border-white/20 text-right flex items-center justify-between gap-2 sm:gap-4 shadow-xl transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2 sm:gap-3.5 min-w-0">
                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-sky-300 shrink-0">
                  <LogIn className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm sm:text-lg font-black text-white leading-tight">כניסה</div>
                  <div className="text-[10px] sm:text-xs text-gray-300 mt-0.5 leading-tight">התחברות לחשבון קיים</div>
                </div>
              </div>
              <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5 text-sky-300 shrink-0" aria-hidden="true" />
            </button>

            {/* Separate Registration Box */}
            <button
              type="button"
              onClick={() => onLogin('register')}
              style={{
                background: 'linear-gradient(135deg, #0EA5E9 0%, #2563EB 100%)',
              }}
              className="h-full p-3 sm:p-5 rounded-2xl border border-sky-300/40 text-right flex items-center justify-between gap-2 sm:gap-4 shadow-xl shadow-sky-500/25 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-2 sm:gap-3.5 min-w-0">
                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center text-white shrink-0">
                  <UserPlus className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm sm:text-lg font-black text-white leading-tight">הרשמה</div>
                  <div className="text-[10px] sm:text-xs text-white/90 font-semibold mt-0.5 leading-tight">פתיחת חשבון חדש בקלות</div>
                </div>
              </div>
              <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5 text-white shrink-0" aria-hidden="true" />
            </button>
          </motion.div>
        </motion.div>
      </section>

      {/* Kinetic Scrolling Ticker Band (GPU-composited seamless loop) */}
      <div className="w-full overflow-hidden border-y border-white/10 bg-slate-950/50 py-3.5 select-none" dir="ltr">
        <div className="sendnow-marquee-track">
          {[0, 1].map((groupIdx) => (
            <div key={groupIdx} className="flex items-center gap-8 pr-8 whitespace-nowrap shrink-0">
              {MARQUEE_ITEMS.map((text, idx) => (
                <div key={`${groupIdx}-${idx}`} className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-gray-200" dir="rtl">
                  <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                  <span>{text}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Video Tutorial Cube */}
      <TutorialVideoCube />

      {/* Pricing Grid with Staggered Scroll Entrance */}
      <section id="pricing" className="max-w-7xl mx-auto px-6 py-16 border-t border-white/10">
        <motion.div
          initial={{ opacity: 0, y: 28 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.05 }}
          transition={{ duration: 0.55 }}
          className="text-center max-w-3xl mx-auto mb-16"
        >
          <h2 className="text-3xl md:text-4xl font-black mb-4">
            חבילות SMS גמישות ללא התחייבות
          </h2>
          <p className="text-gray-300 text-base">
            ללא דמי מנוי חודשיים וללא אותיות קטנות. קנו חבילה עכשיו, והודעות ה־SMS יישארו ביתרה שלכם לתמיד ללא הגבלת תוקף!
          </p>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {PRICING_PACKAGES.map((pkg, idx) => {
            const isPopular = pkg.isPopular;
            return (
              <motion.div
                key={pkg.id}
                initial={{ opacity: 0, y: 40, scale: 0.96 }}
                whileInView={{ opacity: 1, y: 0, scale: 1 }}
                viewport={{ once: true, amount: 0.05 }}
                transition={{ duration: 0.5, delay: idx * 0.09 }}
                whileHover={{ y: -8, scale: 1.02 }}
                style={GLASS_STYLE}
                className={`p-6 flex flex-col justify-between relative overflow-hidden ${
                  isPopular ? 'border-violet-500 bg-white/[0.12] shadow-2xl shadow-violet-500/10' : ''
                }`}
              >
                {isPopular && (
                  <div className="absolute top-3 left-3 bg-violet-600 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full">
                    הכי פופולרי 🔥
                  </div>
                )}

                <div>
                  <h3 className="text-xl font-black text-white mb-2">{pkg.name}</h3>
                  <div className="flex items-baseline gap-2 mb-4">
                    <span className="text-4xl font-extrabold text-sky-400">
                      {pkg.smsCount.toLocaleString()}
                    </span>
                    <span className="text-sm text-gray-300">הודעות SMS</span>
                  </div>

                  <div className="border-t border-white/10 pt-4 mb-6">
                    <div className="flex justify-between items-center text-sm mb-2 text-gray-300">
                      <span>מחיר להודעה:</span>
                      <span className="font-bold text-white">{pkg.rateAgorot} אגורות</span>
                    </div>
                    <div className="flex justify-between items-center text-lg font-black mb-2 text-white">
                      <span>מחיר כולל:</span>
                      <span className="text-white font-extrabold">
                        ₪{pkg.totalPrice.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {pkg.features.length > 0 && (
                    <ul className="space-y-3 mb-8 text-xs text-gray-300">
                      {pkg.features.map((feature, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onSelectPackage(pkg)}
                  className={`w-full py-3 font-bold rounded-xl transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer ${
                    isPopular
                      ? 'bg-gradient-to-r from-violet-500 to-fuchsia-600 hover:from-violet-400 hover:to-fuchsia-500 text-white shadow-lg shadow-violet-500/20'
                      : 'bg-white/10 hover:bg-white/15 border border-white/10'
                  }`}
                >
                  להרשמה והצטרפות
                </button>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="max-w-7xl mx-auto px-6 pt-10 pb-24 sm:pb-12 border-t border-white/10 flex flex-col sm:flex-row justify-between items-center gap-4 text-sm text-gray-300 text-center">
        <p>© 2026 Send now – כל הזכויות שמורות.</p>
        {onOpenAccessibilityStatement && (
          <button
            type="button"
            onClick={onOpenAccessibilityStatement}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-sky-300 hover:text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer"
          >
            <Accessibility className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>הצהרת נגישות</span>
          </button>
        )}
      </footer>
    </div>
  );
}
