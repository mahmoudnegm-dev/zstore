// Z.STORE storefront i18n: Arabic (default) + English, RTL/LTR aware.
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

const LangCtx = createContext(null);
export const useLang = () => useContext(LangCtx);

export function LangProvider({ children }) {
  const [lang, setLang] = useState(() => { try { const q = new URLSearchParams(location.search).get('lang'); const saved = localStorage.getItem('zs_lang'); return (q === 'en' || q === 'ar') ? q : (saved === 'en' ? 'en' : 'ar'); } catch { return 'ar'; } });
  useEffect(() => {
    try { localStorage.setItem('zs_lang', lang); } catch {}
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);
  const t = useCallback((k, vars) => {
    let s = (DICT[lang] && DICT[lang][k]) ?? DICT.en[k] ?? k;
    if (vars) for (const [kk, vv] of Object.entries(vars)) s = s.replace('{' + kk + '}', vv);
    return s;
  }, [lang]);
  const value = { lang, ar: lang === 'ar', setLang, t };
  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>;
}

export const DICT = {
  ar: {
    search: 'بحث', nav_home: 'الرئيسية', nav_offers: 'العروض', nav_repair: 'الصيانة', nav_warranty: 'الضمان', nav_contact: 'تواصل معنا',
    nav_products: 'المنتجات', nav_brands: 'البراندات', all_brands: 'كل البراندات', brands_title: 'تصفح حسب البراند', brands_sub: 'اختر البراند لعرض كل الموديلات المتاحة', menu: 'القائمة', search_ph: 'ابحث عن منتج...', order_now: 'اطلب الآن', cart: 'السلة',
    all_products: 'كل المنتجات', view_all: 'عرض كل المنتجات', offers: 'العروض', deals: 'أقوى التخفيضات', latest: 'وصل حديثاً',
    about_more: 'اكتشف المزيد', location_title: 'موقعنا في دلجمون', contact_title: 'تواصل معنا',
    shop_now: 'تسوق الآن', see_offer: 'شاهد العرض', out_of_stock: 'نفدت الكمية', in_stock: 'متوفر', only_left: 'متبقي {n} فقط',
    warranty_m: 'ضمان {n} شهر', cond_new: 'جديد', cond_used: 'مستعمل', cond_refurbished: 'مجدد', new_warranty: 'جديد بضمان',
    color: 'اللون', storage: 'السعة', add_to_cart: 'أضف إلى السلة', buy_now: 'اشتري الآن', order_wa: 'اطلب عبر واتساب',
    added_toast: 'تمت الإضافة إلى السلة', related: 'منتجات مشابهة', browse: 'تصفح المنتجات', play_colors: 'عرض كل الألوان', pause: 'إيقاف',
    cart_empty: 'السلة فارغة', total: 'الإجمالي', order_data: 'بيانات الطلب', name: 'الاسم', phone: 'رقم الهاتف',
    address: 'العنوان', payment: 'طريقة الدفع', choose: 'اختر', notes: 'ملاحظات', confirm_order: 'تأكيد الطلب',
    cod_note: 'الدفع عند الاستلام أو حسب الاتفاق. لا يتم خصم أي مبلغ أونلاين.',
    order_received: 'تم استلام طلبك', order_no: 'رقم الطلب', order_confirm_note: 'سنتواصل معك لتأكيد الطلب. يمكنك أيضاً إرساله عبر واتساب لتسريع التأكيد.',
    send_wa: 'إرسال عبر واتساب', continue_shopping: 'متابعة التسوق',
    repair_title: 'خدمة الصيانة', track_title: 'تتبع حالة جهازك', track: 'تتبع', code_ph: 'كود الصيانة (REP-00001-123)',
    phone_ph: 'رقم الهاتف المسجل', last_update: 'آخر تحديث', cost: 'التكلفة', paid: 'المدفوع',
    request_repair: 'اطلب صيانة', device_ph: 'نوع الجهاز والعطل', send_request: 'إرسال الطلب', req_sent: 'تم تسجيل طلب الصيانة وسنتواصل معك قريباً',
    warranty_title: 'فحص الضمان', imei_ph: 'رقم IMEI', check: 'فحص', sold_at: 'تاريخ البيع', ends_at: 'ينتهي الضمان',
    w_active: 'الضمان ساري', w_expired: 'انتهى الضمان',
    w_months: 'مدة الضمان', w_left: 'المتبقي', w_price: 'سعر الشراء', w_invoice: 'الفاتورة', w_month: 'شهر',
    contact_name: 'الاسم', contact_email: 'البريد الإلكتروني', contact_msg: 'رسالتك', send_msg: 'إرسال الرسالة',
    msg_sent: 'تم إرسال رسالتك. شكراً لك!', msg_sent_sub: 'سنتواصل معك في أقرب وقت.',
    f_search: 'بحث', f_search_ph: 'اسم المنتج', f_cat: 'التصنيف', f_brand: 'الماركة', f_cond: 'الحالة',
    f_price: 'السعر (من - إلى)', f_in_stock: 'المتوفر فقط', f_offers: 'العروض فقط', f_clear: 'مسح الفلاتر', all: 'الكل',
    n_products: '{n} منتج', sort_featured: 'الأكثر تميزاً', sort_newest: 'الأحدث', sort_price_asc: 'السعر: من الأقل', sort_price_desc: 'السعر: من الأعلى',
    no_results: 'لا توجد منتجات مطابقة.', prev: 'السابق', next: 'التالي',
    not_found: 'الصفحة غير موجودة', cat_not_found: 'القسم غير موجود', no_products_cat: 'لا توجد منتجات في هذا القسم حالياً.',
    boot_error: 'تعذّر تحميل المتجر. تحقق من الاتصال ثم حاول مرة أخرى.', retry: 'إعادة المحاولة', load_error: 'حدث خطأ أثناء التحميل.',
    quick_links: 'روابط سريعة', sections: 'الأقسام', follow_us: 'تابعنا على وسائل التواصل', rights: 'جميع الحقوق محفوظة.',
    credit: 'Mahmoud Negm & Mahmoud Abo Gazia',
    credit_by: 'تصميم وتطوير',
    source_link: 'رابط المصدر',
    wa_inquire: 'مرحباً، أريد الاستفسار', wa_order_product: 'مرحباً، أريد طلب منتج من Z.STORE', wa_hi: 'مرحباً',
    hero_iphone_t: 'iPhone', hero_iphone_s: 'أحدث أجهزة آبل بضمان رسمي',
    hero_samsung_t: 'اكتشف عالم سامسونج', hero_samsung_s: 'تسوق الآن من Z.STORE أفضل أجهزة سامسونج',
    hero_xiaomi_t: 'عالم شاومي', hero_xiaomi_s: 'أقوى المواصفات بأفضل الأسعار',
    hero_accessories_t: 'الإكسسوارات', hero_accessories_s: 'جرابات وشواحن وسماعات وساعات ذكية',
    hero_parts_t: 'قطع الغيار', hero_parts_s: 'قطع غيار أصلية للصيانة',
    hero_iphone_tag: 'أحدث أجهزة Apple بضمان رسمي', hero_samsung_tag: 'أحدث أجهزة Samsung بضمان الوكيل', hero_xiaomi_tag: 'أحدث أجهزة Xiaomi بأفضل سعر', hero_accessories_tag: 'كل ما يكمل جهازك', hero_parts_tag: 'قطع غيار أصلية بضمان',
    official_warranty: 'ضمان رسمي', best_prices: 'أفضل الأسعار', original_products: 'منتجات أصلية',
    rs_received: 'تم الاستلام', rs_diagnosing: 'قيد الفحص', rs_waiting_parts: 'بانتظار قطع الغيار', rs_repairing: 'جاري الإصلاح',
    rs_ready: 'جاهز للتسليم', rs_delivered: 'تم التسليم', rs_cancelled: 'ملغي',
    nav_wishlist: 'المفضلة', nav_compare: 'المقارنة', nav_trade: 'استبدال جهازك', nav_track: 'تتبع الطلب',
    add_wishlist: 'أضف للمفضلة', remove_wishlist: 'إزالة من المفضلة', add_compare: 'قارن', remove_compare: 'إزالة من المقارنة',
    compare_full: 'المقارنة لحد 3 أجهزة — شيل جهاز الأول', compare_now: 'قارن الآن', clear_all: 'مسح الكل',
    wishlist_empty: 'لسه مفيش مفضلة', wishlist_empty_sub: 'اضغط القلب على أي منتج وهيتحفظ هنا على جهازك.',
    compare_empty: 'اختار جهازين على الأقل للمقارنة', compare_empty_sub: 'اضغط «قارن» على أي منتج (لحد 3 أجهزة).',
    recently_viewed: 'شفتها مؤخرًا', flash_deals: 'عروض فلاش', flash_ends_day: 'عدّاد عروض اليوم — بينتهي بنهاية اليوم',
    flash_ends_week: 'عدّاد عروض الأسبوع — بينتهي بنهاية الأسبوع',
    d_day: 'يوم', d_hour: 'ساعة', d_min: 'دقيقة', d_sec: 'ثانية',
    installment: 'حاسبة التقسيط', months: 'المدة (شهور)', down_payment: 'المقدم', monthly: 'القسط الشهري التقديري',
    estimate_note: 'تقدير توضيحي بدون فوائد أو رسوم — الشروط النهائية من المتجر عند الشراء.',
    trade_title: 'استبدال جهازك القديم', trade_sub: 'قيّم جهازك في دقيقة واخصم قيمته من الجديد. التقييم النهائي بعد فحص الجهاز في الفرع.',
    estimate_range: 'القيمة التقديرية', estimate_only: 'رقم تقديري وليس عرض شراء نهائي.',
    notify_me: 'نبّهني عند التوفر', notify_saved: 'وصلنا طلبك — هنبلغك لما يتوفر', notify_note: 'هنبعتلك على الرقم ده لما المنتج يرجع يتوفر. وتقدر كمان تكلمنا على واتساب.',
    track_order_title: 'تتبع طلبك', track_order_sub: 'طلباتك بتظهر في حسابك بعد تسجيل الدخول بنفس رقم الهاتف اللي طلبت بيه.',
    view_my_orders: 'شوف طلباتي', saved_on_device: 'محفوظة على جهازك',
    colors_available: 'الألوان المتاحة', specs_title: 'المواصفات الكاملة', features_title: 'أهم المميزات', usage_title: 'طريقة الاستخدام',
    coupon: 'كود الخصم', coupon_ph: 'اكتب كود الخصم', apply: 'تطبيق', coupon_applied: 'تم تطبيق الخصم', coupon_invalid: 'الكود غير صالح أو منتهي',
    coupon_remove: 'إزالة الكود', subtotal: 'المجموع الفرعي', discount: 'الخصم', final_total: 'الإجمالي بعد الخصم',
    coupon_hint: 'الخصم النهائي بيتأكد من المتجر عند تأكيد الطلب.',
    reviews: 'تقييمات العملاء', reviews_count: '{n} تقييم', reviews_empty: 'لسه مفيش تقييمات منشورة للمنتج ده — كن أول من يقيّمه.',
    write_review: 'اكتب تقييمك', your_name: 'اسمك', your_rating: 'تقييمك', review_body: 'رأيك في المنتج',
    review_submit: 'إرسال التقييم', review_pending: 'شكراً! تقييمك وصل وهيظهر بعد مراجعته من المتجر.',
    review_error: 'تعذّر إرسال التقييم، حاول مرة تانية.', rating_required: 'اختار عدد النجوم الأول',
    newsletter: 'اشترك في عروضنا', newsletter_sub: 'سيب رقمك أو إيميلك وهنبعتلك أحدث العروض والمنتجات.',
    newsletter_ph: 'رقم الهاتف أو البريد الإلكتروني', newsletter_consent: 'موافق على استقبال العروض والأخبار من Z.STORE',
    newsletter_btn: 'اشترك', newsletter_ok: 'تمام، تم اشتراكك بنجاح!', newsletter_error: 'تعذّر الاشتراك دلوقتي، حاول مرة تانية.',
    nl_consent_req: 'لازم توافق على الاستقبال الأول', nl_contact_invalid: 'اكتب رقم هاتف أو بريد إلكتروني صحيح',
    suggest_products: 'منتجات', suggest_brands: 'براندات', suggest_none: 'مفيش اقتراحات مطابقة', suggest_loading: 'جاري البحث...',
    suggest_error: 'تعذّرت الاقتراحات — اضغط بحث لعرض النتائج', see_all_results: 'عرض كل النتائج',
    offers_active: 'عروض شغالة دلوقتي', offer_ends: 'ينتهي في', offer_ended: 'انتهى العرض', offer_products: 'يشمل {n} منتج',
    offers_none: 'مفيش عروض شغالة حالياً — تابعنا، العروض بتتجدد باستمرار.', offers_load_error: 'تعذّر تحميل العروض الحالية.',
    view_grid: 'عرض شبكي', view_list: 'عرض قائمة', price_ranges: 'نطاقات سريعة',
    home_reviews_sub: 'تقييمات العملاء بتظهر على صفحة كل منتج — افتح أي منتج وشوف رأي اللي اشتروه قبلك.',
    notify_failed: 'تعذّر إرسال التنبيه للمتجر دلوقتي. جرّب تاني أو ابعتلنا على واتساب.',
    sending: 'جاري الإرسال...',
    offer_discount: 'خصم العرض', delivery_fee: 'التوصيل', free: 'مجاني', view_cart: 'شوف السلة',
    loyalty_points: 'نقاط الولاء', points_earned: 'هتكسب {n} نقطة ولاء بعد تأكيد الطلب',
    loyalty_hint: 'نقطة لكل 100 جنيه من إجمالي طلبك، بتتضاف بعد تأكيد الطلب.',
    loyalty_redeem: 'استبدل نقاط الولاء', loyalty_balance: 'رصيدك {n} نقطة',
    loyalty_redeem_hint: 'النقطة بـ {v}، وبحد أقصى {max}% من قيمة الطلب بعد العروض والكوبون.',
    loyalty_use_max: 'استخدم الحد الأقصى', loyalty_discount: 'خصم نقاط الولاء',
    points_redeemed: 'استبدلت {n} نقطة ولاء في الطلب ده',
    variant_unavailable: 'الاختيار ده غير متاح حالياً، جرّب لون أو سعة تانية',
    f_storage: 'السعة', f_color: 'اللون', f_ram: 'الرام',
    no_results_sub: 'جرّب تخفف الفلاتر أو تدور بكلمة تانية.', quote_loading: 'بنحسب العروض المتاحة...',
    price_on_request: 'السعر يُحدد من المحل', payment_required: 'اختر طريقة الدفع الأول عشان نكمّل الطلب',
    unpriced_cart: 'فيه منتج سعره يُحدد من المحل في السلة — شيله وتواصل معنا لمعرفة سعره',
    offers_deals_note: 'مفيش عروض خاصة شغالة دلوقتي، لكن دي أقوى التخفيضات على المنتجات:',
  },
  en: {
    search: 'Search', nav_home: 'Home', nav_offers: 'Offers', nav_repair: 'Repair', nav_warranty: 'Warranty', nav_contact: 'Contact',
    nav_products: 'Products', nav_brands: 'Brands', all_brands: 'All brands', brands_title: 'Browse by brand', brands_sub: 'Pick a brand to see every model in stock', menu: 'Menu', search_ph: 'Search for a product...', order_now: 'Order Now', cart: 'Cart',
    all_products: 'All Products', view_all: 'View all products', offers: 'Offers', deals: 'Top Deals', latest: 'Just Arrived',
    about_more: 'Learn more', location_title: 'Our location in Delgemoun', contact_title: 'Contact Us',
    shop_now: 'Shop Now', see_offer: 'See the offer', out_of_stock: 'Out of stock', in_stock: 'In stock', only_left: 'Only {n} left',
    warranty_m: '{n} months warranty', cond_new: 'New', cond_used: 'Used', cond_refurbished: 'Refurbished', new_warranty: 'New with warranty',
    color: 'Color', storage: 'Storage', add_to_cart: 'Add to Cart', buy_now: 'Buy Now', order_wa: 'Order via WhatsApp',
    added_toast: 'Added to cart', related: 'Related products', browse: 'Browse products', play_colors: 'Play all colors', pause: 'Pause',
    cart_empty: 'Your cart is empty', total: 'Total', order_data: 'Order details', name: 'Name', phone: 'Phone number',
    address: 'Address', payment: 'Payment method', choose: 'Choose', notes: 'Notes', confirm_order: 'Confirm Order',
    cod_note: 'Cash on delivery or by agreement. No online payment is charged.',
    order_received: 'Order received', order_no: 'Order number', order_confirm_note: 'We will contact you to confirm the order. You can also send it via WhatsApp for faster confirmation.',
    send_wa: 'Send via WhatsApp', continue_shopping: 'Continue shopping',
    repair_title: 'Repair Service', track_title: 'Track your device', track: 'Track', code_ph: 'Repair code (REP-00001-123)',
    phone_ph: 'Registered phone number', last_update: 'Last update', cost: 'Cost', paid: 'Paid',
    request_repair: 'Request a repair', device_ph: 'Device type and issue', send_request: 'Send request', req_sent: 'Repair request received. We will contact you soon',
    warranty_title: 'Warranty Check', imei_ph: 'IMEI number', check: 'Check', sold_at: 'Sold on', ends_at: 'Warranty ends',
    w_active: 'Warranty active', w_expired: 'Warranty expired',
    w_months: 'Warranty period', w_left: 'Remaining', w_price: 'Purchase price', w_invoice: 'Invoice', w_month: 'months',
    contact_name: 'Name', contact_email: 'Email', contact_msg: 'Your message', send_msg: 'Send Message',
    msg_sent: 'Message sent. Thank you!', msg_sent_sub: 'We will get back to you soon.',
    f_search: 'Search', f_search_ph: 'Product name', f_cat: 'Category', f_brand: 'Brand', f_cond: 'Condition',
    f_price: 'Price (min - max)', f_in_stock: 'In stock only', f_offers: 'Offers only', f_clear: 'Clear filters', all: 'All',
    n_products: '{n} products', sort_featured: 'Featured', sort_newest: 'Newest', sort_price_asc: 'Price: low to high', sort_price_desc: 'Price: high to low',
    no_results: 'No matching products.', prev: 'Previous', next: 'Next',
    not_found: 'Page not found', cat_not_found: 'Category not found', no_products_cat: 'No products in this category yet.',
    boot_error: 'Could not load the store. Check your connection and try again.', retry: 'Retry', load_error: 'Something went wrong while loading.',
    quick_links: 'Quick Links', sections: 'Categories', follow_us: 'Follow us', rights: 'All rights reserved.',
    credit: 'Mahmoud Negm & Mahmoud Abo Gazia',
    credit_by: 'Designed & built by',
    source_link: 'Source link',
    wa_inquire: 'Hello, I have a question', wa_order_product: 'Hello, I want to order a product from Z.STORE', wa_hi: 'Hello',
    hero_iphone_t: 'iPhone', hero_iphone_s: "Apple's latest devices with official warranty",
    hero_samsung_t: 'Discover Samsung', hero_samsung_s: 'Shop the best Samsung devices at Z.STORE',
    hero_xiaomi_t: 'Xiaomi World', hero_xiaomi_s: 'Top specs at the best prices',
    hero_accessories_t: 'Accessories', hero_accessories_s: 'Cases, chargers, earphones and smart watches',
    hero_parts_t: 'Spare Parts', hero_parts_s: 'Genuine parts for repairs',
    hero_iphone_tag: "Apple's latest devices with official warranty", hero_samsung_tag: "Samsung's latest devices with official warranty", hero_xiaomi_tag: "Xiaomi's latest devices at the best price", hero_accessories_tag: "Everything your device needs", hero_parts_tag: "Genuine parts with warranty",
    official_warranty: 'Official warranty', best_prices: 'Best prices', original_products: 'Original products',
    rs_received: 'Received', rs_diagnosing: 'Diagnosing', rs_waiting_parts: 'Waiting for parts', rs_repairing: 'Repairing',
    rs_ready: 'Ready for pickup', rs_delivered: 'Delivered', rs_cancelled: 'Cancelled',
    nav_wishlist: 'Wishlist', nav_compare: 'Compare', nav_trade: 'Trade in', nav_track: 'Track order',
    add_wishlist: 'Add to wishlist', remove_wishlist: 'Remove from wishlist', add_compare: 'Compare', remove_compare: 'Remove from compare',
    compare_full: 'Compare holds up to 3 devices — remove one first', compare_now: 'Compare now', clear_all: 'Clear all',
    wishlist_empty: 'Your wishlist is empty', wishlist_empty_sub: 'Tap the heart on any product and it is saved here on your device.',
    compare_empty: 'Pick at least two devices to compare', compare_empty_sub: 'Tap Compare on any product (up to 3 devices).',
    recently_viewed: 'Recently viewed', flash_deals: 'Flash deals', flash_ends_day: "Today's deals countdown — ends at end of day",
    flash_ends_week: "This week's deals countdown — ends at end of week",
    d_day: 'days', d_hour: 'hrs', d_min: 'min', d_sec: 'sec',
    installment: 'Installment calculator', months: 'Term (months)', down_payment: 'Down payment', monthly: 'Estimated monthly payment',
    estimate_note: 'Illustrative estimate with no interest or fees — final terms are confirmed by the store at purchase.',
    trade_title: 'Trade in your old device', trade_sub: 'Value your device in a minute and deduct it from the new one. Final value is set after in-branch inspection.',
    estimate_range: 'Estimated value', estimate_only: 'An estimate, not a final purchase offer.',
    notify_me: 'Notify me when available', notify_saved: 'Request received — we will tell you when it is back', notify_note: 'We will message this number when the product is back in stock. You can also reach us on WhatsApp.',
    track_order_title: 'Track your order', track_order_sub: 'Your orders appear in your account when you sign in with the phone number you ordered with.',
    view_my_orders: 'View my orders', saved_on_device: 'Saved on your device',
    colors_available: 'Available colours', specs_title: 'Full specifications', features_title: 'Key features', usage_title: 'How to use it',
    coupon: 'Promo code', coupon_ph: 'Enter promo code', apply: 'Apply', coupon_applied: 'Discount applied', coupon_invalid: 'This code is invalid or expired',
    coupon_remove: 'Remove code', subtotal: 'Subtotal', discount: 'Discount', final_total: 'Total after discount',
    coupon_hint: 'The final discount is confirmed by the store when your order is confirmed.',
    reviews: 'Customer reviews', reviews_count: '{n} reviews', reviews_empty: 'No published reviews for this product yet — be the first to review it.',
    write_review: 'Write your review', your_name: 'Your name', your_rating: 'Your rating', review_body: 'What did you think of the product?',
    review_submit: 'Send review', review_pending: 'Thank you! Your review was received and will appear after store moderation.',
    review_error: 'Could not send your review, please try again.', rating_required: 'Please choose a star rating first',
    newsletter: 'Get our offers', newsletter_sub: 'Leave your phone or email and we will send you the latest offers and arrivals.',
    newsletter_ph: 'Phone number or email', newsletter_consent: 'I agree to receive offers and news from Z.STORE',
    newsletter_btn: 'Subscribe', newsletter_ok: 'Done, you are subscribed!', newsletter_error: 'Could not subscribe right now, please try again.',
    nl_consent_req: 'Please tick the consent box first', nl_contact_invalid: 'Enter a valid phone number or email',
    suggest_products: 'Products', suggest_brands: 'Brands', suggest_none: 'No matching suggestions', suggest_loading: 'Searching...',
    suggest_error: 'Suggestions unavailable — press Search to see results', see_all_results: 'See all results',
    offers_active: 'Offers running now', offer_ends: 'Ends', offer_ended: 'Offer ended', offer_products: 'Covers {n} products',
    offers_none: 'No offers running right now — check back, offers are refreshed often.', offers_load_error: 'Could not load current offers.',
    view_grid: 'Grid view', view_list: 'List view', price_ranges: 'Quick ranges',
    home_reviews_sub: 'Customer reviews appear on each product page — open any product to see what buyers said.',
    notify_failed: 'Could not send the alert to the store right now. Try again or message us on WhatsApp.',
    sending: 'Sending...',
    offer_discount: 'Offer discount', delivery_fee: 'Delivery', free: 'Free', view_cart: 'View cart',
    loyalty_points: 'Loyalty points', points_earned: 'You will earn {n} loyalty points once the order is confirmed',
    loyalty_hint: 'One point for every 100 EGP of your order total, added once the order is confirmed.',
    loyalty_redeem: 'Redeem loyalty points', loyalty_balance: 'Your balance: {n} points',
    loyalty_redeem_hint: 'Each point is worth {v}, up to {max}% of the order after offers and coupons.',
    loyalty_use_max: 'Use maximum', loyalty_discount: 'Loyalty points discount',
    points_redeemed: 'You redeemed {n} loyalty points on this order',
    variant_unavailable: 'That combination is unavailable right now, try another colour or storage',
    f_storage: 'Storage', f_color: 'Colour', f_ram: 'RAM',
    no_results_sub: 'Try fewer filters or a different search word.', quote_loading: 'Checking available offers...',
    price_on_request: 'Price on request', payment_required: 'Please choose a payment method to complete your order',
    unpriced_cart: 'An item in your cart is priced in shop only — remove it and contact us for its price',
    offers_deals_note: 'No special offers are running right now, but here are the biggest product discounts:',
  },
};

// ---- data translations (DB content is Arabic; EN shown when lang=en) ----
// English display labels for spec keys stored in Arabic (data stays as is; only the renderer maps them).
export const SPEC_KEY_EN = {
  'الشبكة': 'Network', 'التخزين': 'Storage', 'الرام': 'RAM', 'الشاشة': 'Display', 'المعالج': 'Processor',
  'الشرائح': 'SIM', 'البطارية': 'Battery', 'الكاميرا الخلفية': 'Rear camera', 'الكاميرا الأمامية': 'Front camera',
  'الكاميرا': 'Camera', 'مواصفة': 'Spec', 'الضمان': 'Warranty', 'الذاكرة الداخلية': 'Internal storage',
  'المصدر': 'Source', 'القلم': 'Stylus',
};
export const specKeyEn = (k) => SPEC_KEY_EN[k] || k;
// Arabic units inside spec values, shown in English only in English mode.
export const specValEn = (v) => String(v)
  .replace(/^سنة$/, '1 year')
  .replace(/(\d+(?:\.\d+)?)\s*جيجا/g, '$1 GB')
  .replace(/(\d+(?:\.\d+)?)\s*بوصة/g, '$1 inch')
  .replace(/(\d+\s*MP)\s*ثلاثية/g, '$1 triple')
  .replace(/^حتى\s*(\d+)\s*ساعة$/, 'Up to $1 hours');
export const CAT_EN = { iphone: 'iPhone', samsung: 'Samsung', xiaomi: 'Xiaomi', accessories: 'Accessories', parts: 'Spare Parts' };

export const SERIES_EN = {
  'شاشات الموبايلات': 'Screen Protectors', 'جرابات الموبايلات': 'Phone Cases', 'سماعات – Headphones': 'Headphones',
  'الشواحن – Chargers': 'Chargers & Power', 'السمارت واتش': 'Smart Watches', 'منتجات أخرى': 'Other Products',
};

export const COLOR_AR = {
  'Natural Titanium': 'تيتانيوم طبيعي', 'Black Titanium': 'تيتانيوم أسود', 'White Titanium': 'تيتانيوم أبيض', 'Blue Titanium': 'تيتانيوم أزرق',
  'Desert Titanium': 'تيتانيوم صحراوي', 'Black': 'أسود', 'White': 'أبيض', 'Lavender': 'لافندر', 'Sage': 'أخضر مريمي', 'Pink': 'وردي',
  'Teal': 'أخضر مزرق', 'Yellow': 'أصفر', 'Green': 'أخضر', 'Blue': 'أزرق', 'Red': 'أحمر', 'Midnight': 'كحلي', 'Purple': 'بنفسجي',
  'Deep Purple': 'بنفسجي غامق', 'Gold': 'ذهبي', 'Silver': 'فضي', 'Space Black': 'أسود فلكي', 'Graphite': 'جرافيت', 'Sierra Blue': 'أزرق سييرا',
  'Onyx Black': 'أسود أونيكس', 'Marble Gray': 'رمادي رخامي', 'Cobalt Violet': 'بنفسجي كوبالت', 'Amber Yellow': 'أصفر عنبري',
  'Phantom Black': 'أسود فانتوم', 'Cream': 'كريمي', 'Awesome Navy': 'كحلي', 'Awesome Lilac': 'ليلكي', 'Iceblue': 'أزرق جليدي',
  'Lemon': 'ليموني', 'Blue Black': 'أسود مزرق', 'Light Blue': 'أزرق فاتح', 'Dark Blue': 'أزرق غامق', 'Midnight Blue': 'أزرق ليلي',
  'Waterfall Blue': 'أزرق شلال', 'Prism Silver': 'فضي منشوري', 'Mint': 'نعناعي', 'Bora Purple': 'بنفسجي بورا', 'Pink Gold': 'ذهبي وردي',
  'Icy Blue': 'أزرق جليدي', 'Graygreen': 'رمادي مخضر', 'Beige': 'بيج', 'Gray': 'رمادي', 'Mocha Gold': 'ذهبي موكا',
  'Silver Chrome': 'فضي كروم', 'Titan Black': 'أسود تيتان', 'Titan Gray': 'رمادي تيتان', 'Titan Blue': 'أزرق تيتان',
  'Midnight Black': 'أسود ليلي', 'Ocean Blue': 'أزرق محيطي', 'Lime Green': 'أخضر ليموني', 'Mirage Purple': 'بنفسجي ميراج',
  'Coral Purple': 'بنفسجي مرجاني', 'Clear': 'شفاف', 'Brown': 'بني', 'Army Green': 'أخضر عسكري', 'Orange': 'برتقالي',
  'Space Black ': 'أسود فلكي', 'Cloud White': 'أبيض سحابي', 'Sky Blue': 'أزرق سماوي', 'Light Gold': 'ذهبي فاتح',
  'Titanium Silverblue': 'تيتانيوم أزرق فضي', 'Titanium Whitesilver': 'تيتانيوم فضي أبيض', 'Titanium Gray': 'تيتانيوم رمادي',
  'Icyblue': 'أزرق جليدي', 'Navy': 'كحلي', 'Silver Shadow': 'ظل فضي', 'Awesome Lightgray': 'رمادي فاتح', 'Awesome Graphite': 'جرافيت',
  'Awesome Olive': 'زيتوني', 'Awesome Pink': 'وردي', 'Blue Shadow': 'ظل أزرق', 'Jetblack': 'أسود داكن', 'Coralred': 'أحمر مرجاني',
  'Glacier Blue': 'أزرق جليدي',
};

export const NAME_EN = {
  'شاشة حماية سيراميك iPhone 16 Pro': 'Ceramic Screen Protector for iPhone 16 Pro',
  'شاشة حماية خصوصية iPhone 15': 'Privacy Screen Protector for iPhone 15',
  'شاشة حماية زجاج Galaxy S24 Ultra': 'Glass Screen Protector for Galaxy S24 Ultra',
  'شاشة حماية Redmi Note 14': 'Screen Protector for Redmi Note 14',
  'جراب MagSafe شفاف iPhone 16 Pro': 'Clear MagSafe Case for iPhone 16 Pro',
  'جراب جلد iPhone 15 Pro': 'Leather Case for iPhone 15 Pro',
  'جراب Armor ضد الصدمات Galaxy S24 Ultra': 'Shockproof Armor Case for Galaxy S24 Ultra',
  'جراب سيليكون أسود iPhone 17': 'Black Silicone Case for iPhone 17',
  'سماعة بلوتوث Earbuds Air': 'Earbuds Air Bluetooth Earphones',
  'سماعة رأس لاسلكية Over-Ear': 'Wireless Over-Ear Headphones',
  'سماعة سلكية Type-C': 'Wired Type-C Earphones',
  'سماعة رياضية Neckband': 'Neckband Sports Earphones',
  'شاحن 20W Type-C أصلي': 'Original 20W Type-C Charger',
  'شاحن 65W GaN ثلاثي المنافذ': '65W GaN 3-Port Charger',
  'كابل Type-C إلى Lightning 1 متر': 'Type-C to Lightning Cable 1m',
  'باور بانك 20000 mAh': '20000 mAh Power Bank',
  'شاحن لاسلكي MagSafe 15W': 'MagSafe 15W Wireless Charger',
  'ساعة ذكية Smart Watch Ultra': 'Smart Watch Ultra',
  'ساعة ذكية Amoled Pro': 'Amoled Pro Smart Watch',
  'ساعة ذكية Series 9': 'Series 9 Smart Watch',
  'ساعة ذكية للأطفال مع تتبع': 'Kids Smart Watch with Tracking',
  'شاحن سريع 25W Type-C': '25W Type-C Fast Charger',
  'سماعة بلوتوث لاسلكية Pro': 'Pro Wireless Bluetooth Earphones',
  'شاشة حماية زجاج 9H': '9H Glass Screen Protector',
  'شاشة iPhone 11 (قطعة غيار)': 'iPhone 11 Screen (Spare Part)',
  'جراب سيليكون iPhone 16': 'Silicone Case for iPhone 16',
  'iPhone 15 Pro 256GB (مستعمل بحالة ممتازة)': 'iPhone 15 Pro 256GB (Used, excellent condition)',
};

export const STR_EN = {
  'جهاز آيفون أصلي بضمان حقيقي. شاشة Super Retina ومعالج A-series سريع وكاميرا احترافية. الجهاز جديد بالكرتونة ويتم فحص رقم IMEI عند الشراء.':
    'Genuine iPhone with a real warranty. Super Retina display, fast A-series chip and a pro camera. Brand new in box; the IMEI is checked at purchase.',
  'جهاز سامسونج أصلي بضمان الوكيل. شاشة AMOLED بتردد عالٍ وأداء قوي وكاميرا متميزة وبطارية تدوم طوال اليوم.':
    'Genuine Samsung device with official warranty. High-refresh AMOLED display, strong performance, a great camera and all-day battery.',
  'جهاز شاومي أصلي بضمان حقيقي. أداء قوي وشاشة AMOLED وشحن سريع بأفضل سعر في فئته.':
    'Genuine Xiaomi device with a real warranty. Strong performance, AMOLED display and fast charging at the best price in its class.',
  'منتج أصلي مضمون من Z.STORE. الجودة عالية والسعر مناسب.': 'Genuine product guaranteed by Z.STORE. High quality at a fair price.',
  'أحدث هاتف من آبل بشريحة A19 Pro وكاميرا احترافية.': "Apple's latest phone with the A19 Pro chip and a pro camera.",
  'متجر الموبايلات والإلكترونيات': 'Mobile & Electronics Store',
  'دلجمون، المنوفية، مصر': 'Delgemoun, Menoufia, Egypt', 'دلجمون، المنوفية': 'Delgemoun, Menoufia',
  'يومياً 10 ص - 11 م': 'Daily 10 AM - 11 PM', '10 ص - 11 م': '10 AM - 11 PM',
  'الفرع الرئيسي': 'Main Branch',
  'ضمان على الأجهزة حسب المدة المحددة لكل منتج، ولا يشمل سوء الاستخدام.': 'Warranty on devices for the period stated per product; misuse is not covered.',
  'نستقبل أجهزتك للصيانة ونتابع الحالة معك خطوة بخطوة.': 'We take in your devices for repair and track the status with you step by step.',
  'أجهزة أصلية · ضمان حقيقي · صيانة متخصصة': 'Original devices · Real warranty · Specialized repair',
  'كاش': 'Cash', 'فودافون كاش': 'Vodafone Cash', 'إنستا باي': 'InstaPay', 'فيزا': 'Visa', 'تقسيط': 'Installments',
  'أفضل المنتجات وأحدث الموبايلات': 'The best products and the latest phones',
  'iPhone 17 وصل': 'iPhone 17 has arrived',
  'أحدث أجهزة آبل بضمان رسمي وأفضل سعر': "Apple's latest devices with official warranty and the best price",
  'اكتشف عالم سامسونج': 'Discover the world of Samsung',
  'Galaxy S24 وسلسلة Z Flip و Z Fold بأسعار خاصة': 'Galaxy S24 and the Z Flip & Z Fold series at special prices',
  'عروض آيفون الحصرية': 'Exclusive iPhone offers',
  'خصومات على iPhone 15 و iPhone 14 مع ضمان حقيقي وتقسيط متاح.': 'Discounts on iPhone 15 and iPhone 14 with a real warranty and installments available.',
  'عروض سامسونج': 'Samsung offers',
  'وفّر على Galaxy S24 وسلسلة A مع هدايا مجانية عند الشراء.': 'Save on Galaxy S24 and the A series with free gifts on purchase.',
  'عروض الإكسسوارات': 'Accessories offers',
  'اشترِ جهازاً واحصل على خصم على الجراب والشاحن والسماعة.': 'Buy a device and get a discount on the case, charger and earphones.',
  'صيانة بضمان': 'Repair with warranty', 'تابع حالة جهازك أونلاين': 'Track your device status online',
  'تسوق الآن': 'Shop Now', 'شاهد العرض': 'See the offer',
};

export const PAGES_AR = {
  about: { title: 'من نحن', content: 'Z.STORE متجر موبايلات وإلكترونيات وإكسسوارات. بنبيع أجهزة أصلية من الماركات المعروفة، وكل جهاز بفاتورة وضمان.\nعندنا فريق صيانة بيفحص الجهاز ويصلحه ويبلغك بحالته خطوة بخطوة، وتقدر تتابعها من الموقع.\nهدفنا بسيط: تاخد الجهاز المناسب لاحتياجك وميزانيتك، ونفضل معاك بعد البيع.' },
};
export const PAGES_EN = {
  about: { title: 'About Us', content: 'Z.STORE is a store for phones, electronics and accessories. We sell genuine devices from well-known brands, and every device comes with an invoice and a warranty.\nOur repair team inspects your device, fixes it and keeps you updated at each step. You can follow the status online.\nOur goal is simple: you leave with the right device for your needs and budget, and we stay with you after the sale.' },
  warranty: { title: 'Warranty Policy', content: 'We provide a warranty on all devices for the period stated on each product page.\nThe warranty starts from the invoice date and can be verified by IMEI on the warranty check page.\nThe warranty does not cover breakage, liquids or misuse.' },
  shipping: { title: 'Shipping & Delivery', content: 'We deliver to all governorates.\nOrders are confirmed by phone before shipping; you can pay on delivery or via e-wallets.\nDelivery takes 1 to 3 business days depending on the area.' },
  returns: { title: 'Exchange & Returns', content: 'You can exchange or return a product within 14 days of delivery, provided it is in its original condition with the box and accessories.\nActivated devices undergo a technical inspection before exchange.\nFor questions, contact us via WhatsApp or phone.' },
};

// Translate known Arabic CMS page titles in the footer/nav when English is active.
export function usePageTitle(p) {
  const { ar } = useLang();
  return !ar && p && PAGES_EN[p.slug] ? PAGES_EN[p.slug].title : p?.title;
}

