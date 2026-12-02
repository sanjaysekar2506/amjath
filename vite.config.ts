import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { componentTagger } from "lovable-tagger";

type StoredProject = {
  id: string;
  title: string;
  category: string;
  slug: string;
  cover: string;
  images: string[];
};

class RequestError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message);
  }
}

const respond = (response: ServerResponse, statusCode: number, body: unknown) => {
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(body));
};

const readJson = async <T,>(request: IncomingMessage, limit: number): Promise<T> => {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > limit) throw new RequestError("The upload is too large.", 413);
    chunks.push(buffer);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T;
  } catch {
    throw new RequestError("The request body must be valid JSON.");
  }
};

const isLoopback = (address = "") =>
  address === "::1" ||
  address === "127.0.0.1" ||
  address.startsWith("::ffff:127.");

const isImageContent = (content: Buffer, mimeType: string) => {
  if (mimeType === "image/jpeg") return content.length > 3 && content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff;
  if (mimeType === "image/png") return content.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === "image/webp") return content.length > 12 && content.toString("ascii", 0, 4) === "RIFF" && content.toString("ascii", 8, 12) === "WEBP";
  return false;
};

const validateProjectFiles = async (projects: StoredProject[], root: string, publicDirectory: string) => {
  if (!Array.isArray(projects) || projects.length > 500) {
    throw new RequestError("Portfolio project list is invalid.");
  }

  const slugs = new Set<string>();
  const rootPrefix = `${path.resolve(root)}${path.sep}`;
  const publicPrefix = `${path.resolve(publicDirectory, "uploads")}${path.sep}`;

  for (const project of projects) {
    if (
      !project ||
      typeof project.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,100}$/.test(project.id) ||
      typeof project.title !== "string" ||
      !project.title.trim() ||
      project.title.length > 160 ||
      typeof project.category !== "string" ||
      !project.category.trim() ||
      project.category.length > 80 ||
      typeof project.slug !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project.slug) ||
      typeof project.cover !== "string" ||
      !Array.isArray(project.images) ||
      project.images.length === 0 ||
      project.images.length > 300 ||
      !project.images.includes(project.cover) ||
      slugs.has(project.slug)
    ) {
      throw new RequestError("A portfolio project has invalid or incomplete details.");
    }

    slugs.add(project.slug);
    for (const image of project.images) {
      if (typeof image !== "string") throw new RequestError("A gallery image reference is invalid.");

      let filePath: string;
      if (image.startsWith("builtin:/src/images/gallery/projects/")) {
        const sourcePath = image.slice("builtin:".length).replace(/^[/\\]/, "");
        if (sourcePath.includes("..") || sourcePath.includes("\\")) {
          throw new RequestError("A gallery image path is invalid.");
        }
        filePath = path.resolve(root, sourcePath);
        if (!filePath.startsWith(rootPrefix) || !filePath.includes(`${path.sep}src${path.sep}images${path.sep}gallery${path.sep}projects${path.sep}`)) {
          throw new RequestError("A gallery image path is outside the project image folder.");
        }
      } else if (/^\/uploads\/[a-f0-9-]{36}\.(?:jpg|jpeg|png|webp)$/.test(image)) {
        filePath = path.resolve(publicDirectory, image.slice(1));
        if (!filePath.startsWith(publicPrefix)) throw new RequestError("An uploaded image path is invalid.");
      } else {
        throw new RequestError("Gallery images must refer to a project image or a local upload.");
      }

      try {
        await fs.access(filePath);
      } catch {
        throw new RequestError("A gallery image file is missing from the project.");
      }
    }
  }
};

const localRepoAdminPlugin = (): Plugin => ({
  name: "local-repo-admin",
  configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      const requestUrl = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
      const isPortfolioManifest = requestUrl.pathname === "/portfolio.json";
      if (
        !isPortfolioManifest &&
        requestUrl.pathname !== "/__admin/upload" &&
        requestUrl.pathname !== "/__admin/portfolio"
      ) {
        next();
        return;
      }

      if (isPortfolioManifest) {
        if (request.method !== "GET") {
          respond(response, 405, { message: "Use GET to read the portfolio manifest." });
          return;
        }
        try {
          const manifest = await fs.readFile(path.resolve(server.config.root, "public", "portfolio.json"), "utf8");
          response.setHeader("Content-Type", "application/json; charset=utf-8");
          response.setHeader("Cache-Control", "no-store");
          response.end(manifest);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            respond(response, 404, { message: "No saved portfolio manifest yet." });
          } else {
            server.config.logger.error("Could not read the local portfolio manifest.", {
              error: error instanceof Error ? error : new Error(String(error)),
            });
            respond(response, 500, { message: "Could not read the local portfolio manifest." });
          }
        }
        return;
      }

      if (!isLoopback(request.socket.remoteAddress)) {
        respond(response, 403, { message: "Local repository uploads are only available from this computer." });
        return;
      }
      if (request.method !== "POST") {
        respond(response, 405, { message: "Use POST for this local repository action." });
        return;
      }
      if (request.headers.origin && new URL(request.headers.origin).host !== request.headers.host) {
        respond(response, 403, { message: "Cross-origin repository writes are not allowed." });
        return;
      }

      const root = server.config.root;
      const publicDirectory = path.resolve(root, "public");
      try {
        if (requestUrl.pathname === "/__admin/upload") {
          const payload = await readJson<{ mimeType?: unknown; data?: unknown }>(request, 18 * 1024 * 1024);
          const extensions: Record<string, string> = {
            "image/jpeg": "jpg",
            "image/png": "png",
            "image/webp": "webp",
          };
          if (
            typeof payload.mimeType !== "string" ||
            !extensions[payload.mimeType] ||
            typeof payload.data !== "string" ||
            !/^[A-Za-z0-9+/]+={0,2}$/.test(payload.data)
          ) {
            throw new RequestError("Upload a valid JPG, PNG, or WebP image.");
          }

          const image = Buffer.from(payload.data, "base64");
          if (image.length > 12 * 1024 * 1024 || !isImageContent(image, payload.mimeType)) {
            throw new RequestError("The image is invalid or exceeds the 12 MB limit.");
          }

          const filename = `${randomUUID()}.${extensions[payload.mimeType]}`;
          const uploadsDirectory = path.resolve(publicDirectory, "uploads");
          await fs.mkdir(uploadsDirectory, { recursive: true });
          await fs.writeFile(path.resolve(uploadsDirectory, filename), image, { flag: "wx" });
          respond(response, 201, { url: `/uploads/${filename}` });
          return;
        }

        const projects = await readJson<StoredProject[]>(request, 2 * 1024 * 1024);
        await validateProjectFiles(projects, root, publicDirectory);
        await fs.mkdir(publicDirectory, { recursive: true });
        const portfolioFile = path.resolve(publicDirectory, "portfolio.json");
        const temporaryFile = `${portfolioFile}.${randomUUID()}.tmp`;
        const manifest = { version: 1, projects };
        await fs.writeFile(temporaryFile, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
        await fs.rename(temporaryFile, portfolioFile);
        respond(response, 200, { message: "Portfolio saved to the local repository." });
      } catch (error) {
        if (error instanceof RequestError) {
          respond(response, error.statusCode, { message: error.message });
          return;
        }
        server.config.logger.error("Local repository admin request failed.", {
          error: error instanceof Error ? error : new Error(String(error)),
        });
        respond(response, 500, { message: "Could not write to the local repository." });
      }
    });
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [react(), localRepoAdminPlugin(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
