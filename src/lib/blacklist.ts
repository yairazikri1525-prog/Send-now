export interface ForbiddenWordMatch {
  word: string;
  category: string;
}

export const FORBIDDEN_WORDS_LIST: { word: string; category: string }[] = [
  // תכנים למבוגרים ומין
  { word: 'סקס', category: 'תוכן למבוגרים ומין' },
  { word: 'זיון', category: 'תוכן למבוגרים ומין' },
  { word: 'זיונים', category: 'תוכן למבוגרים ומין' },
  { word: 'פורנו', category: 'תוכן למבוגרים ומין' },
  { word: 'אונס', category: 'תוכן למבוגרים ומין' },
  { word: 'מין עם קטינים', category: 'תוכן למבוגרים ומין' },
  { word: 'חדירה', category: 'תוכן למבוגרים ומין' },

  // גזענות, נאציזם והסתתה
  { word: 'נאצי', category: 'גזענות והסתתה' },
  { word: 'היטלר', category: 'גזענות והסתתה' },
  { word: 'מוות לערבים', category: 'גזענות והסתתה' },
  { word: 'מוות ליהודים', category: 'גזענות והסתתה' },
  { word: 'כושים', category: 'גזענות והסתתה' },
  { word: 'מסרי שנאה נגד מדינת ישראל', category: 'גזענות והסתתה' },
  { word: 'מוות לישראל', category: 'גזענות והסתתה' },

  // איברים וסחר באיברים
  { word: 'איברים', category: 'סחר באיברים' },
  { word: 'סחר באיברים', category: 'סחר באיברים' },
  { word: 'כליה', category: 'סחר באיברים' },
  { word: 'כליות', category: 'סחר באיברים' },
  { word: 'השתלת איברים', category: 'סחר באיברים' },

  // סמים וחומרים אסורים
  { word: 'קוקאין', category: 'סמים וחומרים אסורים' },
  { word: 'הרואין', category: 'סמים וחומרים אסורים' },
  { word: 'אקסטזי', category: 'סמים וחומרים אסורים' },
  { word: 'קנאביס', category: 'סמים וחומרים אסורים' },
  { word: 'גראס', category: 'סמים וחומרים אסורים' },
  { word: 'חשיש', category: 'סמים וחומרים אסורים' },
  { word: 'נייס גאי', category: 'סמים וחומרים אסורים' },
  { word: 'קריסטל מיו', category: 'סמים וחומרים אסורים' },
  { word: 'אמפטמין', category: 'סמים וחומרים אסורים' },
  { word: 'mdma', category: 'סמים וחומרים אסורים' },
  { word: 'lsd', category: 'סמים וחומרים אסורים' },
  { word: 'אל אס די', category: 'סמים וחומרים אסורים' },
  { word: 'פטריות הזיה', category: 'סמים וחומרים אסורים' },
  { word: 'קטאמין', category: 'סמים וחומרים אסורים' },
  { word: 'קוק', category: 'סמים וחומרים אסורים' },
  { word: 'דוסה', category: 'סמים וחומרים אסורים' },
  { word: 'פופרס', category: 'סמים וחומרים אסורים' },
  { word: 'סמי פיצוציות', category: 'סמים וחומרים אסורים' },
  { word: 'חגיגת', category: 'סמים וחומרים אסורים' },
  { word: 'הידרו', category: 'סמים וחומרים אסורים' },
  { word: 'שקיות רפואית', category: 'סמים וחומרים אסורים' },
  { word: 'חממה', category: 'סמים וחומרים אסורים' },
  { word: 'פסיכודלי', category: 'סמים וחומרים אסורים' },

  // אלימות, נשק ופשיעה
  { word: 'רצח', category: 'אלימות ונשק' },
  { word: 'ירי', category: 'אלימות ונשק' },
  { word: 'סכין', category: 'אלימות ונשק' },
  { word: 'דקירה', category: 'אלימות ונשק' },
  { word: 'מטען חבלה', category: 'אלימות ונשק' },

  // הימורים
  { word: 'הימורים', category: 'הימורים אסורים' },
  { word: 'מכונות מזל', category: 'הימורים אסורים' },
  { word: 'בטים', category: 'הימורים אסורים' },
  { word: 'הימורים אונליין', category: 'הימורים אסורים' },

  // כל בנקי ישראל והתחזות פיננסית
  { word: 'בנק הפועלים', category: 'התחזות ופישינג' },
  { word: 'בנק לאומי', category: 'התחזות ופישינג' },
  { word: 'בנק דיסקונט', category: 'התחזות ופישינג' },
  { word: 'בנק מזרחי', category: 'התחזות ופישינג' },
  { word: 'מזרחי טפחות', category: 'התחזות ופישינג' },
  { word: 'בנק יהב', category: 'התחזות ופישינג' },
  { word: 'בנק ירושלים', category: 'התחזות ופישינג' },
  { word: 'בנק מסד', category: 'התחזות ופישינג' },
  { word: 'בנק הבינלאומי', category: 'התחזות ופישינג' },
  { word: 'הבנק הבינלאומי', category: 'התחזות ופישינג' },
  { word: 'וואן זרו', category: 'התחזות ופישינג' },
  { word: 'one zero', category: 'התחזות ופישינג' },
  { word: 'onezero', category: 'התחזות ופישינג' },
  { word: 'בנק הדואר', category: 'התחזות ופישינג' },
  { word: 'בנק מרכנתיל', category: 'התחזות ופישינג' },
  { word: 'מרכנתיל דיסקונט', category: 'התחזות ופישינג' },
  { word: 'בנק אגוד', category: 'התחזות ופישינג' },

  // מוסדות, קנסות, משטרה, כיבוי אש, בזק, מד"א
  { word: 'משטרה', category: 'התחזות לגוף רשמי' },
  { word: 'משטרת ישראל', category: 'התחזות לגוף רשמי' },
  { word: 'קנס', category: 'התחזות לגוף רשמי' },
  { word: 'קנסות', category: 'התחזות לגוף רשמי' },
  { word: 'דוח', category: 'התחזות לגוף רשמי' },
  { word: 'דוחות', category: 'התחזות לגוף רשמי' },
  { word: 'דוח תנועה', category: 'התחזות לגוף רשמי' },
  { word: 'דוחות תנועה', category: 'התחזות לגוף רשמי' },
  { word: 'מכבי אש', category: 'התחזות לגוף רשמי' },
  { word: 'כבאות והצלה', category: 'התחזות לגוף רשמי' },
  { word: 'לוחמי אש', category: 'התחזות לגוף רשמי' },
  { word: 'חברת בזק', category: 'התחזות לגוף רשמי' },
  { word: 'בזק', category: 'התחזות לגוף רשמי' },
  { word: 'בזק בינלאומי', category: 'התחזות לגוף רשמי' },
  { word: 'מד"א', category: 'התחזות לגוף רשמי' },
  { word: 'מדא', category: 'התחזות לגוף רשמי' },
  { word: 'מגן דוד אדום', category: 'התחזות לגוף רשמי' },
  { word: 'אמבולנס', category: 'התחזות לגוף רשמי' },
  { word: 'חברת החשמל', category: 'התחזות לגוף רשמי' },
  { word: 'מקורות', category: 'התחזות לגוף רשמי' },
  { word: 'רשות המסים', category: 'התחזות לגוף רשמי' },
  { word: 'מס הכנסה', category: 'התחזות לגוף רשמי' },
  { word: 'הוצאה לפועל', category: 'התחזות לגוף רשמי' },
  { word: 'רשות האכיפה והגבייה', category: 'התחזות לגוף רשמי' },
  { word: 'דואר ישראל', category: 'התחזות ופישינג' },
  { word: 'ביטוח לאומי', category: 'התחזות ופישינג' },
  { word: 'ביט', category: 'התחזות ופישינג' },
  { word: 'bit', category: 'התחזות ופישינג' },
  { word: 'פייבוקס', category: 'התחזות ופישינג' },
  { word: 'paybox', category: 'התחזות ופישינג' },
  { word: 'קאשקאש', category: 'התחזות ופישינג' },
  { word: 'חוצה צפון', category: 'התחזות ופישינג' },
  { word: '6/6 חוצה צפון', category: 'התחזות ופישינג' },
  { word: 'כביש 6', category: 'התחזות ופישינג' },
  { word: 'כביש שש', category: 'התחזות ופישינג' },
  { word: 'משרד הביטחון', category: 'התחזות ופישינג' },
  { word: 'משרד החינוך', category: 'התחזות ופישינג' },
  { word: 'משרד התחבורה', category: 'התחזות ופישינג' },
  { word: 'עיריות', category: 'התחזות ופישינג' },
  { word: 'מועצות מקומיות', category: 'התחזות ופישינג' },
];

/**
 * Normalizes text against obfuscation tricks:
 * - Unicode NFKC normalization (e.g. fullwidth/homoglyph compatibility)
 * - Strips Hebrew niqqud & cantillation marks (U+0591-U+05C7)
 * - Strips zero-width, directional, and invisible formatting chars
 * - Normalizes whitespace & common punctuation obfuscation
 */
export function normalizeBlacklistText(text: string): {
  standard: string;
  compact: string;
} {
  const cleaned = text
    .normalize('NFKC')
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g, '')
    .toLowerCase();

  const standard = cleaned.replace(/\s+/g, ' ').trim();
  const compact = cleaned
    .replace(/[\.\-_*~'"׳״`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return { standard, compact };
}

/**
 * Checks text for any forbidden words or expressions using hardened normalization.
 * Returns array of matches found with category details.
 */
export function getForbiddenWordsInText(text: string): ForbiddenWordMatch[] {
  if (!text || typeof text !== 'string') return [];

  const { standard, compact } = normalizeBlacklistText(text);
  const compactNoSpaces = compact.replace(/\s+/g, '');
  const matches: ForbiddenWordMatch[] = [];
  const foundWordsSet = new Set<string>();

  for (const item of FORBIDDEN_WORDS_LIST) {
    const wordNorm = normalizeBlacklistText(item.word);
    const wordLower = wordNorm.standard;
    const wordCompact = wordNorm.compact;

    if (/^[a-z0-9]+$/i.test(wordLower)) {
      const regex = new RegExp(`\\b${wordLower}\\b`, 'i');
      if ((regex.test(standard) || regex.test(compact)) && !foundWordsSet.has(item.word)) {
        foundWordsSet.add(item.word);
        matches.push(item);
      }
    } else {
      const wordNoSpaces = wordCompact.replace(/\s+/g, '');
      const isMatch =
        standard.includes(wordLower) ||
        compact.includes(wordCompact) ||
        (wordNoSpaces.length >= 3 && compactNoSpaces.includes(wordNoSpaces));

      if (isMatch && !foundWordsSet.has(item.word)) {
        foundWordsSet.add(item.word);
        matches.push(item);
      }
    }
  }

  return matches;
}
