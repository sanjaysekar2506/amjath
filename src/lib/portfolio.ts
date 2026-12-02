import gallery1 from "../images/gallery/projects/shrinivas-bangalore/IMG_20251123_130137936.jpg";
import gallery2 from "../images/gallery/projects/sanjay-chikmagalur/IMG-20260208-WA0071.jpg";
import gallery3 from "../images/gallery/projects/sanjeev-bangalore/09b46e9551224e91b18bb6e0caac970f.jpg";
import gallery4 from "../images/gallery/projects/ajay-bangalore/IMG-20260122-WA0085.jpg";
import gallery5 from "../images/gallery/projects/vishnu-bangalore/WhatsApp Image 2026-07-12 at 9.58.08 PM.jpeg";

export interface PortfolioProject {
  id: string;
  title: string;
  category: string;
  slug: string;
  cover: string;
  images: string[];
}

const galleryFiles = import.meta.glob(
  "/src/images/gallery/projects/**/*.{jpg,jpeg,png,webp}",
  { eager: true }
) as Record<string, { default: string }>;

const imagesFor = (slug: string) =>
  Object.entries(galleryFiles)
    .filter(([path]) => path.includes(`/projects/${slug}/`))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, image]) => image.default);

const sourcePathByUrl = new Map(
  Object.entries(galleryFiles).map(([sourcePath, image]) => [image.default, sourcePath])
);
const urlBySourcePath = new Map(
  Object.entries(galleryFiles).map(([sourcePath, image]) => [sourcePath, image.default])
);

export const defaultProjects: PortfolioProject[] = [
  {
    id: "shrinivas-bangalore",
    title: "shrinivas bangalore Project",
    category: "Interior Work",
    slug: "shrinivas-bangalore",
    cover: gallery1,
    images: imagesFor("shrinivas-bangalore"),
  },
  {
    id: "sanjay-chikmagalur",
    title: "Sanjay Chikmagalur Project",
    category: "Interior Work",
    slug: "sanjay-chikmagalur",
    cover: gallery2,
    images: imagesFor("sanjay-chikmagalur"),
  },
  {
    id: "sanjeev-bangalore",
    title: "Sanjeev-bangalore Project",
    category: "Interior Work",
    slug: "sanjeev-bangalore",
    cover: gallery3,
    images: imagesFor("sanjeev-bangalore"),
  },
  {
    id: "ajay-bangalore",
    title: "Ajay Bangalore Project",
    category: "Interior Work",
    slug: "ajay-bangalore",
    cover: gallery4,
    images: imagesFor("ajay-bangalore"),
  },
  {
    id: "vishnu-bangalore",
    title: "vishnu-bangalore",
    category: "Interior Work",
    slug: "vishnu-bangalore",
    cover: gallery5,
    images: imagesFor("vishnu-bangalore"),
  },
];

const toStoredImage = (image: string) => {
  const sourcePath = sourcePathByUrl.get(image);
  return sourcePath ? `builtin:${sourcePath}` : image;
};

const fromStoredImage = (image: string) =>
  image.startsWith("builtin:")
    ? urlBySourcePath.get(image.slice("builtin:".length)) ?? image
    : image;

const fromStoredProject = (project: PortfolioProject): PortfolioProject => ({
  ...project,
  cover: fromStoredImage(project.cover),
  images: project.images.map(fromStoredImage),
});

export const loadPortfolio = async (): Promise<PortfolioProject[]> => {
  const response = await fetch("/portfolio.json", { cache: "no-store" });
  if (response.status === 404) return defaultProjects;
  if (!response.ok) throw new Error(`Could not load portfolio data (${response.status}).`);

  const manifest = (await response.json()) as {
    version?: number;
    projects?: PortfolioProject[] | null;
  };
  if (manifest.version !== 1 || (manifest.projects !== null && !Array.isArray(manifest.projects))) {
    throw new Error("Portfolio data has an invalid format.");
  }
  if (manifest.projects === null) return defaultProjects;
  return manifest.projects.map(fromStoredProject);
};

export const savePortfolio = async (projects: PortfolioProject[]) => {
  const storedProjects = projects.map((project) => ({
    ...project,
    cover: toStoredImage(project.cover),
    images: project.images.map(toStoredImage),
  }));
  const response = await fetch("/__admin/portfolio", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(storedProjects),
  });
  const result = (await response.json()) as { message?: string };
  if (!response.ok) throw new Error(result.message ?? "Could not save portfolio files.");
};

export const uploadPortfolioImage = async (file: File) => {
  const reader = new FileReader();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error(`Could not read ${file.name}.`));
    };
    reader.onerror = () => reject(reader.error ?? new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
  const data = dataUrl.split(",", 2)[1];
  if (!data) throw new Error(`Could not encode ${file.name} for upload.`);

  const response = await fetch("/__admin/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mimeType: file.type, data }),
  });
  const result = (await response.json()) as { url?: string; message?: string };
  if (!response.ok) throw new Error(result.message ?? `Could not save ${file.name} in the project.`);
  if (!result.url) throw new Error(`The local server did not return a path for ${file.name}.`);
  return result.url;
};
