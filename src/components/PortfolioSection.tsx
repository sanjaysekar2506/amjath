import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { loadPortfolio, defaultProjects, type PortfolioProject } from "@/lib/portfolio";

const PortfolioSection = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const [projects, setProjects] = useState<PortfolioProject[]>(defaultProjects);

  useEffect(() => {
    loadPortfolio().then(setProjects).catch((error: unknown) => {
      console.error("Could not load portfolio projects.", error);
    });
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
          }
        });
      },
      { threshold: 0.1 }
    );

    const elements =
      sectionRef.current?.querySelectorAll(".fade-in-section");
    elements?.forEach((el) => observer.observe(el));

    return () => observer.disconnect();
  }, [projects]);

  return (
    <section
      ref={sectionRef}
      id="portfolio"
      className="py-24 md:py-32 bg-background"
    >
      <div className="container-luxury">
        <div className="fade-in-section text-center mb-16 md:mb-20">
          <span className="text-xs tracking-widest uppercase text-primary mb-4 block">
            Selected Work
          </span>
          <h2 className="heading-section text-foreground">
            Our Portfolio
          </h2>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
          {projects.map((project, index) => (
            <Link
              key={project.id}
              to={`/gallery/${encodeURIComponent(project.slug)}`}
              className="fade-in-section group block"
              style={{ animationDelay: `${index * 0.1}s` }}
            >
              <article className="cursor-pointer">
                <div className="relative aspect-[4/5] overflow-hidden bg-muted">
                  <img
                    src={project.cover}
                    alt={project.title}
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-foreground/0 transition-colors duration-500 group-hover:bg-foreground/10" />
                </div>

                <div className="pt-5">
                  <span className="text-xs tracking-widest uppercase text-muted-foreground block mb-1">
                    {project.category}
                  </span>
                  <h3 className="font-serif text-lg text-foreground group-hover:text-primary transition-colors duration-300">
                    {project.title}
                  </h3>
                </div>
              </article>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
};

export default PortfolioSection;
