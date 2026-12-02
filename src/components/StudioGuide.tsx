export function StudioGuide() {
  const steps = [
    {
      num: '01.',
      title: 'برش دقیق ویدیو روی موج صدا',
      body: 'فایل تصویری خود (MP4، WebM، MOV یا MKV) را بارگذاری کنید و با دستگیره‌های شروع و پایان روی موج صدا، بازه دقیق مورد نظر خود را مشخص نمایید.',
    },
    {
      num: '02.',
      title: 'استخراج صوت یا استفاده در کلیپ جدید',
      body: 'قسمت برش‌خورده را به فرمت MP3 یا WAV با افکت Fade و نرمال‌سازی صدا تبدیل کنید، یا همان صوت استخراج‌شده را مستقیماً به بخش ساخت کلیپ عکس بفرستید.',
    },
    {
      num: '03.',
      title: 'ساخت کلیپ از عکس و آهنگ‌گذاری',
      body: 'در تب «ساخت کلیپ از عکس و آهنگ»، تصاویر دلخواه خود را به ترتیب بچینید، موزیک پس‌زمینه و افکت حرکتی (محوشدن یا بزرگ‌نمایی) را انتخاب کرده و ویدیو را ذخیره کنید.',
    },
  ];

  return (
    <section
      id="guide"
      className="border-t border-slate-200 pt-10 pb-8 dark:border-slate-800/80"
    >
      <div className="mb-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          راهنمای ابزارهای استودیو
        </h2>
      </div>
      <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
        {steps.map((step) => (
          <div key={step.num} className="space-y-2">
            <div className="flex items-baseline gap-2">
              <span dir="ltr" className="font-mono text-sm font-semibold text-amber-600 dark:text-amber-400">
                {step.num}
              </span>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {step.title}
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {step.body}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
