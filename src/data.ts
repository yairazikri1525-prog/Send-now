import { PricingPackage, Contact } from './types';

export const PRICING_PACKAGES: PricingPackage[] = [
  {
    id: 'starter',
    name: 'חבילת 10,000 הודעות',
    smsCount: 10000,
    rateAgorot: 7.0,
    totalPrice: 700,
    features: []
  },
  {
    id: 'business',
    name: 'חבילת 50,000 הודעות',
    smsCount: 50000,
    rateAgorot: 3.4,
    totalPrice: 1700,
    isPopular: false,
    features: []
  },
  {
    id: 'turbo',
    name: 'חבילת 100,000 הודעות',
    smsCount: 100000,
    rateAgorot: 2.5,
    totalPrice: 2500,
    isPopular: true,
    features: []
  },
  {
    id: 'mega',
    name: 'חבילת 250,000 הודעות',
    smsCount: 250000,
    rateAgorot: 1.64,
    totalPrice: 4100,
    isPopular: false,
    features: []
  },
  {
    id: 'enterprise',
    name: 'חבילת 500,000 הודעות',
    smsCount: 500000,
    rateAgorot: 1.55,
    totalPrice: 7750,
    features: []
  }
];

export const API_TEMPLATES = {
  curl: `curl -X POST "https://api.sendnow.co.il/v1/send" \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "sender": "Send now",
    "recipients": ["0521234567"],
    "message": "שלום [שם הלקוח], קוד האימות שלך הוא 4829"
  }'`,
  
  javascript: `const axios = require('axios');

axios.post('https://api.sendnow.co.il/v1/send', {
  sender: 'Send now',
  recipients: ['0521234567'],
  message: 'שלום [שם הלקוח], קוד האימות שלך הוא 4829'
}, {
  headers: {
    'Authorization': 'Bearer YOUR_API_KEY',
    'Content-Type': 'application/json'
  }
})
.then(response => console.log('Success:', response.data))
.catch(error => console.error('Error:', error));`,

  python: `import requests

url = "https://api.sendnow.co.il/v1/send"
headers = {
    "Authorization": "Bearer YOUR_API_KEY",
    "Content-Type": "application/json"
}
payload = {
    "sender": "Send now",
    "recipients": ["0521234567"],
    "message": "שלום [שם הלקוח], קוד האימות שלך הוא 4829"
}

response = requests.post(url, json=payload, headers=headers)
print(response.json())`
};

const DEMO_FIRST_NAMES = [
  'ישראל', 'מיכל', 'דניאל', 'רוני', 'משה', 'עדי', 'שחר', 'אורן', 'ליטל', 'אלון', 
  'נעמה', 'עידן', 'גיא', 'תמר', 'עמית', 'שירה', 'אסף', 'רועי', 'נטע', 'יוסף', 
  'דוד', 'שרה', 'יעקב', 'רבקה', 'רפאל', 'לאה', 'מאיר', 'יהודית', 'יצחק', 'בר'
];

const DEMO_LAST_NAMES = [
  'ישראלי', 'לוי', 'כהן', 'שרון', 'כץ', 'חסון', 'פרץ', 'גל', 'מור', 'רייכל', 
  'ברק', 'אשכנזי', 'בניון', 'חדד', 'אהרן', 'חיים', 'מזרחי', 'ביטון', 'דיין', 'שלום',
  'ארזי', 'רובין', 'אביב', 'שקד', 'מלכה', 'טל', 'חן', 'צור', 'אברהם', 'נבון'
];

const DEMO_PHONE_PREFIXES = ['050', '052', '054', '053', '058'];

export const generateDemoContacts = (count: number): Contact[] => {
  const list: Contact[] = [];
  for (let i = 0; i < count; i++) {
    const fName = DEMO_FIRST_NAMES[i % DEMO_FIRST_NAMES.length];
    const lName = DEMO_LAST_NAMES[(i + 3) % DEMO_LAST_NAMES.length];
    const randomName = `${fName} ${lName}` + (i >= 900 ? ` ${Math.floor(i / 100)}` : '');
    const randomPhone = DEMO_PHONE_PREFIXES[i % DEMO_PHONE_PREFIXES.length] + '-' + (1000000 + Math.floor(Math.random() * 8999999)).toString().substring(0, 7);
    const randomCoupon = 'TOP' + (100 + (i % 900));
    const randomBalance = 50 + (i % 450);
    list.push({
      name: randomName,
      phone: randomPhone,
      coupon: randomCoupon,
      balance: randomBalance
    });
  }
  return list;
};

export const MOCK_DAILY_SENDS = [
  { day: 'א׳', value: 34200 },
  { day: 'ב׳', value: 51000 },
  { day: 'ג׳', value: 42500 },
  { day: 'ד׳', value: 68100 },
  { day: 'ה׳', value: 89000 },
  { day: 'ו׳', value: 12400 },
  { day: 'ש׳', value: 4500 }
];
