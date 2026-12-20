import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Download, Smartphone, Laptop, Apple, Check, X, Share, PlusSquare, Monitor, HelpCircle } from 'lucide-react';
import sendNowLogo from '../assets/images/send_now_logo_1783803208454.jpg';

interface InstallAppModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function InstallAppModal({ isOpen, onClose }: InstallAppModalProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [activeDeviceTab, setActiveDeviceTab] = useState<'ios' | 'android' | 'desktop'>('android');

  useEffect(() => {
    // Detect device type on mount
    const userAgent = navigator.userAgent || navigator.vendor || (window as any).opera;
    if (/iPad|iPhone|iPod/.test(userAgent) && !(window as any).MSStream) {
      setActiveDeviceTab('ios');
    } else if (/android/i.test(userAgent)) {
      setActiveDeviceTab('android');
    } else {
      setActiveDeviceTab('desktop');
    }

    // Check if already running in standalone mode (PWA installed)
    if (window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone) {
      setIsInstalled(true);
    }

    // Listen for browser PWA installation event
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleNativeInstall = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md" dir="rtl">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="w-full max-w-lg bg-[#142544] border border-white/10 rounded-3xl p-6 shadow-2xl relative text-white overflow-hidden"
        >
          {/* Background Glow */}
          <div className="absolute -top-24 -right-24 w-48 h-48 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

          {/* Close button */}
          <button
            onClick={onClose}
            className="absolute top-4 left-4 p-2 bg-white/5 hover:bg-white/10 rounded-full text-gray-300 hover:text-white transition-all cursor-pointer z-10"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Title Header */}
          <div className="flex items-center gap-3 mb-5">
            <div className="w-12 h-12 rounded-2xl overflow-hidden shadow-lg shadow-sky-500/30 border border-sky-400/40 shrink-0 bg-slate-900 flex items-center justify-center">
              <img 
                src={sendNowLogo} 
                alt="Send now" 
                className="w-full h-full object-cover" 
              />
            </div>
            <div>
              <h2 className="text-xl font-black bg-gradient-to-l from-sky-400 to-cyan-300 bg-clip-text text-transparent">
                התקנת האפליקציה למכשיר
              </h2>
              <p className="text-xs text-gray-400">
                גישה מהירה, התראות ושיגור SMS בלחיצה אחת מהמסך הראשי
              </p>
            </div>
          </div>

          {/* Main Prominent Dedicated Download Button for Mobile & Desktop */}
          <div className="mb-5 bg-gradient-to-r from-sky-500/20 via-blue-600/25 to-cyan-500/20 border border-sky-400/40 rounded-2xl p-4 text-center shadow-lg relative overflow-hidden">
            <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-sky-400 to-cyan-300" />
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-sky-200 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-sky-400" />
                <span>כפתור התקנה מהיר לנייד</span>
              </span>
              <span className="text-[10px] bg-sky-500/30 text-sky-300 px-2 py-0.5 rounded-full font-mono font-bold">
                PWA Ready
              </span>
            </div>
            
            <button
              onClick={handleNativeInstall}
              className="w-full py-3.5 px-4 bg-gradient-to-r from-sky-400 via-sky-500 to-blue-600 hover:from-sky-300 hover:to-blue-500 text-slate-950 font-black rounded-xl transition-all shadow-xl shadow-sky-500/25 cursor-pointer flex items-center justify-center gap-2.5 group hover:scale-[1.02] active:scale-[0.98]"
            >
              <Download className="w-5 h-5 group-hover:animate-bounce" />
              <span className="text-sm">לחץ כאן להורדה והתקנה ישירה לנייד</span>
            </button>
            
            <p className="text-[11px] text-gray-300 mt-2">
              {deferredPrompt 
                ? 'הדפדפן מוכן להתקנה בלחיצה אחת בלבד!' 
                : 'אם החלון הראשי אינו נפתח, עקוב אחר הצעדים הפשוטים המופיעים בלשונית המכשיר שלך למטה:'}
            </p>
          </div>

          {/* Already installed banner */}
          {isInstalled && (
            <div className="mb-4 bg-emerald-500/15 border border-emerald-500/30 rounded-2xl p-3.5 flex items-center gap-3 text-emerald-300 text-xs font-bold">
              <Check className="w-5 h-5 shrink-0 bg-emerald-500 text-slate-950 rounded-full p-0.5" />
              <span>האפליקציה כבר מותקנת על מכשירך ופועלת בצורה מלאה!</span>
            </div>
          )}

          {/* Device Selection Tabs */}
          <div className="grid grid-cols-3 gap-2 p-1 bg-slate-950/40 border border-white/10 rounded-2xl mb-5">
            <button
              onClick={() => setActiveDeviceTab('ios')}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeDeviceTab === 'ios'
                  ? 'bg-sky-500 text-slate-950 shadow-md'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Apple className="w-4 h-4" />
              <span>iPhone / iOS</span>
            </button>

            <button
              onClick={() => setActiveDeviceTab('android')}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeDeviceTab === 'android'
                  ? 'bg-sky-500 text-slate-950 shadow-md'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              <span>סמסונג / אנדרואיד</span>
            </button>

            <button
              onClick={() => setActiveDeviceTab('desktop')}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeDeviceTab === 'desktop'
                  ? 'bg-sky-500 text-slate-950 shadow-md'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Laptop className="w-4 h-4" />
              <span>מחשב PC / Mac</span>
            </button>
          </div>

          {/* Instructions Body per Device */}
          <div className="space-y-3 bg-slate-950/40 border border-white/5 rounded-2xl p-4 text-xs leading-relaxed text-gray-200">
            {activeDeviceTab === 'ios' && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sky-400 font-bold border-b border-white/10 pb-2">
                  <Apple className="w-4 h-4" />
                  <span>הוראות התקנה ב-iPhone ו-iPad (Safari):</span>
                </div>
                <ol className="space-y-2.5 list-decimal list-inside text-gray-300">
                  <li className="flex items-start gap-2">
                    <span className="bg-sky-500/20 text-sky-400 font-mono font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">1</span>
                    <span>לחץ על כפתור השיתוף בתחתית דפדפן Safari <Share className="w-3.5 h-3.5 text-sky-400 inline mx-1" /> (סמל מלבן עם חץ למעלה).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="bg-sky-500/20 text-sky-400 font-mono font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">2</span>
                    <span>גלול בתפריט שנפתח ובחר באפשרות <strong>"הוסף למסך הבית" <PlusSquare className="w-3.5 h-3.5 text-sky-400 inline mx-1" /> (Add to Home Screen)</strong>.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="bg-sky-500/20 text-sky-400 font-mono font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">3</span>
                    <span>לחץ על <strong>"הוסף" (Add)</strong> בפינה העליונה. האייקון של Send Now יופיע במסך הבית של הנייד!</span>
                  </li>
                </ol>
              </div>
            )}

            {activeDeviceTab === 'android' && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sky-400 font-bold border-b border-white/10 pb-2">
                  <Smartphone className="w-4 h-4" />
                  <span>הוראות התקנה בסמסונג ובמכשירי אנדרואיד (Chrome / Samsung Internet):</span>
                </div>
                <ol className="space-y-2.5 list-decimal list-inside text-gray-300">
                  <li className="flex items-start gap-2">
                    <span className="bg-sky-500/20 text-sky-400 font-mono font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">1</span>
                    <span>לחץ על תפריט 3 הנקודות <strong>⋮</strong> בפינה העליונה (או התחתונה בדפדפן סמסונג).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="bg-sky-500/20 text-sky-400 font-mono font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">2</span>
                    <span>בחר באפשרות <strong>"התקן אפליקציה" (Install App)</strong> או <strong>"הוסף למסך הבית"</strong>.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="bg-sky-500/20 text-sky-400 font-mono font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">3</span>
                    <span>אשר את ההודעה בחלון הקופץ. האפליקציה תותקן כאפליקציה טבעית בנייד.</span>
                  </li>
                </ol>
              </div>
            )}

            {activeDeviceTab === 'desktop' && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sky-400 font-bold border-b border-white/10 pb-2">
                  <Laptop className="w-4 h-4" />
                  <span>הוראות התקנה במחשב אישי PC / Mac (Chrome / Edge / Brave):</span>
                </div>
                <ol className="space-y-2.5 list-decimal list-inside text-gray-300">
                  <li className="flex items-start gap-2">
                    <span className="bg-sky-500/20 text-sky-400 font-mono font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">1</span>
                    <span>חפש את סמל ההתקנה <Monitor className="w-3.5 h-3.5 text-sky-400 inline mx-1" /> ⊕ בשורת כתובת ה-URL של הדפדפן (למעלה מימין או משמאל).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="bg-sky-500/20 text-sky-400 font-mono font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">2</span>
                    <span>לחץ עליו ובחר <strong>"התקן" (Install)</strong>. האפליקציה תיפתח בחלון נפרד כמו תוכנת שולחן עבודה.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="bg-sky-500/20 text-sky-400 font-mono font-bold px-2 py-0.5 rounded-md text-[11px] shrink-0">3</span>
                    <span>חלופי: לחץ על 3 הנקודות בדפדפן ➔ "שמירה ושיתוף" ➔ "התקן את Send Now".</span>
                  </li>
                </ol>
              </div>
            )}
          </div>

          {/* Footer Action */}
          <div className="mt-5 flex justify-between items-center pt-3 border-t border-white/10 text-xs">
            <span className="text-gray-400 flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5 text-sky-400" />
              <span>תומך בכל הדפדפנים והמכשירים</span>
            </span>
            <button
              onClick={onClose}
              className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl transition-all cursor-pointer"
            >
              הבנתי, תודה
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
