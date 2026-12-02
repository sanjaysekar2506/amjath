import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ImagePlus,
  Images,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  createAdminAccount,
  ensureAdminRecoveryCode,
  hasAdminAccount,
  isAdminSignedIn,
  resetAdminPassword,
  signInAdmin,
  signOutAdmin,
} from "@/lib/admin-auth";
import {
  defaultProjects,
  loadPortfolio,
  savePortfolio,
  uploadPortfolioImage,
  type PortfolioProject,
} from "@/lib/portfolio";

const emptyProject = (): PortfolioProject => ({
  id: `project-${Date.now()}`,
  title: "",
  category: "Interior Work",
  slug: "",
  cover: "",
  images: [],
});

const Admin = () => {
  const [authenticated, setAuthenticated] = useState(isAdminSignedIn);
  const [accountExists, setAccountExists] = useState(hasAdminAccount);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetMode, setResetMode] = useState(false);
  const [recoveryCodeInput, setRecoveryCodeInput] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [authError, setAuthError] = useState("");
  const [projects, setProjects] = useState<PortfolioProject[]>(defaultProjects);
  const [draft, setDraft] = useState<PortfolioProject | null>(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!authenticated) return;
    loadPortfolio()
      .then((savedProjects) => {
        setProjects(savedProjects);
        setDraft(savedProjects[0] ?? null);
      })
      .catch((error: unknown) => {
        console.error("Could not load portfolio projects.", error);
        toast.error("Could not load your portfolio. Please refresh and try again.");
      });
  }, [authenticated]);

  const handleAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError("");

    if (!username.trim()) {
      setAuthError("Enter a username.");
      return;
    }
    if (!accountExists && password !== confirmPassword) {
      setAuthError("Those passwords don't match.");
      return;
    }
    if (!accountExists && password.length < 8) {
      setAuthError("Choose a password with at least 8 characters.");
      return;
    }

    try {
      let newRecoveryCode: string | null = null;
      if (!accountExists) {
        newRecoveryCode = await createAdminAccount(username, password);
        setAccountExists(true);
      }
      const signedIn = await signInAdmin(username, password);
      if (!signedIn) {
        setAuthError("That username or password isn't correct.");
        return;
      }
      const recoveryCodeForOlderAccount = await ensureAdminRecoveryCode();
      setRecoveryCode(newRecoveryCode ?? recoveryCodeForOlderAccount);
      setAuthenticated(true);
      setPassword("");
      setConfirmPassword("");
    } catch (error) {
      console.error("Admin sign-in failed.", error);
      setAuthError("Sign-in couldn't be completed in this browser. Check browser storage and try again.");
    }
  };

  const handlePasswordReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError("");

    if (newPassword.length < 8) {
      setAuthError("Choose a password with at least 8 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setAuthError("Those passwords don't match.");
      return;
    }

    try {
      const replacementRecoveryCode = await resetAdminPassword(username, recoveryCodeInput, newPassword);
      if (!replacementRecoveryCode) {
        setAuthError("That username or recovery code isn't correct.");
        return;
      }

      setRecoveryCode(replacementRecoveryCode);
      setAuthenticated(true);
      setRecoveryCodeInput("");
      setNewPassword("");
      setConfirmNewPassword("");
    } catch (error) {
      console.error("Password reset failed.", error);
      setAuthError("Password reset couldn't be completed in this browser.");
    }
  };

  const copyRecoveryCode = async () => {
    if (!recoveryCode) return;
    try {
      await navigator.clipboard.writeText(recoveryCode);
      toast.success("Recovery code copied.");
    } catch (error) {
      console.error("Could not copy the recovery code.", error);
      toast.error("Copy is unavailable. Select the code and copy it manually.");
    }
  };

  const updateDraft = (updates: Partial<PortfolioProject>) => {
    setDraft((current) => (current ? { ...current, ...updates } : current));
  };

  const handleImageUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length || !draft) return;

    const unsupported = files.find((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type));
    if (unsupported) {
      toast.error("Use JPG, PNG, or WebP images.");
      return;
    }
    const oversized = files.find((file) => file.size > 12 * 1024 * 1024);
    if (oversized) {
      toast.error(`${oversized.name} is larger than the 12 MB per-image limit.`);
      return;
    }

    const projectId = draft.id;
    setUploading(true);
    try {
      const uploaded = await Promise.all(files.map(uploadPortfolioImage));
      setDraft((current) => {
        if (!current || current.id !== projectId) return current;
        const images = [...current.images, ...uploaded];
        return { ...current, images, cover: current.cover || images[0] };
      });
    } catch (error) {
      console.error("Image upload failed.", error);
      toast.error(error instanceof Error ? error.message : "Could not save uploaded images.");
    } finally {
      setUploading(false);
    }
  };

  const saveDraft = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;

    const normalizedSlug = draft.slug.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!normalizedSlug) {
      toast.error("Add a project URL slug using letters or numbers.");
      return;
    }
    if (!draft.images.length) {
      toast.error("Add at least one gallery image before saving.");
      return;
    }
    if (!draft.title.trim() || !draft.category.trim()) {
      toast.error("Add a project title and category.");
      return;
    }

    const slugInUse = projects.some((project) => project.id !== draft.id && project.slug === normalizedSlug);
    if (slugInUse) {
      toast.error("That project URL is already in use.");
      return;
    }

    const savedDraft = { ...draft, slug: normalizedSlug, title: draft.title.trim(), category: draft.category.trim() };
    const nextProjects = creating
      ? [...projects, savedDraft]
      : projects.map((project) => (project.id === savedDraft.id ? savedDraft : project));
    setLoading(true);
    try {
      await savePortfolio(nextProjects);
      setProjects(nextProjects);
      setDraft(savedDraft);
      setCreating(false);
      toast.success("Project files saved. Commit and push to publish.");
    } catch (error) {
      console.error("Could not save portfolio project.", error);
      toast.error(error instanceof Error ? error.message : "Could not save portfolio files.");
    } finally {
      setLoading(false);
    }
  };

  const deleteProject = async () => {
    if (!draft || creating || !window.confirm(`Delete "${draft.title}" and its gallery?`)) return;
    const nextProjects = projects.filter((project) => project.id !== draft.id);
    setLoading(true);
    try {
      await savePortfolio(nextProjects);
      setProjects(nextProjects);
      setDraft(nextProjects[0] ?? null);
      toast.success("Project removed from the local portfolio.");
    } catch (error) {
      console.error("Could not delete portfolio project.", error);
      toast.error(error instanceof Error ? error.message : "Could not delete the project.");
    } finally {
      setLoading(false);
    }
  };

  if (!authenticated) {
    return (
      <main className="min-h-screen bg-[#f7f5f0] px-5 py-10 md:grid md:place-items-center">
        <section className="mx-auto w-full max-w-md rounded-2xl border border-[#e7e2d9] bg-white p-7 shadow-[0_24px_70px_-45px_rgba(34,30,24,0.35)] md:p-10">
          <Link to="/" className="mb-10 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <span aria-hidden="true">←</span> Back to website
          </Link>
          <div className="mb-7 flex h-12 w-12 items-center justify-center rounded-full bg-[#f0ece4] text-primary">
            {accountExists ? <LockKeyhole size={21} /> : <ShieldCheck size={22} />}
          </div>
          <p className="mb-2 text-xs font-medium uppercase tracking-[0.2em] text-primary">Bamboo Bricks</p>
          <h1 className="font-serif text-3xl">
            {resetMode ? "Reset your password" : accountExists ? "Welcome back" : "Set up your admin"}
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {resetMode
              ? "Enter your recovery code and choose a new password."
              : accountExists
                ? "Sign in to manage your portfolio and project galleries."
                : "Create a username and password for this browser to get started."}
          </p>

          <form onSubmit={resetMode ? handlePasswordReset : handleAuth} className="mt-8 space-y-5">
            <label className="block text-sm font-medium">
              Username
              <input
                autoComplete="username"
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="mt-2 h-12 w-full rounded-lg border border-border bg-background px-3 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
              />
            </label>
            {resetMode ? (
              <>
                <label className="block text-sm font-medium">
                  Recovery code
                  <input
                    autoComplete="off"
                    required
                    value={recoveryCodeInput}
                    onChange={(event) => setRecoveryCodeInput(event.target.value)}
                    className="mt-2 h-12 w-full rounded-lg border border-border bg-background px-3 font-mono uppercase tracking-wider outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </label>
                <label className="block text-sm font-medium">
                  New password
                  <input
                    autoComplete="new-password"
                    required
                    minLength={8}
                    type="password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    className="mt-2 h-12 w-full rounded-lg border border-border bg-background px-3 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </label>
                <label className="block text-sm font-medium">
                  Confirm new password
                  <input
                    autoComplete="new-password"
                    required
                    minLength={8}
                    type="password"
                    value={confirmNewPassword}
                    onChange={(event) => setConfirmNewPassword(event.target.value)}
                    className="mt-2 h-12 w-full rounded-lg border border-border bg-background px-3 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </label>
              </>
            ) : (
              <>
                <label className="block text-sm font-medium">
                  Password
                  <input
                    autoComplete={accountExists ? "current-password" : "new-password"}
                    required
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="mt-2 h-12 w-full rounded-lg border border-border bg-background px-3 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </label>
                {!accountExists && (
              <label className="block text-sm font-medium">
                Confirm password
                <input
                  autoComplete="new-password"
                  required
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="mt-2 h-12 w-full rounded-lg border border-border bg-background px-3 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
              </label>
                )}
              </>
            )}
            {authError && <p role="alert" className="text-sm text-destructive">{authError}</p>}
            <button type="submit" className="btn-luxury w-full !rounded-lg !py-3">
              {resetMode ? "Reset password" : accountExists ? "Sign in" : "Create admin account"}
            </button>
          </form>

          {accountExists && (
            <button
              type="button"
              onClick={() => { setResetMode((current) => !current); setAuthError(""); }}
              className="mt-4 text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {resetMode ? "Back to sign in" : "Forgot password?"}
            </button>
          )}

          <p className="mt-6 border-t border-border pt-5 text-xs leading-5 text-muted-foreground">
            Your login is stored in this browser. Uploads and portfolio data are written to the project
            only while its local dev server is running. Keep your recovery code somewhere safe; it is
            needed to reset your password and is shown only once each time it is replaced.
          </p>
        </section>
      </main>
    );
  }

  const startNewProject = () => {
    setDraft(emptyProject());
    setCreating(true);
  };

  return (
    <div className="min-h-screen bg-[#f7f5f0] text-[#292821]">
      <header className="sticky top-0 z-30 border-b border-[#e8e4dc] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between px-4 md:px-8">
          <Link to="/" className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f0ece4] text-primary"><Images size={18} /></span>
            <span className="font-serif text-lg">Bamboo Bricks <span className="font-sans text-xs text-muted-foreground">/ Studio</span></span>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/" className="hidden items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted sm:flex">
              View website <ArrowUpRight size={15} />
            </Link>
            <button
              aria-label="Sign out"
              onClick={() => { signOutAdmin(); setAuthenticated(false); }}
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-muted"
            >
              <LogOut size={15} /> <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-8 md:px-8 md:py-11">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-primary">
              <LayoutDashboard size={14} /> Workspace
            </p>
            <h1 className="font-serif text-3xl md:text-4xl">Portfolio studio</h1>
            <p className="mt-2 text-sm text-muted-foreground">Manage your featured work, project details, and image galleries.</p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-[#e6e1d7] bg-white px-3 py-2 text-xs text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-emerald-600" /> Local Git working tree
          </div>
        </div>

        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          {[
            { label: "Projects", value: projects.length, icon: LayoutDashboard },
            { label: "Gallery images", value: projects.reduce((total, project) => total + project.images.length, 0), icon: Images },
            // { label: "Storage", value: "Git working tree", icon: ShieldCheck },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="flex items-center gap-4 rounded-xl border border-[#e8e4dc] bg-white p-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#f5f2ec] text-primary"><Icon size={18} /></span>
              <div><p className="text-xs text-muted-foreground">{label}</p><p className="mt-0.5 text-lg font-medium">{value}</p></div>
            </div>
          ))}
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[270px_minmax(0,1fr)]">
          <aside className="rounded-xl border border-[#e8e4dc] bg-white p-4">
            <div className="mb-3 flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Projects</h2>
              <span className="text-xs text-muted-foreground">{projects.length}</span>
            </div>
            <div className="max-h-[360px] space-y-1 overflow-y-auto lg:max-h-[calc(100vh-330px)]">
              {projects.map((project) => (
                <button
                  key={project.id}
                  onClick={() => { setDraft(project); setCreating(false); }}
                  className={`flex w-full items-center gap-3 rounded-lg p-2 text-left transition ${!creating && draft?.id === project.id ? "bg-[#f5f2ec]" : "hover:bg-muted/60"}`}
                >
                  <img src={project.cover || project.images[0]} alt="" className="h-12 w-12 rounded-md bg-muted object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{project.title || "Untitled project"}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">{project.images.length} images</span>
                  </span>
                </button>
              ))}
            </div>
            <button
              onClick={startNewProject}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#d6cdbd] px-3 py-3 text-sm font-medium text-primary transition hover:bg-[#f9f7f3]"
            >
              <Plus size={16} /> Add project
            </button>
          </aside>

          {draft ? (
            <form onSubmit={saveDraft} className="space-y-6">
              <section className="rounded-xl border border-[#e8e4dc] bg-white p-5 md:p-7">
                <div className="mb-6 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.16em] text-primary">{creating ? "New portfolio entry" : "Project details"}</p>
                    <h2 className="mt-1 font-serif text-2xl">{creating ? "Create a project" : "Edit project"}</h2>
                  </div>
                  {!creating && (
                    <button type="button" onClick={deleteProject} aria-label="Delete project" className="rounded-lg p-2 text-muted-foreground hover:bg-red-50 hover:text-destructive">
                      <Trash2 size={17} />
                    </button>
                  )}
                </div>
                <div className="grid gap-5 md:grid-cols-2">
                  <label className="text-sm font-medium">
                    Project title
                    <input
                      required
                      value={draft.title}
                      onChange={(event) => updateDraft({ title: event.target.value })}
                      placeholder="e.g. Shrinivas Bangalore Project"
                      className="mt-2 h-11 w-full rounded-lg border border-border px-3 font-normal outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                    />
                  </label>
                  <label className="text-sm font-medium">
                    Category
                    <input
                      required
                      value={draft.category}
                      onChange={(event) => updateDraft({ category: event.target.value })}
                      placeholder="e.g. Interior Work"
                      className="mt-2 h-11 w-full rounded-lg border border-border px-3 font-normal outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                    />
                  </label>
                  <label className="text-sm font-medium md:col-span-2">
                    Project URL / gallery slug
                    <input
                      required
                      value={draft.slug}
                      onChange={(event) => updateDraft({ slug: event.target.value })}
                      placeholder="shrinivas-bangalore"
                      className="mt-2 h-11 w-full rounded-lg border border-border px-3 font-normal outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                    />
                    <span className="mt-1.5 block text-xs font-normal text-muted-foreground">Used in the gallery link. Spaces are converted to hyphens when saved.</span>
                  </label>
                </div>
              </section>

              <section className="rounded-xl border border-[#e8e4dc] bg-white p-5 md:p-7">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-2xl">Project gallery</h2>
                    <p className="mt-1 text-sm text-muted-foreground">Choose a cover image and manage the images shown on the gallery page.</p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#292821] px-4 py-2.5 text-sm text-white transition hover:bg-primary">
                    <ImagePlus size={16} /> Add images
                    <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading} onChange={handleImageUpload} className="sr-only" />
                  </label>
                </div>

                {draft.images.length ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                    {draft.images.map((image, index) => {
                      const isCover = image === draft.cover;
                      return (
                        <div key={`${image.slice(0, 60)}-${index}`} className={`group relative overflow-hidden rounded-lg border ${isCover ? "border-primary ring-2 ring-primary/20" : "border-border"}`}>
                          <img src={image} alt={`Project gallery image ${index + 1}`} className="aspect-[4/3] w-full bg-muted object-cover" />
                          {isCover && <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-primary"><Check size={12} /> Cover</span>}
                          <div className="flex items-center justify-between gap-1 p-2">
                            <button
                              type="button"
                              onClick={() => updateDraft({ cover: image })}
                              className="truncate text-xs font-medium text-muted-foreground hover:text-primary"
                            >
                              {isCover ? "Cover image" : "Set as cover"}
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove image ${index + 1}`}
                              onClick={() => {
                                const images = draft.images.filter((_, imageIndex) => imageIndex !== index);
                                updateDraft({ images, cover: image === draft.cover ? images[0] ?? "" : draft.cover });
                              }}
                              className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-destructive"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <label className="flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#d6cdbd] bg-[#fbfaf8] px-5 text-center transition hover:bg-[#f7f4ed]">
                    <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#f0ece4] text-primary"><ImagePlus size={21} /></span>
                    <span className="text-sm font-medium">Upload project images</span>
                    <span className="mt-1 text-xs text-muted-foreground">JPG, PNG, WebP · up to 12 MB each</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading} onChange={handleImageUpload} className="sr-only" />
                  </label>
                )}
              </section>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-xl text-xs leading-5 text-muted-foreground">
                  Images are written to <code>public/uploads/</code>; project details go to <code>public/portfolio.json</code>. Commit and push these files to publish.
                </p>
                <button type="submit" disabled={loading || uploading} className="btn-luxury !rounded-lg !px-6 !py-3 disabled:cursor-not-allowed disabled:opacity-60">
                  {uploading ? "Adding images…" : loading ? "Saving…" : creating ? "Create project" : "Save changes"}
                </button>
              </div>
            </form>
          ) : (
            <section className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-[#e8e4dc] bg-white p-8 text-center">
              <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#f5f2ec] text-primary"><Images size={23} /></span>
              <h2 className="font-serif text-2xl">Your portfolio starts here</h2>
              <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">Create a project, add its details, then upload images and choose a cover.</p>
              <button onClick={startNewProject} className="btn-luxury mt-6 !rounded-lg !px-5 !py-3"><Plus size={16} className="mr-2" /> Add project</button>
            </section>
          )}
        </div>

        <p className="mt-8 flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
          <LockKeyhole size={13} /> Admin sign-in is stored in this browser; content files are version controlled
        </p>
      </main>
      {recoveryCode && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/45 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="recovery-code-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl md:p-8"
          >
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-[#f0ece4] text-primary">
              <ShieldCheck size={22} />
            </div>
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">Save this code</p>
            <h2 id="recovery-code-title" className="mt-2 font-serif text-2xl">Your recovery code</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Store it somewhere safe. It is shown only once and is required to reset your password.
              Resetting your password replaces this code.
            </p>
            <code className="mt-5 block select-all rounded-lg border border-border bg-[#f8f6f2] px-4 py-4 text-center font-mono text-lg font-semibold tracking-widest text-foreground">
              {recoveryCode}
            </code>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={copyRecoveryCode}
                className="rounded-lg border border-border px-4 py-3 text-sm font-medium hover:bg-muted"
              >
                Copy recovery code
              </button>
              <button
                type="button"
                onClick={() => setRecoveryCode(null)}
                className="btn-luxury !rounded-lg !py-3"
              >
                I saved my code
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default Admin;
