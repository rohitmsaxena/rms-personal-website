import { WORK_EXPERIENCE_LIST } from "../data/WorkExperienceList";

export default function Work() {
  return (
    <section
      id="work"
      className="relative z-10 mx-auto max-w-[1120px] pt-28 pr-5 pb-20 pl-16 md:pt-36 md:pr-8 md:pl-[264px]"
    >
      <h2 className="text-4xl font-extrabold tracking-tight md:text-5xl">
        Work
      </h2>
      <p className="mt-3 max-w-[52ch] text-lg text-muted">
        The river is my career so far. It starts in 2017 and widens with every
        year, so scrolling down takes you upstream.
      </p>

      <ol className="mt-14 space-y-16">
        {WORK_EXPERIENCE_LIST.map((job) => (
          <li key={job.company}>
            <h3
              data-start={job.start}
              className="text-[1.75rem] leading-tight font-extrabold tracking-tight md:text-4xl"
            >
              {job.url ? (
                <a
                  href={job.url}
                  className="underline decoration-raft decoration-4 underline-offset-[6px] hover:decoration-deep"
                >
                  {job.company}
                </a>
              ) : (
                job.company
              )}
            </h3>
            <p className="mt-2 text-lg leading-snug font-semibold">
              {job.title}
            </p>
            <p className="mt-1 text-muted">
              {job.period}, {job.location}
            </p>
            <ul className="mt-4 max-w-[66ch] list-disc space-y-2 pl-5 marker:text-deep">
              {job.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}
