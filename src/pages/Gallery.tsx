import { useParams, useNavigate } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { loadPortfolio, type PortfolioProject } from "@/lib/portfolio";

/*
🔥 Auto import ALL gallery images
*/
const allImages = import.meta.glob(
  "/src/images/gallery/**/*.{jpg,jpeg,png,webp}",
  { eager: true }
) as Record<string, { default: string }>;

const Gallery = () => {
  const { slug } = useParams();
  const navigate = useNavigate();

  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [project, setProject] = useState<PortfolioProject | null>(null);

  useEffect(() => {
    loadPortfolio()
      .then((projects) => setProject(projects.find((item) => item.slug === slug) ?? null))
      .catch((error: unknown) => {
        console.error("Could not load gallery project.", error);
      });
  }, [slug]);

  const images = useMemo(() => {
    if (!slug) return [];
    if (project?.slug === slug) return project.images;

    return Object.entries(allImages)
      .filter(([path]) => path.includes(slug))
      .sort(([a], [b]) => a.localeCompare(b)) // 🔥 clean order
      .map(([, mod]) => mod.default);
  }, [project, slug]);

  return (
    <section className="p-6">

      {/* Back Button */}
      <button
        onClick={() => navigate(-1)}
        className="mb-6 px-4 py-2 rounded-full bg-black text-white hover:opacity-80 transition"
      >
        ← Back
      </button>

      {/* Title */}
      <h1 className="text-2xl font-semibold mb-6 capitalize">
        {project?.title ?? (slug ?? "").split("-").join(" ")}
      </h1>

      {images.length === 0 ? (
        <p>No images found for this room.</p>
      ) : (
        <div className="columns-2 md:columns-3 lg:columns-4 gap-4 space-y-4">
          {images.map((img) => (
            <img
              key={img}
              src={img}
              onClick={() => setSelectedImage(img)}
              className="rounded-xl w-full mb-4 break-inside-avoid object-cover hover:scale-105 transition cursor-pointer"
            />
          ))}
        </div>
      )}

      {/* 🔥 IMAGE MODAL */}
      {selectedImage && (
        <div
          className="fixed inset-0 bg-black/90 flex items-center justify-center z-50"
          onClick={() => setSelectedImage(null)}
        >
          <img
            src={selectedImage}
            className="max-w-[90%] max-h-[90%] rounded-xl shadow-lg"
            onClick={(e) => e.stopPropagation()}
          />

          {/* Close */}
          <button
            onClick={() => setSelectedImage(null)}
            className="absolute top-6 right-6 text-white text-3xl"
          >
            ✕
          </button>
        </div>
      )}
    </section>
  );
};

export default Gallery;