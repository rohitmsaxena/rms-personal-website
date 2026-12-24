import { NOPORTAGE } from "./profile";

export interface WorkExperience {
  company: string;
  url?: string;
  title: string;
  location: string;
  period: string;
  /** Decimal year the role started. Sets the river's width at this point. */
  start: number;
  details: string[];
}

export const WORK_EXPERIENCE_LIST: WorkExperience[] = [
  {
    company: "Slingshot Aerospace",
    title: "Forward Deployed Senior Engineer",
    location: "Denver, CO",
    period: "June 2026 to present",
    start: 2026.42,
    details: [
      "Built a standardized Kotlin API layer, documented in OpenAPI, that lets six government contractors work with satellite modeling and planning tools.",
      "Built AI agents that connect those contractors to the API layer, with guardrails that keep the agents within approved operational parameters. Technical support tickets fell by 80%.",
      "Built LLM observability in Python that reviews token usage and tool-call traces to find failed or repeated operations, cutting token spend by 20-60%.",
      "Built an AI skills library that developers use to document QA evaluation as reusable skills.",
      "Documented complex multi-step tasks, such as setting up Kafka in AWS, performing maneuvers and creating outages in satellite modeling tools. QA testing reached 100% adoption.",
    ],
  },
  {
    company: "NoPortage",
    url: NOPORTAGE,
    title: "Founder",
    location: "Denver, CO",
    period: "June 2026 to present",
    start: 2026.42,
    details: [
      "Built a mapping and planning app that helps rafters find rivers safe to run, combining USGS, CODWR and other water gauges with weather and dam release data.",
      "Built an MCP server over the gauge, weather and dam release data, so LLM agents can analyze live river conditions.",
      "Built Android and iOS apps that add user tracking, data caching and offline sharing of trip plans.",
      "Built it with Claude Code, using an orchestrator and coding agent pattern to break down the work.",
    ],
  },
  {
    company: "OneMain Financial",
    title: "Lead Software Engineer",
    location: "Denver, CO",
    period: "March 2025 to June 2026",
    start: 2025.17,
    details: [
      "Led a team of five developers, a product owner, testers and UX designers building Apollo federated subgraphs in Node.js with an Angular frontend.",
      "Developed the path for modernizing a Ruby/COBOL loan management application to Angular, Java and GraphQL, saving approximately $100 million annually.",
      "Led architectural review boards covering design decisions, new subgraphs and proofs of concept for new technologies.",
      "Built GraphQL subgraphs for loan processing, document management and Box.com integration, and AWS Lambda functions that turn Kafka messages into GraphQL mutations.",
      "Built Camunda workflow templates to speed up new workflows and reuse logic, and a proof of concept for orchestrating them from React.",
      "Used LLMs to speed up development and make sense of complex codebases.",
    ],
  },
  {
    company: "XeroShoes",
    title: "Staff Software Engineer",
    location: "Denver, CO (remote)",
    period: "October 2024 to February 2025",
    start: 2024.75,
    details: [
      "Engineered the migration of a WordPress application from bare metal to AWS with Terraform, improving scalability and reducing operating costs.",
      "Designed a multi-environment VPC architecture with optimized subnets and CIDR ranges for better security and network efficiency.",
    ],
  },
  {
    company: "Revacomm",
    title: "Technical Lead / Sr. Full Stack Engineer",
    location: "Denver, CO (remote)",
    period: "February 2024 to October 2024",
    start: 2024.08,
    details: [
      "Led five developers building mission planning and tracking software for the US Air Force, reducing planning time by 50%.",
      "Built a React Native iPadOS app for offline post-mission notes, cutting pilots' documentation time by 50%.",
      "Developed custom RTK Query slices that optimized caching and reduced network traffic by up to 70%.",
      "Increased test coverage to 85% with Jest and Cypress for React, and JUnit and Mockito for Spring Boot.",
      "Built proofs of concept comparing Redux and Zustand caching for a large app migration.",
    ],
  },
  {
    company: "Target",
    title: "Senior Backend Developer",
    location: "Denver, CO (remote)",
    period: "August 2022 to February 2024",
    start: 2022.58,
    details: [
      "Led two developers building Camunda workflows that automate how stores onboard IoT devices. In the initial rollout to 100 stores, onboarding was 98% hands-off.",
      "Developed Camunda design patterns for logging, testing, error handling and Grafana monitoring, used on all workflows.",
      "Trained dozens of developers to build new Camunda workflows in Kotlin.",
      "Advised frontend teams considering a micro frontend architecture.",
    ],
  },
  {
    company: "iHeartMedia",
    title: "Frontend Architect / Full Stack Lead Developer",
    location: "San Antonio, TX",
    period: "May 2019 to August 2022",
    start: 2019.33,
    details: [
      "Spearheaded the company's move from Angular frontends to micro frontends, including company-wide training. Development time fell by 15%.",
      "Developed a testing strategy that let Selenium test fully composed micro frontend applications.",
      "Built and maintained the Angular/Java sales platform behind 95% of all ads sold.",
    ],
  },
  {
    company: "HEB",
    title: "Developer II",
    location: "San Antonio, TX",
    period: "May 2018 to May 2019",
    start: 2018.33,
    details: [
      "Architected and developed an AngularJS and Spring Boot application that HEB pharmacists use to provide compounded drugs to customers with long-term illnesses. Profitability rose by 12%.",
    ],
  },
  {
    company: "eMetric",
    title: "Full Stack Software Developer",
    location: "San Antonio, TX",
    period: "May 2017 to May 2018",
    start: 2017.33,
    details: [
      "Developed a central education portal in React, with role-based access to a suite of apps for test scores and test-serving metrics.",
    ],
  },
];
