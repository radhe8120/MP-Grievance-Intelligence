import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';

export default function BannerCarousel({ banners = [], lang = 'en' }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % banners.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [banners.length]);

  if (!banners.length) return null;
  const active = banners[index % banners.length];

  const prev = () => setIndex((i) => (i - 1 + banners.length) % banners.length);
  const next = () => setIndex((i) => (i + 1) % banners.length);

  return (
    <section aria-label="Public Awareness Carousel" className="relative overflow-hidden rounded-2xl shadow-lg border border-purple-200/70 bg-purple-950">
      <div className="relative h-64 sm:h-80 w-full">
        <img
          src={active.image_url}
          alt={lang === 'hi' ? active.title_hi : active.title_en}
          className="h-full w-full object-cover transition-all duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-purple-950/90 via-purple-900/65 to-transparent" />

        <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-10 max-w-3xl text-white">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-500/90 text-xs font-semibold w-fit mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{lang === 'hi' ? 'जन जागरूकता संदेश' : 'Public Awareness & Motivation'}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {lang === 'hi' ? active.title_hi : active.title_en}
          </h2>
          <p className="mt-2 text-sm sm:text-base text-purple-100 leading-relaxed">
            {active.message_hi}
          </p>
          <p className="mt-1 text-xs sm:text-sm text-purple-200/90">
            {active.message_en}
          </p>
        </div>

        <button
          type="button"
          onClick={prev}
          aria-label="Previous banner"
          className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/40 hover:bg-black/60 text-white transition"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={next}
          aria-label="Next banner"
          className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/40 hover:bg-black/60 text-white transition"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        <div className="absolute bottom-4 right-6 flex items-center gap-2">
          {banners.map((b, i) => (
            <button
              key={b.id || i}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Go to slide ${i + 1}`}
              className={`h-2.5 rounded-full transition-all ${
                i === index % banners.length ? 'w-7 bg-orange-400' : 'w-2.5 bg-white/50 hover:bg-white/80'
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
