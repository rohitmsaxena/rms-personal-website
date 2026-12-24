import { forwardRef } from "react";
import { EMAIL, GITHUB, LINKEDIN, NOPORTAGE, RESUME } from "../data/profile";

const NAV = [
  { label: "Work", href: "#work" },
  { label: "Projects", href: "#projects" },
  { label: "Skills", href: "#skills" },
  { label: "Contact", href: "#contact" },
];

const Hero = forwardRef<HTMLElement>(function Hero(_props, ref) {
  return (
    <header ref={ref} className="bg-deep text-white">
      <div className="relative z-10 mx-auto flex min-h-[82svh] max-w-[1120px] flex-col px-5 pb-10 md:px-8">
        <nav aria-label="Sections" className="-mx-2 flex flex-wrap py-4">
          {NAV.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="px-2 py-2.5 font-semibold underline-offset-4 hover:underline sm:px-4"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="my-auto py-12">
          <h1 className="text-[clamp(3.5rem,13vw,9.5rem)] leading-[0.92] font-extrabold tracking-[-0.045em]">
            Rohit Saxena
          </h1>
          <p className="mt-8 max-w-[34ch] text-2xl leading-snug font-medium md:text-3xl">
            I lead engineering teams and build full-stack systems, including AI
            agents for satellite planning tools.
          </p>
          <p className="mt-5 max-w-[56ch] text-lg text-shallow">
            Forward Deployed Senior Engineer at Slingshot Aerospace and founder
            of{" "}
            <a
              href={NOPORTAGE}
              className="font-semibold text-white underline decoration-raft decoration-2 underline-offset-4 hover:decoration-white"
            >
              NoPortage
            </a>
            , a trip planner for rafters. Based in Denver.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3 font-semibold">
            <a
              href={RESUME}
              download
              className="rounded-full bg-raft px-6 py-3 text-ink hover:bg-white"
            >
              Download resume
            </a>
            <HeroLink href={LINKEDIN}>LinkedIn</HeroLink>
            <HeroLink href={GITHUB}>GitHub</HeroLink>
            <HeroLink href={`mailto:${EMAIL}`}>Email</HeroLink>
          </div>
        </div>
      </div>
    </header>
  );
});

export default Hero;

function HeroLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      className="py-2.5 underline decoration-2 underline-offset-4 hover:decoration-raft"
    >
      {children}
    </a>
  );
}
