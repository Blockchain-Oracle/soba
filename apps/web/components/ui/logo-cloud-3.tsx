'use client'

/**
 * Logo Cloud Marquee by @olewandowski1 (21st.dev), adapted for Sōba: real venue
 * logos (images) instead of demo icons; the author's marquee, edge fade,
 * pause-on-hover and reduced-motion handling are unchanged.
 */

import Image from 'next/image'

export interface MarqueeLogo {
  name: string
  src: string
}

export function LogoMarquee({ logos, label }: { logos: MarqueeLogo[]; label?: string }) {
  return (
    <div className="flex w-full flex-col gap-6">
      <style>{`
        @keyframes logo-cloud-marquee {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        .logo-cloud-track {
          animation: logo-cloud-marquee 40s linear infinite;
        }
        .logo-cloud-mask:hover .logo-cloud-track {
          animation-play-state: paused;
        }
        @media (prefers-reduced-motion: reduce) {
          .logo-cloud-track {
            animation: none;
          }
        }
      `}</style>
      {label && <p className="eyebrow">{label}</p>}
      <div className="logo-cloud-mask relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
        <ul className="logo-cloud-track flex w-max items-center">
          {[...logos, ...logos].map(({ name, src }, index) => (
            <li
              key={`${name}-${index}`}
              className="flex shrink-0 items-center gap-3 px-7 text-[15px] text-caption transition-colors duration-200 hover:text-headline"
              aria-hidden={index >= logos.length ? 'true' : undefined}
            >
              <Image
                src={src}
                alt=""
                width={28}
                height={28}
                className="size-7 rounded-[6px] grayscale-[35%]"
              />
              {name}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
