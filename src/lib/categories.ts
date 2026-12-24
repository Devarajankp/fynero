import {
  Banknote, Briefcase, Clapperboard, CreditCard, Fuel, Gift, GraduationCap, HeartPulse, House, Lightbulb, Percent, PiggyBank, Plane, Receipt, Repeat, Shapes, ShoppingBag, ShoppingBasket, Smartphone, Undo2, Utensils,
  type LucideIcon
} from 'lucide-react';

import {
  Baby, BookOpen, Bike, Bus, Camera, Car, Church, Coffee, Dices, Droplets, Dumbbell, Flower2, Gamepad2, HandHeart, Hammer, Heart, Landmark, Laptop, Music, Package, Palette, PawPrint, Pill, Pizza, Scissors, Shirt, Sofa, Sparkles, Sprout, Stethoscope, Tag, Ticket, Truck, Wallet, Wifi, Wine, Wrench
} from 'lucide-react';
import type { CustomCategory } from '../data/types';

export interface Category { name: string; icon: LucideIcon; color: string; custom?: boolean }

/** Icons you can pick for your own categories. Key = what is saved. `words` = what auto-match looks for in the name. */
export const ICON_CHOICES: { key: string; icon: LucideIcon; words: RegExp }[] = [
  { key: 'coffee', icon: Coffee, words: /coffee|tea|chai|snack|bakery|juice/i },
  { key: 'pizza', icon: Pizza, words: /pizza|burger|biriyani|biryani|meal|lunch|dinner|takeaway/i },
  { key: 'wine', icon: Wine, words: /wine|bar|beer|liquor|party|drink/i },
  { key: 'dumbbell', icon: Dumbbell, words: /gym|fitness|workout|sport|yoga|training/i },
  { key: 'paw', icon: PawPrint, words: /pet|dog|cat|vet|animal/i },
  { key: 'baby', icon: Baby, words: /baby|kid|child|toy|school fee|daycare/i },
  { key: 'car', icon: Car, words: /car|service|vehicle|taxi|cab|licen[cs]e|driving|insurance/i },
  { key: 'bike', icon: Bike, words: /bike|cycle|scooter|motorcycle/i },
  { key: 'bus', icon: Bus, words: /bus|train|metro|travel pass|commute/i },
  { key: 'truck', icon: Truck, words: /courier|delivery|parcel|shipping|cargo/i },
  { key: 'wrench', icon: Wrench, words: /repair|mechanic|plumb|electrician|maintenance/i },
  { key: 'hammer', icon: Hammer, words: /construction|tools|hardware|renovat|paint work/i },
  { key: 'scissors', icon: Scissors, words: /salon|haircut|barber|beauty|spa|parlour|parlor/i },
  { key: 'shirt', icon: Shirt, words: /cloth|dress|shirt|tailor|laundry|garment/i },
  { key: 'music', icon: Music, words: /music|concert|song|dj/i },
  { key: 'book', icon: BookOpen, words: /book|study|library|stationery|exam|notes/i },
  { key: 'game', icon: Gamepad2, words: /game|gaming|playstation|xbox|steam/i },
  { key: 'gift', icon: Heart, words: /gift|donation|charity|wedding|birthday|present/i },
  { key: 'handheart', icon: HandHeart, words: /zakat|help|support|family|parents|home send/i },
  { key: 'church', icon: Church, words: /temple|church|mosque|pooja|puja|festival|offering/i },
  { key: 'landmark', icon: Landmark, words: /tax|bank|loan|govt|government|fine|challan|registration/i },
  { key: 'laptop', icon: Laptop, words: /laptop|computer|software|app|subscription|hosting|domain/i },
  { key: 'wifi', icon: Wifi, words: /wifi|internet|broadband|data pack/i },
  { key: 'camera', icon: Camera, words: /camera|photo|studio|print/i },
  { key: 'pill', icon: Pill, words: /medicine|tablet|pharmacy|drug/i },
  { key: 'steth', icon: Stethoscope, words: /doctor|hospital|clinic|dental|checkup|scan/i },
  { key: 'water', icon: Droplets, words: /water|can|plumbing|laundry/i },
  { key: 'sofa', icon: Sofa, words: /furniture|sofa|decor|interior|mattress/i },
  { key: 'flower', icon: Flower2, words: /flower|garden|plant|nursery/i },
  { key: 'sprout', icon: Sprout, words: /farm|seed|fertili[sz]er|agri/i },
  { key: 'ticket', icon: Ticket, words: /ticket|event|show|movie|pass/i },
  { key: 'dice', icon: Dices, words: /lottery|bet|casino|chit/i },
  { key: 'palette', icon: Palette, words: /art|craft|hobby|paint/i },
  { key: 'package', icon: Package, words: /order|online|parcel|amazon|flipkart/i },
  { key: 'wallet', icon: Wallet, words: /wallet|pocket|allowance|savings|lend|borrow/i },
  { key: 'sparkles', icon: Sparkles, words: /misc|other|special/i },
  { key: 'tag', icon: Tag, words: /$^/ }
];
const iconByKey = new Map(ICON_CHOICES.map((i) => [i.key, i.icon]));

/** Best icon for a category name you typed: the first one whose words match; otherwise a plain tag. */
export function guessIconKey(name: string): string {
  const n = name.trim();
  if (!n) return 'tag';
  for (const i of ICON_CHOICES) if (i.words.test(n)) return i.key;
  // a built-in category with a similar name wins over a plain tag
  const hit = CATEGORIES.find((c) => c.name.toLowerCase().includes(n.toLowerCase()) || n.toLowerCase().includes(c.name.split(' ')[0].toLowerCase()));
  if (hit) { const k = [...iconByKey].find(([, ic]) => ic === hit.icon)?.[0]; if (k) return k; }
  return 'tag';
}

// The categories you made. Kept here (not in a component) so every row, statement and PDF can draw them without extra wiring.
let customList: CustomCategory[] = [];
export function setCustomCategories(list: CustomCategory[] | undefined) { customList = Array.isArray(list) ? list.filter((c) => c && c.name) : []; }
const customColor = (name: string) => `var(--cat-${(([...name].reduce((a, ch) => a + ch.charCodeAt(0), 0)) % 8) + 1})`;
export const customCategories = (kind: 'spend' | 'credit'): Category[] =>
  customList.filter((c) => (c.kind ?? 'spend') === kind).map((c) => ({ name: c.name, icon: iconByKey.get(c.icon) ?? Tag, color: customColor(c.name), custom: true }));

/** Colours are the app's validated 8-hue categorical set (see styles/app.css); icons carry the identity, so repeating a hue is fine. */
export const CATEGORIES: Category[] = [
  { name: 'Food & Dining', icon: Utensils, color: 'var(--cat-2)' },
  { name: 'Groceries', icon: ShoppingBasket, color: 'var(--cat-3)' },
  { name: 'Shopping', icon: ShoppingBag, color: 'var(--cat-5)' },
  { name: 'Fuel & Transport', icon: Fuel, color: 'var(--cat-1)' },
  { name: 'Bills & Utilities', icon: Lightbulb, color: 'var(--cat-4)' },
  { name: 'Recharge', icon: Smartphone, color: 'var(--cat-1)' },
  { name: 'Entertainment', icon: Clapperboard, color: 'var(--cat-7)' },
  { name: 'Health', icon: HeartPulse, color: 'var(--cat-8)' },
  { name: 'Travel', icon: Plane, color: 'var(--cat-1)' },
  { name: 'Education', icon: GraduationCap, color: 'var(--cat-7)' },
  { name: 'Cash', icon: Banknote, color: 'var(--cat-6)' },
  { name: 'Rent & Home', icon: House, color: 'var(--cat-2)' },
  { name: 'Fees & Interest', icon: Receipt, color: 'var(--muted)' },
  { name: 'Salary', icon: Briefcase, color: 'var(--cat-3)' },
  { name: 'Deposit', icon: PiggyBank, color: 'var(--cat-3)' },
  { name: 'Interest Earned', icon: Percent, color: 'var(--cat-6)' },
  { name: 'Cashback', icon: Gift, color: 'var(--cat-5)' },
  { name: 'Refund', icon: Undo2, color: 'var(--cat-1)' },
  { name: 'Bill Payment', icon: CreditCard, color: 'var(--cat-7)' },
  { name: 'Transfer', icon: Repeat, color: 'var(--muted)' },
  { name: 'General', icon: Shapes, color: 'var(--muted)' }
];

/** Categories for money coming IN to a bank account (a credit). */
export const CREDIT_NAMES = ['Salary', 'Deposit', 'Interest Earned', 'Cashback', 'Refund', 'General'];
export const CREDIT_CATEGORIES = CREDIT_NAMES.map((n) => CATEGORIES.find((c) => c.name === n)!);
export const SPEND_CATEGORIES = CATEGORIES.filter((c) => !['Salary', 'Deposit', 'Interest Earned', 'Cashback', 'Refund', 'Bill Payment', 'Transfer'].includes(c.name));

/** Best guess for the category of a credit from its description. */
export function guessCreditCategory(desc: string): string {
  if (/salary|payroll/i.test(desc)) return 'Salary';
  if (/interest/i.test(desc)) return 'Interest Earned';
  if (/cash ?back|reward/i.test(desc)) return 'Cashback';
  if (/refund|reversal|returned/i.test(desc)) return 'Refund';
  if (/deposit|cash dep|cdm/i.test(desc)) return 'Deposit';
  return 'General';
}
const byName = new Map(CATEGORIES.map((c) => [c.name, c]));
export const catOf = (name: string): Category => {
  const mine = customList.find((c) => c.name === name);
  if (mine) return { name, icon: iconByKey.get(mine.icon) ?? Tag, color: customColor(name), custom: true };
  return byName.get(name) ?? { name, icon: Shapes, color: 'var(--muted)' };
};

const RULES: [RegExp, string][] = [
  [/zomato|swiggy|restaurant|cafe|hotel\b|biriyani|biryani|food|chicken|egg|bakery|pizza|burger|dominos|kfc|chai|juice/i, 'Food & Dining'],
  [/smart ?bazaar|reliance smart|bigbasket|big basket|blinkit|zepto|dmart|supermarket|grocer|aldi|vegetable|fruits|milk/i, 'Groceries'],
  [/recharge|jio|airtel|vodafone|\bvi\b|bsnl|dth|tata ?play/i, 'Recharge'],
  [/kseb|electric|water bill|gas|broadband|wifi|insurance|emi|bill\b|postpaid/i, 'Bills & Utilities'],
  [/fuel|petrol|diesel|uber|ola\b|rapido|irctc|metro|bus\b|toll|fastag|parking/i, 'Fuel & Transport'],
  [/netflix|prime video|hotstar|spotify|youtube|bookmyshow|movie|cinema|game/i, 'Entertainment'],
  [/pharmacy|medical|hospital|clinic|apollo|medplus|doctor|lab\b|dental/i, 'Health'],
  [/flight|makemytrip|goibibo|ixigo|airbnb|booking\.com|train|ticket|resort/i, 'Travel'],
  [/academy|school|college|course|udemy|tuition|coaching|exam/i, 'Education'],
  [/withdraw|withdrow|\batm\b|cash roll|cash received|\bcash\b|pice/i, 'Cash'],
  [/interest|late fee|gst|charges|annual fee|penalty/i, 'Fees & Interest'],
  [/rent|furniture|ikea|repair|plumber/i, 'Rent & Home'],
  [/zudio|myntra|ajio|amazon|amazone|flipkart|meesho|footwear|sandal|trends|shop|store|mall|lifestyle|max /i, 'Shopping'],
  [/salary|payroll/i, 'Salary']
];

export function guessCategory(desc: string): string {
  for (const [re, c] of RULES) if (re.test(desc)) return c;
  return 'General';
}
