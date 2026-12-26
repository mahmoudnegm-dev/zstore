'use strict';
// Curated bilingual product content: specs, features and "how to use" for the demo catalog.
// Specs are stored as "Display|Chipset|Camera|Battery|Charging" pipes; values are technical (mostly Latin)
// so they read correctly in both languages, while every label is translated.
const LABELS = [
  ['Display', 'الشاشة'], ['Chipset', 'المعالج'], ['Camera', 'الكاميرا الخلفية'], ['Battery', 'البطارية'], ['Charging', 'الشحن'],
  ['Front camera', 'الكاميرا الأمامية'], ['Memory', 'الذاكرة'], ['RAM', 'الرام'], ['Storage', 'السعة'], ['OS', 'نظام التشغيل'], ['Network', 'الشبكة'],
  ['Build', 'الخامات'], ['Weight', 'الوزن'], ['Ports', 'المنافذ'], ['Warranty', 'الضمان'], ['Compatibility', 'التوافق'], ['Length', 'الطول'], ['Output', 'القدرة'],
];
const LABEL_AR = Object.fromEntries(LABELS);

// name -> "Display|Chipset|Camera|Battery|Charging" (phones) — prices are not set here.
const PHONES = {
  'iPhone 17 Pro Max 256GB': '6.9" LTPO Super Retina XDR OLED, 120Hz|Apple A19 Pro|48MP Fusion + 48MP ultra-wide + 48MP 4x tele|5088 mAh|40W wired, 25W MagSafe',
  'iPhone 17 Pro 256GB': '6.3" LTPO Super Retina XDR OLED, 120Hz|Apple A19 Pro|48MP Fusion + 48MP ultra-wide + 48MP 4x tele|3988 mAh|40W wired, 25W MagSafe',
  'iPhone 17 256GB': '6.3" Super Retina XDR OLED, 120Hz|Apple A19|48MP Fusion + 48MP ultra-wide|3692 mAh|40W wired, 25W MagSafe',
  'iPhone Air 256GB': '6.5" Super Retina XDR OLED, 120Hz|Apple A19 Pro|48MP Fusion|3149 mAh|20W wired, MagSafe',
  'iPhone 16 Pro Max 256GB': '6.9" LTPO Super Retina XDR OLED, 120Hz|Apple A18 Pro|48MP Fusion + 48MP ultra-wide + 12MP 5x tele|4685 mAh|30W wired, 25W MagSafe',
  'iPhone 16 Pro 256GB': '6.3" LTPO Super Retina XDR OLED, 120Hz|Apple A18 Pro|48MP Fusion + 48MP ultra-wide + 12MP 5x tele|3582 mAh|30W wired, 25W MagSafe',
  'iPhone 16 Plus 128GB': '6.7" Super Retina XDR OLED, 60Hz|Apple A18|48MP Fusion + 12MP ultra-wide|4674 mAh|30W wired, MagSafe',
  'iPhone 16 128GB': '6.1" Super Retina XDR OLED, 60Hz|Apple A18|48MP Fusion + 12MP ultra-wide|3561 mAh|30W wired, MagSafe',
  'iPhone 15 Pro Max 256GB': '6.7" LTPO Super Retina XDR OLED, 120Hz|Apple A17 Pro|48MP + 12MP ultra-wide + 12MP 5x tele|4441 mAh|27W wired, MagSafe',
  'iPhone 15 Pro 256GB': '6.1" LTPO Super Retina XDR OLED, 120Hz|Apple A17 Pro|48MP + 12MP ultra-wide + 12MP 3x tele|3274 mAh|27W wired, MagSafe',
  'iPhone 15 Pro 256GB (مستعمل بحالة ممتازة)': '6.1" LTPO Super Retina XDR OLED, 120Hz|Apple A17 Pro|48MP + 12MP ultra-wide + 12MP 3x tele|3274 mAh|27W wired, MagSafe',
  'iPhone 15 128GB': '6.1" Super Retina XDR OLED, 60Hz|Apple A16 Bionic|48MP + 12MP ultra-wide|3349 mAh|20W wired, MagSafe',
  'iPhone 14 Pro Max 256GB': '6.7" LTPO Super Retina XDR OLED, 120Hz|Apple A16 Bionic|48MP + 12MP ultra-wide + 12MP 3x tele|4323 mAh|27W wired, MagSafe',
  'iPhone 14 128GB': '6.1" Super Retina XDR OLED, 60Hz|Apple A15 Bionic|12MP + 12MP ultra-wide|3279 mAh|20W wired, MagSafe',
  'iPhone 13 128GB': '6.1" Super Retina XDR OLED, 60Hz|Apple A15 Bionic|12MP + 12MP ultra-wide|3240 mAh|20W wired, MagSafe',
  'iPhone 13 Pro 256GB': '6.1" LTPO Super Retina XDR OLED, 120Hz|Apple A15 Bionic|12MP + 12MP ultra-wide + 12MP 3x tele|3095 mAh|20W wired, MagSafe',
  'iPhone 13 Pro Max 256GB': '6.7" LTPO Super Retina XDR OLED, 120Hz|Apple A15 Bionic|12MP + 12MP ultra-wide + 12MP 3x tele|4352 mAh|20W wired, MagSafe',
  'iPhone 11 128GB': '6.1" Liquid Retina IPS LCD|Apple A13 Bionic|12MP + 12MP ultra-wide|3110 mAh|18W wired, Qi',
  'Samsung Galaxy S25 Ultra 512GB': '6.9" LTPO AMOLED 2X, 120Hz|Snapdragon 8 Elite for Galaxy|200MP + 50MP ultra-wide + 50MP 5x + 10MP 3x|5000 mAh|45W wired, 15W wireless',
  'Samsung Galaxy S25 256GB': '6.2" LTPO AMOLED 2X, 120Hz|Snapdragon 8 Elite for Galaxy|50MP + 12MP ultra-wide + 10MP 3x|4000 mAh|25W wired, 15W wireless',
  'Samsung Galaxy S24 Ultra 512GB': '6.8" LTPO AMOLED 2X, 120Hz|Snapdragon 8 Gen 3 for Galaxy|200MP + 12MP ultra-wide + 50MP 5x + 10MP 3x|5000 mAh|45W wired, 15W wireless',
  'Samsung Galaxy S24 Plus 256GB': '6.7" LTPO AMOLED 2X, 120Hz|Exynos 2400|50MP + 12MP ultra-wide + 10MP 3x|4900 mAh|45W wired, 15W wireless',
  'Samsung Galaxy S24 256GB': '6.2" LTPO AMOLED 2X, 120Hz|Exynos 2400|50MP + 12MP ultra-wide + 10MP 3x|4000 mAh|25W wired, 15W wireless',
  'Samsung Galaxy S23 256GB': '6.1" AMOLED 2X, 120Hz|Snapdragon 8 Gen 2 for Galaxy|50MP + 12MP ultra-wide + 10MP 3x|3900 mAh|25W wired, 15W wireless',
  'Samsung Galaxy S24 FE 256GB': '6.7" AMOLED 2X, 120Hz|Exynos 2400e|50MP + 12MP ultra-wide + 8MP 3x|4700 mAh|25W wired, 15W wireless',
  'Samsung Galaxy A56 256GB': '6.7" Super AMOLED, 120Hz|Exynos 1580|50MP + 12MP ultra-wide + 5MP macro|5000 mAh|45W wired',
  'Samsung Galaxy A55 256GB': '6.6" Super AMOLED, 120Hz|Exynos 1480|50MP + 12MP ultra-wide + 5MP macro|5000 mAh|25W wired',
  'Samsung Galaxy A35 128GB': '6.6" Super AMOLED, 120Hz|Exynos 1380|50MP + 8MP ultra-wide + 5MP macro|5000 mAh|25W wired',
  'Samsung Galaxy A15 128GB': '6.5" Super AMOLED, 90Hz|MediaTek Helio G99|50MP + 5MP ultra-wide + 2MP macro|5000 mAh|25W wired',
  'Samsung Galaxy M54 256GB': '6.7" Super AMOLED Plus, 120Hz|Exynos 1380|108MP + 8MP ultra-wide + 2MP macro|6000 mAh|25W wired',
  'Samsung Galaxy M34 128GB': '6.5" Super AMOLED, 120Hz|Exynos 1280|50MP + 8MP ultra-wide + 2MP macro|6000 mAh|25W wired',
  'Samsung Galaxy Z Fold 7 512GB': '8.0" Foldable AMOLED 2X + 6.5" cover, 120Hz|Snapdragon 8 Elite for Galaxy|200MP + 12MP ultra-wide + 10MP 3x|4400 mAh|25W wired, 15W wireless',
  'Samsung Galaxy Z Fold 5 256GB': '7.6" Foldable AMOLED 2X + 6.2" cover, 120Hz|Snapdragon 8 Gen 2 for Galaxy|50MP + 12MP ultra-wide + 10MP 3x|4400 mAh|25W wired, 15W wireless',
  'Samsung Galaxy Z Fold 4 256GB': '7.6" Foldable AMOLED 2X + 6.2" cover, 120Hz|Snapdragon 8+ Gen 1|50MP + 12MP ultra-wide + 10MP 3x|4400 mAh|25W wired, 15W wireless',
  'Samsung Galaxy Z Flip 7 256GB': '6.9" Foldable AMOLED 2X + 4.1" cover, 120Hz|Exynos 2500|50MP + 12MP ultra-wide|4300 mAh|25W wired, 15W wireless',
  'Samsung Galaxy Z Flip 5 256GB': '6.7" Foldable AMOLED 2X + 3.4" cover, 120Hz|Snapdragon 8 Gen 2 for Galaxy|12MP + 12MP ultra-wide|3700 mAh|25W wired, 15W wireless',
  'Samsung Galaxy Z Flip 4 128GB': '6.7" Foldable AMOLED 2X + 1.9" cover, 120Hz|Snapdragon 8+ Gen 1|12MP + 12MP ultra-wide|3700 mAh|25W wired, 15W wireless',
  'Xiaomi 15 Ultra 512GB': '6.73" LTPO AMOLED, 120Hz|Snapdragon 8 Elite|200MP + 50MP ultra-wide + 50MP 3x + 200MP 4.3x|6000 mAh|90W wired, 80W wireless',
  'Xiaomi 15 512GB': '6.36" LTPO AMOLED, 120Hz|Snapdragon 8 Elite|50MP + 50MP ultra-wide + 50MP 3x|5240 mAh|90W wired, 50W wireless',
  'Xiaomi 15T Pro 512GB': '6.83" AMOLED, 144Hz|MediaTek Dimensity 9400+|50MP + 12MP ultra-wide + 50MP 5x|5500 mAh|90W wired, 50W wireless',
  'Xiaomi 15T 256GB': '6.83" AMOLED, 120Hz|MediaTek Dimensity 8400 Ultra|50MP + 12MP ultra-wide + 50MP 2x|5500 mAh|67W wired',
  'Xiaomi 14T Pro 512GB': '6.67" AMOLED, 144Hz|MediaTek Dimensity 9300+|50MP + 12MP ultra-wide + 50MP 2.6x|5000 mAh|120W wired, 50W wireless',
  'Xiaomi 14T 512GB': '6.67" AMOLED, 144Hz|MediaTek Dimensity 8300 Ultra|50MP + 12MP ultra-wide + 50MP 2x|5000 mAh|67W wired',
  'Xiaomi Redmi Note 15 Pro 256GB': '6.83" AMOLED, 120Hz|MediaTek Dimensity 7400 Ultra|200MP + 8MP ultra-wide + 2MP macro|5500 mAh|45W wired',
  'Xiaomi Redmi Note 14 Pro+ 256GB': '6.67" AMOLED, 120Hz|Snapdragon 7s Gen 3|200MP + 8MP ultra-wide + 2MP macro|5110 mAh|90W wired',
  'Xiaomi Redmi Note 14 Pro 256GB': '6.67" AMOLED, 120Hz|MediaTek Helio G100 Ultra|200MP + 8MP ultra-wide + 2MP macro|5500 mAh|45W wired',
  'Xiaomi Redmi Note 14 128GB': '6.67" AMOLED, 120Hz|MediaTek Helio G99 Ultra|108MP + 8MP ultra-wide + 2MP macro|5500 mAh|33W wired',
  'Xiaomi Redmi 13 128GB': '6.79" IPS LCD, 90Hz|MediaTek Helio G91 Ultra|108MP + 2MP depth|5030 mAh|33W wired',
  'Xiaomi Redmi 13C 128GB': '6.74" IPS LCD, 90Hz|MediaTek Helio G85|50MP + 2MP macro|5000 mAh|18W wired',
  'Xiaomi POCO X7 Pro 512GB': '6.67" AMOLED, 120Hz|MediaTek Dimensity 8400 Ultra|50MP + 8MP ultra-wide|6000 mAh|90W wired',
  'Xiaomi POCO F7 256GB': '6.83" AMOLED, 120Hz|Snapdragon 8s Gen 4|50MP + 8MP ultra-wide|6500 mAh|90W wired',
  'Xiaomi POCO M7 Pro 256GB': '6.67" AMOLED, 120Hz|MediaTek Dimensity 7025 Ultra|50MP + 2MP depth|5110 mAh|45W wired',
  'Xiaomi POCO M7 128GB': '6.88" IPS LCD, 120Hz|Snapdragon 685|50MP + 2MP depth|7000 mAh|33W wired',
  'Xiaomi POCO M6 128GB': '6.79" IPS LCD, 90Hz|MediaTek Helio G91 Ultra|108MP + 2MP depth|5030 mAh|33W wired',
  'Xiaomi POCO M6 Pro 256GB': '6.67" AMOLED, 120Hz|MediaTek Helio G99 Ultra|64MP + 8MP ultra-wide + 2MP macro|5000 mAh|67W wired',
};

// Base-config RAM per catalog model (GB). Only models whose standard RAM is
// well established are listed; anything absent stays blank for the admin to
// fill in rather than guessing. Used for the specs sheet, the products.ram
// backfill (catalog v16) and new catalog inserts.
const RAM_BY_NAME = {
  'iPhone 17 Pro Max 256GB': '12GB', 'iPhone 17 Pro 256GB': '12GB', 'iPhone 17 256GB': '8GB', 'iPhone Air 256GB': '12GB',
  'iPhone 16 Pro Max 256GB': '8GB', 'iPhone 16 Pro 256GB': '8GB', 'iPhone 16 Plus 128GB': '8GB', 'iPhone 16 128GB': '8GB',
  'iPhone 15 Pro Max 256GB': '8GB', 'iPhone 15 Pro 256GB': '8GB', 'iPhone 15 Pro 256GB (مستعمل بحالة ممتازة)': '8GB',
  'iPhone 15 128GB': '6GB', 'iPhone 14 Pro Max 256GB': '6GB', 'iPhone 14 128GB': '6GB',
  'iPhone 13 Pro 256GB': '6GB', 'iPhone 13 Pro Max 256GB': '6GB', 'iPhone 13 128GB': '4GB', 'iPhone 11 128GB': '4GB',
  'Samsung Galaxy S25 Ultra 512GB': '12GB', 'Samsung Galaxy S25 256GB': '12GB',
  'Samsung Galaxy S24 Ultra 512GB': '12GB', 'Samsung Galaxy S24 Plus 256GB': '12GB', 'Samsung Galaxy S24 256GB': '8GB',
  'Samsung Galaxy S23 256GB': '8GB', 'Samsung Galaxy S24 FE 256GB': '8GB',
  'Samsung Galaxy A56 256GB': '8GB', 'Samsung Galaxy A55 256GB': '8GB', 'Samsung Galaxy A35 128GB': '6GB',
  'Samsung Galaxy M54 256GB': '8GB', 'Samsung Galaxy M34 128GB': '6GB',
  'Samsung Galaxy Z Fold 7 512GB': '12GB', 'Samsung Galaxy Z Fold 5 256GB': '12GB', 'Samsung Galaxy Z Fold 4 256GB': '12GB',
  'Samsung Galaxy Z Flip 7 256GB': '12GB', 'Samsung Galaxy Z Flip 5 256GB': '8GB', 'Samsung Galaxy Z Flip 4 128GB': '8GB',
  'Xiaomi 15 Ultra 512GB': '16GB', 'Xiaomi 15 512GB': '12GB', 'Xiaomi 15T Pro 512GB': '12GB', 'Xiaomi 15T 256GB': '12GB',
  'Xiaomi 14T Pro 512GB': '12GB', 'Xiaomi 14T 512GB': '12GB',
  'Xiaomi Redmi Note 14 Pro+ 256GB': '8GB', 'Xiaomi Redmi Note 14 Pro 256GB': '8GB', 'Xiaomi Redmi Note 14 128GB': '6GB',
  'Xiaomi Redmi 13C 128GB': '4GB',
  'Xiaomi POCO X7 Pro 512GB': '12GB', 'Xiaomi POCO F7 256GB': '12GB', 'Xiaomi POCO M7 Pro 256GB': '8GB',
  'Xiaomi POCO M6 Pro 256GB': '8GB', 'Xiaomi POCO M6 128GB': '6GB',
};

const fam = name => {
  if (/^iPhone/.test(name)) return 'apple';
  if (/^Samsung/.test(name)) { if (/Z Flip|Z Fold/.test(name)) return 'fold'; if (/Galaxy [SAM]\d/.test(name)) return 'galaxyA'; return 'galaxyS'; }
  if (/^Xiaomi Redmi/.test(name)) return 'redmi';
  if (/^Xiaomi POCO/.test(name)) return 'poco';
  if (/^Xiaomi/.test(name)) return 'xiaomi';
  return null;
};
const FEATURES = {
  apple: {
    ar: ['شاشة Super Retina XDR بألوان دقيقة وسطوع عالٍ في الشمس', 'معالج A-series يقدّم أداء سريعاً وتحديثات لسنوات', 'كاميرا احترافية بتصوير ليلي وفيديو 4K وتثبيت ممتاز', 'ضمان حقيقي 12 شهراً وفحص IMEI قبل التسليم'],
    en: ['Super Retina XDR display with accurate colour and strong outdoor brightness', 'A-series chip for fast performance and years of updates', 'Pro camera with Night mode, 4K video and excellent stabilisation', '12-month real warranty with IMEI checked before handover'],
  },
  galaxyS: {
    ar: ['شاشة AMOLED 2X بتردد 120Hz سلسة جداً', 'كاميرا 200 ميجابكسل بتقريب بصري وتصوير ليلي', 'قلم S Pen ومزايا Galaxy AI على طرازات Ultra', 'بطارية تدوم اليوم بالكامل مع شحن سريع'],
    en: ['AMOLED 2X 120Hz display that stays silky smooth', 'Up to 200MP camera with optical zoom and Nightography', 'S Pen and Galaxy AI features on Ultra models', 'All-day battery with fast charging'],
  },
  galaxyA: {
    ar: ['شاشة Super AMOLED بتردد 120Hz في الفئة المتوسطة', 'بطارية 5000 مللي أمبير تكفي أكثر من يوم', 'كاميرا 50 ميجابكسل بتثبيت بصري OIS', 'تحديثات أندرويد لسنوات بسعر مناسب'],
    en: ['Super AMOLED 120Hz display in the mid-range', '5000 mAh battery that lasts well over a day', '50MP camera with optical stabilisation (OIS)', 'Years of Android updates at a fair price'],
  },
  fold: {
    ar: ['شاشة قابلة للطي بخط انحناء محسّن ومفصلة معدنية', 'شاشة خارجية كاملة للاستخدام السريع', 'وضع Flex يثبّت الجهاز نصف مفتوح للتصوير والمكالمات', 'أداء راقٍ من معالج Snapdragon الرائد'],
    en: ['Foldable screen with a refined crease and metal hinge', 'Full cover display for quick use when closed', 'Flex mode holds the phone half-open for shooting and calls', 'Flagship Snapdragon performance'],
  },
  xiaomi: {
    ar: ['معالج رائد بأداء عالٍ في الألعاب والتصوير', 'شاشة AMOLED بتردد 120Hz وسطوع عالٍ', 'شحن سريع 90 واط ومحول داخل العلبة', 'كاميرا Leica في الطرازات الرائدة'],
    en: ['Flagship chipset for heavy gaming and photography', '120Hz AMOLED display with high brightness', '90W fast charging with the adapter in the box', 'Leica optics on flagship models'],
  },
  redmi: {
    ar: ['شاشة AMOLED وبطارية كبيرة في فئة اقتصادية', 'كاميرا 108 أو 200 ميجابكسل بتفاصيل عالية', 'شحن سريع ومحول داخل العلبة', 'قيمة عالية مقابل السعر'],
    en: ['AMOLED display and a big battery at a budget price', '108MP or 200MP camera with high detail', 'Fast charging with the adapter included', 'Strong value for the money'],
  },
  poco: {
    ar: ['أداء ألعاب قوي بسعر تنافسي', 'شاشة عالية التردد وبطارية كبيرة', 'شحن سريع جداً 90 واط', 'تبريد محسّن للاستخدام الطويل'],
    en: ['Strong gaming performance at a competitive price', 'High-refresh display and a large battery', 'Very fast 90W charging', 'Improved cooling for long sessions'],
  },
};
const USAGE = {
  apple: { ar: 'افتح العلبة وتأكد من رقم IMEI المطبوع على الجهاز ومطابقته للفاتورة. شغّل الجهاز وحوّل بياناتك من هاتفك القديم عبر Quick Start. فعّل Face ID وكلمة مرور قوية، ثم ثبّت التطبيقات من App Store. استخدم شاحن 20 واط أو أعلى، وتجنّب الشواحن مجهولة المصدر.', en: 'Open the box and match the IMEI printed on the device with the invoice. Power on and move your data from the old phone with Quick Start. Set up Face ID and a strong passcode, then install your apps from the App Store. Use a 20W charger or higher and avoid unbranded adapters.' },
  galaxyS: { ar: 'انقل بياناتك من هاتفك القديم عبر Smart Switch، ثم سجّل بصمة الإصبع ووجهك. فعّل شحن 45 واط للطرازات الرائدة لتحصل على 60% في نصف ساعة. ثبّت تحديثات النظام من الإعدادات للحصول على أحدث مزايا Galaxy AI.', en: 'Move your data with Smart Switch, then register your fingerprint and face. Enable 45W charging on flagship models to reach about 60% in half an hour. Install system updates from Settings to get the latest Galaxy AI features.' },
  galaxyA: { ar: 'انقل بياناتك عبر Smart Switch، وفعّل قفل الشاشة ببصمة الإصبع. اضبط معدل تحديث الشاشة على 120Hz من الإعدادات للحصول على أفضل سلاسة. استخدم شاحن 25 واط، وابتعد عن الشواحن الرخيصة للحفاظ على عمر البطارية.', en: 'Move your data with Smart Switch and set up fingerprint unlock. Switch the display to 120Hz in Settings for the smoothest feel. Use a 25W charger and avoid cheap adapters to protect battery life.' },
  fold: { ar: 'افتح الجهاز بحذر من المنتصف ولا تضغط على الشاشة الداخلية بقلم أو بأظافر. استخدم الشاشة الخارجية للمهام السريعة، والداخلية للعمل وتعدد المهام. عند التصوير في وضع Flex ضع الجهاز نصف مفتوح على سطح مستوٍ.', en: 'Open the device gently from the middle and never press the inner screen with a pen or fingernail. Use the cover screen for quick tasks and the inner screen for work and multitasking. For Flex-mode photos, rest the phone half-open on a flat surface.' },
  xiaomi: { ar: 'أكمل إعداد HyperOS وانسخ بياناتك من هاتفك القديم. استخدم الشاحن المرفق للحصول على أعلى سرعة شحن. فعّل وضع 120Hz من الإعدادات، وحدّث تطبيق الكاميرا لاستخدام أوضاع Leica.', en: 'Finish the HyperOS setup and copy your data from the old phone. Use the included charger for the fastest charging speed. Turn on 120Hz in Settings and update the camera app to use the Leica modes.' },
  redmi: { ar: 'أكمل إعداد HyperOS وانسخ بياناتك. فعّل معدل التحديث العالي من الإعدادات لتحصل على سلاسة أفضل. استخدم الشاحن المرفق، واشحن بين 20% و85% للحفاظ على عمر البطارية.', en: 'Complete the HyperOS setup and copy your data. Turn on the high refresh rate in Settings for smoother scrolling. Use the included charger and keep the battery between 20% and 85% for longevity.' },
  poco: { ar: 'أكمل إعداد HyperOS، ثم فعّل وضع الأداء العالي (Performance) من إعدادات البطارية عند الألعاب. استخدم الشاحن المرفق 90 واط، وتجنّب اللعب أثناء الشحن لفترات طويلة.', en: 'Finish the HyperOS setup, then enable Performance mode from battery settings when gaming. Use the included 90W charger and avoid long gaming sessions while charging.' },
};

// Accessories: specs + copy per product type (Arabic product names come from the catalog).
const ACC = {
  protector: {
    specs: [['Build', '9H tempered glass / ceramic film'], ['Hardness', '9H anti-scratch'], ['Features', 'Oleophobic, case-friendly edges'], ['Compatibility', 'See product name'], ['Warranty', '14 days against defects']],
    ar: { f: ['حماية من الخدوش والصدمات بطبقة 9H', 'طبقة مقاومة للبصمات وشفافية عالية', 'حواف منحنية متوافقة مع الجراب', 'تركيب سهل بدون فقاعات'], u: 'نظّف الشاشة من الغبار بمسحة الكحول المرفقة. أزل الطبقة الواقية من الزجاج وضعها بمحاذاة الحواف ثم اضغط من المنتصف للخارج. لا تستخدم الجهاز قبل التأكد من خلو الشاشة من الفقاعات.' },
    en: { f: ['9H scratch and impact protection', 'Oleophobic coating with high clarity', 'Curved edges that fit most cases', 'Easy bubble-free installation'], u: 'Clean the screen with the included alcohol wipe. Peel the protective film and align the glass with the edges, then press from the centre outwards. Do not use the phone until the screen is bubble-free.' },
  },
  case: {
    specs: [['Build', 'Shock-absorbing polymer / leather'], ['Features', 'Raised camera and screen lips'], ['Compatibility', 'See product name'], ['Warranty', '14 days against defects']],
    ar: { f: ['حماية من الصدمات بحواف مرتفعة حول الكاميرا والشاشة', 'خامة مريحة في اليد ولا تترك أثراً', 'فتحات دقيقة للأزرار والمنافذ', 'يدعم الشحن اللاسلكي في الموديلات المتوافقة'], u: 'ركّب الجراب من زاوية واحدة ثم ثبّت باقي الحواف بالضغط الخفيف. أزل الجراب عند التنظيف بقطعة قماش رطبة، وتجنّب تعريضه للحرارة العالية.' },
    en: { f: ['Shock protection with raised camera and screen lips', 'Comfortable material that leaves no marks', 'Precise cut-outs for buttons and ports', 'Wireless charging compatible on supported models'], u: 'Fit one corner first, then press the remaining edges into place. Remove it for cleaning with a damp cloth and keep it away from high heat.' },
  },
  audio: {
    specs: [['Type', 'Bluetooth wireless'], ['Battery', 'Up to 24h with case'], ['Features', 'Touch controls, ENC mic'], ['Compatibility', 'iOS / Android'], ['Warranty', '6 months']],
    ar: { f: ['اتصال بلوتوث سريع وثابت', 'عزل ضوضاء للمكالمات', 'بطارية تكفي يوم كامل مع علبة الشحن', 'تحكم باللمس وتشغيل تلقائي'], u: 'افتح العلبة وضع السماعة قرب هاتفك ثم اخترها من قائمة البلوتوث. اشحنها بالكابل المرفق قبل أول استخدام. نظّف فتحات السماعة بفرشاة ناعمة كل فترة.' },
    en: { f: ['Fast, stable Bluetooth pairing', 'Call noise reduction', 'A full day of battery with the charging case', 'Touch controls and auto play'], u: 'Open the case near your phone and pick the earbuds from the Bluetooth list. Charge them with the included cable before first use, and clean the speaker mesh with a soft brush now and then.' },
  },
  charger: {
    specs: [['Output', 'Fast charge (see product name)'], ['Ports', 'USB-C / USB-A'], ['Features', 'Over-current and over-heat protection'], ['Compatibility', 'iPhone / Android / tablets'], ['Warranty', '12 months']],
    ar: { f: ['شحن سريع آمن مع حماية من الحرارة والتيار الزائد', 'حجم صغير مناسب للسفر', 'متوافق مع الآيفون والأندرويد', 'ضمان 12 شهراً'], u: 'وصّل الشاحن بمقبس أرضي ثم بكابل الجهاز الأصلي. تجنّب استخدامه في الرطوبة، وافصله من المقبس عند عدم الاستخدام.' },
    en: { f: ['Safe fast charging with heat and over-current protection', 'Compact size for travel', 'Works with iPhone and Android', '12-month warranty'], u: 'Plug the adapter into a grounded socket and connect the original cable of your device. Keep it away from moisture and unplug it when not in use.' },
  },
  cable: {
    specs: [['Length', '1 metre'], ['Build', 'Braided nylon, reinforced ends'], ['Output', 'Up to 20W / 3A'], ['Warranty', '6 months']],
    ar: { f: ['جدل نايلون يتحمل الثني المتكرر', 'أطراف معزّزة ضد القطع', 'يدعم الشحن السريع ونقل البيانات', 'طول مناسب للاستخدام اليومي'], u: 'استخدم الكابل مع شاحن أصلي مطابق. لا تسحب الكابل من طرفه، ولفّه بشكل دائري عند التخزين.' },
    en: { f: ['Braided nylon that survives repeated bending', 'Reinforced connectors', 'Supports fast charging and data transfer', 'Practical everyday length'], u: 'Use it with a matching original adapter. Never pull the cable by the wire, and coil it loosely for storage.' },
  },
  power: {
    specs: [['Capacity', '20000 mAh'], ['Output', '22.5W fast charge, 2 ports'], ['Features', 'Digital display, pass-through charging'], ['Warranty', '12 months']],
    ar: { f: ['سعة 20000 مللي أمبير تشحن الهاتف عدة مرات', 'شحن سريع 22.5 واط ومنفذان', 'شاشة تعرض النسبة المتبقية', 'حماية من الحرارة والتيار الزائد'], u: 'اشحن الباور بانك بالكامل قبل أول استخدام. استخدم كابل الجهاز الأصلي، وتجنّب شحنه تحت الشمس المباشرة.' },
    en: { f: ['20000 mAh capacity, several phone charges', '22.5W fast charging with two ports', 'Display showing the remaining percentage', 'Heat and over-current protection'], u: 'Charge it fully before first use, connect your original cable, and avoid charging it in direct sunlight.' },
  },
  watch: {
    specs: [['Display', 'AMOLED always-on'], ['Battery', 'Up to 7 days'], ['Features', 'Heart rate, SpO2, sleep, calls'], ['Compatibility', 'iOS / Android'], ['Warranty', '12 months']],
    ar: { f: ['شاشة AMOLED واضحة في الشمس', 'متابعة النبض والأكسجين والنوم', 'مكالمات وإشعارات من الهاتف', 'بطارية تدوم أسبوعاً بالاستخدام العادي'], u: 'اشحن الساعة بالكامل، ثم ثبّت تطبيق الساعة على هاتفك واقرنها بالبلوتوث. اضبط السوار بحيث يلامس الجلد من غير ضغط، ونظّف المستشعر الخلفي أسبوعياً.' },
    en: { f: ['AMOLED display that stays readable outdoors', 'Heart rate, SpO2 and sleep tracking', 'Calls and notifications from your phone', 'A week of battery in normal use'], u: 'Charge it fully, install the watch app on your phone and pair over Bluetooth. Wear the strap snug but not tight, and clean the rear sensor weekly.' },
  },
  part: {
    specs: [['Type', 'Replacement part'], ['Quality', 'Service pack grade'], ['Compatibility', 'See product name'], ['Warranty', '14 days against defects']],
    ar: { f: ['قطعة بديلة بجودة قطع الخدمة', 'تُركّب بواسطة فني متخصص', 'متوافقة مع الموديل المذكور', 'ضمان 14 يوماً على القطعة'], u: 'التركيب يتطلب فك الجهاز وأدوات متخصصة. اطلب التركيب من فني الصيانة في Z.STORE للحفاظ على الضمان.' },
    en: { f: ['Service-pack grade replacement part', 'Fitted by a trained technician', 'Matches the model in the product name', '14-day part warranty'], u: 'Fitting needs specialist tools and disassembly. Have it installed by the Z.STORE repair team to keep the warranty valid.' },
  },
};
function accType(name) {
  if (/شاشة حماية|حماية/.test(name)) return 'protector';
  if (/جراب/.test(name)) return 'case';
  if (/سماعة/.test(name)) return 'audio';
  if (/كابل/.test(name)) return 'cable';
  if (/باور بانك/.test(name)) return 'power';
  if (/شاحن/.test(name)) return 'charger';
  if (/ساعة/.test(name)) return 'watch';
  if (/شاشة|قطعة/.test(name)) return 'part';
  return 'case';
}
function content(name) {
  const famKey = fam(name);
  if (famKey && PHONES[name]) {
    const vals = PHONES[name].split('|');
    const keys = ['Display', 'Chipset', 'Camera', 'Battery', 'Charging'];
    const specs = keys.map((k, i) => ({ k, v: vals[i] || '' }));
    if (RAM_BY_NAME[name]) specs.splice(2, 0, { k: 'RAM', v: RAM_BY_NAME[name] });
    specs.push({ k: 'OS', v: famKey === 'apple' ? 'iOS 26' : famKey === 'xiaomi' || famKey === 'redmi' || famKey === 'poco' ? 'Android 15 · HyperOS 2' : 'Android 15 · One UI 7' });
    specs.push({ k: 'Network', v: name === 'iPhone 11 128GB' ? '4G LTE' : '5G' });
    const f = FEATURES[famKey], u = USAGE[famKey];
    return { specs, features: { ar: f.ar, en: f.en }, usage: { ar: u.ar, en: u.en } };
  }
  const t = ACC[accType(name)];
  if (!t) return null;
  return { specs: t.specs.map(([k, v]) => ({ k, v })), features: { ar: t.ar.f, en: t.en.f }, usage: { ar: t.ar.u, en: t.en.u } };
}
module.exports = { content, LABEL_AR, PHONES, ACC, RAM_BY_NAME };

