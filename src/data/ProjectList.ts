import { NOPORTAGE } from "./profile";

export interface Project {
  name: string;
  description: string;
  /** Makes the project name itself a link. */
  url?: string;
  tech: string[];
  links: { label: string; url: string }[];
}

const repo = (name: string) => `https://github.com/rohitmsaxena/${name}`;

export const PROJECT_LIST: Project[] = [
  {
    name: "NoPortage",
    url: NOPORTAGE,
    description:
      "Maps and trip planning for rafters, combining water gauges, weather and dam releases to show which rivers are safe to run.",
    tech: ["Android", "iOS", "MCP"],
    links: [{ label: "Visit noportage.com", url: NOPORTAGE }],
  },
  {
    name: "React Flow Project",
    description: "A SysMLv2 interconnection diagram built with React Flow.",
    tech: ["TypeScript", "React", "React Flow"],
    links: [
      {
        label: "Live demo",
        url: "https://rohitmsaxena.github.io/react-flow-project/",
      },
      { label: "Code", url: repo("react-flow-project") },
    ],
  },
  {
    name: "Micro frontends in Angular",
    description:
      "A parent app that loads a separately deployed child app through web components.",
    tech: ["TypeScript", "Angular"],
    links: [
      { label: "Parent code", url: repo("microfrontend-parent-demo") },
      { label: "Child code", url: repo("microfrontend-child-demo") },
    ],
  },
  {
    name: "Sisyphus",
    description: "A Mac app that keeps a clipboard history you can paste from.",
    tech: ["Swift", "SwiftUI"],
    links: [{ label: "Code", url: repo("Sisyphus") }],
  },
  {
    name: "AICocktail",
    description: "Cocktail suggestions powered by ChatGPT.",
    tech: ["TypeScript", "React", "OpenAI API"],
    links: [{ label: "Code", url: repo("aicocktail") }],
  },
  {
    name: "React starter template",
    description:
      "A starting point for new React projects with Vite, Tailwind 4 and daisyUI 5 set up.",
    tech: ["TypeScript", "React", "Tailwind"],
    links: [
      { label: "Code", url: repo("react-vite-tailwind-daisyui-starter") },
    ],
  },
  {
    name: "DealScraper",
    description:
      "A serverless scraper on Google Cloud that collects deals from slickdeals.net into Firebase.",
    tech: ["JavaScript", "Firebase", "GCP"],
    links: [],
  },
];
