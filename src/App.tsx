import { useRef } from "react";
import Hero from "./components/Hero";
import River from "./components/River";
import { Contact, Projects, Skills } from "./components/Sections";
import Work from "./components/Work";

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);

  return (
    <>
      <div ref={containerRef} className="relative overflow-x-clip">
        <Hero ref={heroRef} />
        <River containerRef={containerRef} heroRef={heroRef} />
        <Work />
      </div>
      <Projects />
      <Skills />
      <Contact />
    </>
  );
}
