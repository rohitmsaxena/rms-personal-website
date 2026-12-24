import { ReactNode } from "react";
import { PROJECT_LIST } from "../data/ProjectList";
import {
  EDUCATION,
  EMAIL,
  GITHUB,
  LINKEDIN,
  RESUME,
  SKILLS,
} from "../data/profile";

const link =
  "font-semibold underline decoration-2 underline-offset-4 hover:decoration-raft";

function Band({
  id,
  title,
  tone = "",
  children,
}: {
  id: string;
  title: string;
  tone?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={tone}>
      <div className="mx-auto max-w-[1120px] px-5 py-20 md:px-8 md:py-24">
        <h2 className="text-4xl font-extrabold tracking-tight md:text-5xl">
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
}

export function Projects() {
  return (
    <Band id="projects" title="Projects" tone="bg-shallow">
      <ul className="mt-10 grid gap-x-16 gap-y-11 md:grid-cols-2">
        {PROJECT_LIST.map((project) => (
          <li key={project.name}>
            <h3 className="text-2xl leading-tight font-bold">
              {project.url ? (
                <a
                  href={project.url}
                  className="underline decoration-raft decoration-4 underline-offset-[5px] hover:decoration-deep"
                >
                  {project.name}
                </a>
              ) : (
                project.name
              )}
            </h3>
            <p className="mt-2 max-w-[52ch]">{project.description}</p>
            <p className="mt-2 text-muted">{project.tech.join(", ")}</p>
            {project.links.length > 0 && (
              <p className="mt-1 flex flex-wrap gap-x-6">
                {project.links.map((item) => (
                  <a
                    key={item.url}
                    href={item.url}
                    className={`${link} py-2`}
                    aria-label={`${item.label}, ${project.name}`}
                  >
                    {item.label}
                  </a>
                ))}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Band>
  );
}

export function Skills() {
  return (
    <Band id="skills" title="Skills">
      <dl className="mt-10 grid gap-y-6 md:grid-cols-[200px_1fr] md:gap-y-7">
        {SKILLS.map((group) => (
          <div key={group.name} className="md:contents">
            <dt className="text-xl font-bold">{group.name}</dt>
            <dd className="max-w-[68ch] text-lg">{group.items.join(", ")}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-20 grid gap-14 md:grid-cols-2 md:gap-16">
        <div>
          <h3 className="text-2xl font-bold">Education and certifications</h3>
          <ul className="mt-5 space-y-5">
            {EDUCATION.map((item) => (
              <li key={item.name}>
                <p className="font-semibold">{item.name}</p>
                <p className="text-muted">{item.date}</p>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="text-2xl font-bold">Writing</h3>
          <p className="mt-5">
            <a
              href="https://medium.com/@rohitsaxena_97625/50cdb757c120"
              className={link}
            >
              Adventures in Micro Frontends, Part 1 (Theory)
            </a>
          </p>
          <p className="mt-1 text-muted">
            Medium, March 2020. What micro frontends are, when they help and the
            ways to build them.
          </p>
        </div>
      </div>
    </Band>
  );
}

export function Contact() {
  return (
    <Band id="contact" title="Contact" tone="bg-deep text-white">
      <p className="mt-6 text-[clamp(1.25rem,5.4vw,2.5rem)] font-semibold">
        <a
          href={`mailto:${EMAIL}`}
          className="underline decoration-raft decoration-4 underline-offset-8"
        >
          {EMAIL}
        </a>
      </p>
      <p className="mt-6 flex flex-wrap gap-x-7">
        <a href={LINKEDIN} className={`${link} py-2.5`}>
          LinkedIn
        </a>
        <a href={GITHUB} className={`${link} py-2.5`}>
          GitHub
        </a>
        <a href={RESUME} download className={`${link} py-2.5`}>
          Download resume
        </a>
      </p>
    </Band>
  );
}
