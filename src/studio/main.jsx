// XAIRO local Studio. Runs only on the dev server (`npm run studio`) and edits
// content/portfolio.json + public/media/ through server/localStudio.js.
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  DEFAULT_GROUPS,
  deleteGroup,
  deleteProject,
  deleteSocial,
  deleteUploadedFiles,
  getGroups,
  getProjects,
  getSocials,
  resetSocialsToDefault,
  saveGroup,
  saveProject,
  saveSocial,
  uploadMediaFile,
} from "./store.js";
import {
  SOCIAL_PRESETS,
  SocialLogo,
  SocialPresetIcon,
  sanitizeLinkUrl,
} from "./socialIcons.jsx";
import { parseProjectUrl } from "../../shared/projectLinks.js";
import { ALL_WORK } from "../../shared/portfolio.js";
import "../styles.css";

const VIDEO_FILE_EXTENSION = /\.(mp4|mov|webm|m4v|avi|mkv)$/i;

function isVideoFile(file) {
  return file.type.startsWith("video/") || VIDEO_FILE_EXTENSION.test(file.name);
}

function getFolderName(file) {
  const parts = (file.webkitRelativePath || "").split(/[\\/]/).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 2] : "";
}

function formatFileSize(size) {
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function Arrow({ diagonal = false }) {
  return (
    <svg aria-hidden="true" className="arrow" viewBox="0 0 24 24">
      {diagonal ? (
        <path d="M7 17 17 7M7 7h10v10" />
      ) : (
        <path d="M4 12h15m-7-7 7 7-7 7" />
      )}
    </svg>
  );
}

const emptySocialForm = {
  id: null,
  name: "",
  handle: "",
  url: "",
  logoPreset: "instagram",
  logoBlob: null,
  logoUrl: "",
  logoPath: "",
  order: null,
};

function Studio() {
  const [activeTab, setActiveTab] = useState("projects");
  const [projectView, setProjectView] = useState("published");
  const [projects, setProjects] = useState([]);
  const [sourceVideos, setSourceVideos] = useState([]);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [uploadStatus, setUploadStatus] = useState("");
  const [groups, setGroups] = useState(DEFAULT_GROUPS);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [projectActionError, setProjectActionError] = useState("");
  const [projectActionSuccess, setProjectActionSuccess] = useState("");
  const [newGroupName, setNewGroupName] = useState("");
  const [groupDeleteTargets, setGroupDeleteTargets] = useState({});
  const [groupError, setGroupError] = useState("");
  const [groupSuccess, setGroupSuccess] = useState("");
  const [form, setForm] = useState({ title: "", category: DEFAULT_GROUPS[0], description: "", client: "" });
  const [mediaSource, setMediaSource] = useState("file");
  const [externalUrl, setExternalUrl] = useState("");

  const [socials, setSocials] = useState([]);
  const [socialForm, setSocialForm] = useState(emptySocialForm);
  const [socialSaving, setSocialSaving] = useState(false);
  const [socialError, setSocialError] = useState("");
  const [socialSuccess, setSocialSuccess] = useState("");
  const logoInputRef = useRef(null);
  const mediaInputRef = useRef(null);
  const sourceFolderInputRef = useRef(null);
  const visibleProjects = projects.filter((project) => Boolean(project.archived) === (projectView === "archived"));
  const publishedCount = projects.filter((project) => !project.archived).length;
  const archivedCount = projects.length - publishedCount;

  useEffect(() => {
    let active = true;
    getProjects().then((items) => {
      if (active) setProjects(items);
    }).catch((loadError) => {
      if (active) setError(loadError.message || "Could not load studio projects.");
    });
    getSocials().then((items) => {
      if (active) setSocials(items);
    }).catch((loadError) => {
      if (active) setSocialError(loadError.message || "Could not load social links.");
    });
    getGroups().then((items) => {
      if (!active) return;
      setGroups(items);
      setForm((current) => items.includes(current.category)
        ? current
        : { ...current, category: items[0] || "" });
    }).catch((loadError) => {
      if (active) setGroupError(loadError.message || "Could not load portfolio groups.");
    });
    return () => {
      active = false;
    };
  }, []);

  function handleSourceFolderSelection(event) {
    const files = Array.from(event.currentTarget.files || []).filter(isVideoFile);
    event.currentTarget.value = "";
    if (mediaInputRef.current) mediaInputRef.current.value = "";
    setError("");
    setSuccess("");
    setSelectedMedia(null);
    if (files.length === 0) {
      setSourceVideos([]);
      setError("No supported video clips were found in that folder.");
      return;
    }
    setSourceVideos(files);
    setSuccess(`${files.length} local video clip(s) ready to select. Nothing uploads until you publish it.`);
  }

  function handleSelectSourceVideo(file) {
    const folderName = getFolderName(file);
    const matchingGroup = groups.find((group) => group.toLocaleLowerCase() === folderName.toLocaleLowerCase());
    setSelectedMedia(file);
    if (mediaInputRef.current) mediaInputRef.current.value = "";
    setForm((current) => ({
      ...current,
      title: file.name.replace(VIDEO_FILE_EXTENSION, ""),
      category: matchingGroup || current.category,
    }));
    setError("");
    setSuccess(matchingGroup || !folderName
      ? ""
      : `Add the “${folderName}” group in Portfolio Groups, or choose another group before publishing.`);
  }

  function handleRemoveSourceVideo(file) {
    setSourceVideos((current) => current.filter((item) => item !== file));
    if (selectedMedia === file) {
      setSelectedMedia(null);
      if (mediaInputRef.current) mediaInputRef.current.value = "";
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    const file = mediaSource === "file" ? selectedMedia || data.get("media") : null;
    const link = mediaSource === "url" ? parseProjectUrl(externalUrl) : null;
    const poster = data.get("poster");
    if (mediaSource === "url" && !link) {
      setError("Enter a valid HTTPS social or project URL.");
      return;
    }
    if (mediaSource === "file") {
      if (!(file instanceof File) || file.size === 0) {
        setError("Choose a video or photo to upload.");
        return;
      }
      if (!isVideoFile(file) && !file.type.startsWith("image/")) {
        setError("Choose a supported video or image file.");
        return;
      }
    }

    const uploadedPaths = [];
    setSaving(true);
    setUploadStatus("");
    try {
      let mediaUpload = null;
      let posterPath = "";
      if (mediaSource === "file") {
        mediaUpload = await uploadMediaFile(file, "project", ({ phase, progress }) => {
          setUploadStatus(phase === "compressing"
            ? `Optimizing video for web${progress ? ` · ${Math.round(progress * 100)}%` : "…"}`
            : "Uploading optimized media…");
        });
        uploadedPaths.push(mediaUpload.path);
        if (poster instanceof File && poster.size > 0) {
          const posterUpload = await uploadMediaFile(poster, "poster");
          posterPath = posterUpload.path;
          uploadedPaths.push(posterPath);
        }
      }

      const project = await saveProject({
        id: crypto.randomUUID(),
        title: form.title.trim(),
        category: form.category,
        description: form.description.trim(),
        client: form.client.trim(),
        year: String(new Date().getFullYear()),
        fileType: mediaUpload ? mediaUpload.file.type : "external",
        mediaPath: mediaUpload ? mediaUpload.path : "",
        externalUrl: link?.url || "",
        posterPath,
        createdAt: Date.now(),
      });
      setProjects((current) => [project, ...current]);
      if (file) setSourceVideos((current) => current.filter((item) => item !== file));
      setSelectedMedia(null);
      setExternalUrl("");
      setMediaSource("file");
      setForm({ title: "", category: groups[0] || DEFAULT_GROUPS[0], description: "", client: "" });
      formElement.reset();
      setSuccess(mediaUpload ? "Project saved. Run npm run media:push, then commit and push to publish it." : "Project link saved. Commit and push to publish it.");
      setUploadStatus("");
    } catch (uploadError) {
      let message = uploadError.message || "The project could not be saved.";
      if (uploadedPaths.length > 0) {
        if (uploadError.status && uploadError.status < 500) {
          try {
            await deleteUploadedFiles(uploadedPaths);
          } catch {
            message += " Some saved files may need to be removed from public/media.";
          }
        } else {
          message += " Saved files may remain in public/media if the project save did not complete.";
        }
      }
      setError(message);
    } finally {
      setSaving(false);
      setUploadStatus("");
    }
  }

  async function handleDelete(project) {
    if (!window.confirm(`Remove “${project.title}” from your portfolio?`)) return;
    setError("");
    setSuccess("");
    try {
      const result = await deleteProject(project.id);
      setProjects((current) => current.filter((item) => item.id !== project.id));
      setSuccess(result.warning || "Project removed.");
    } catch (deleteError) {
      setError(deleteError.message || "The project could not be removed.");
    }
  }

  async function handleArchiveToggle(project) {
    setProjectActionError("");
    setProjectActionSuccess("");
    const updatedProject = { ...project, archived: !project.archived };

    try {
      await saveProject(updatedProject);
      setProjects((current) => current.map((item) => item.id === project.id ? updatedProject : item));
      setProjectActionSuccess(updatedProject.archived
        ? "Project archived and removed from the public portfolio."
        : "Project restored to the public portfolio.");
    } catch {
      setProjectActionError("Could not update this project’s archive status.");
    }
  }

  async function handleAddGroup(event) {
    event.preventDefault();
    setGroupError("");
    setGroupSuccess("");
    const name = newGroupName.trim();
    if (!name) {
      setGroupError("Enter a name for the new group.");
      return;
    }
    if (name.toLocaleLowerCase() === ALL_WORK.toLocaleLowerCase()) {
      setGroupError(`“${ALL_WORK}” is reserved for the public portfolio filter.`);
      return;
    }
    if (groups.some((group) => group.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setGroupError("A group with that name already exists.");
      return;
    }

    try {
      await saveGroup(name);
      setGroups((current) => [...current, name]);
      setForm((current) => ({ ...current, category: name }));
      setNewGroupName("");
      setGroupSuccess(`“${name}” is ready to use.`);
    } catch (saveError) {
      setGroupError(saveError.message || "Could not save the new group.");
    }
  }

  async function handleDeleteGroup(name) {
    setGroupError("");
    setGroupSuccess("");
    if (groups.length <= 1) {
      setGroupError("Keep at least one group so new projects can be organized.");
      return;
    }

    const assignedCount = projects.filter((project) => project.category === name).length;
    const destination = groupDeleteTargets[name] || groups.find((group) => group !== name);
    if (assignedCount > 0 && !destination) {
      setGroupError("Choose another group for the projects assigned here.");
      return;
    }

    const effects = [];
    if (assignedCount > 0) {
      effects.push(`${assignedCount} uploaded project(s) will move to “${destination}”`);
    }
    const confirmation = effects.length > 0 ? ` ${effects.join(" and ")}.` : "";
    if (!window.confirm(`Remove the “${name}” group?${confirmation}`)) return;

    try {
      await deleteGroup(name, assignedCount > 0 ? destination : undefined);
      const remainingGroups = groups.filter((group) => group !== name);
      setGroups(remainingGroups);
      setProjects((current) => current.map((project) => project.category === name
        ? { ...project, category: destination || remainingGroups[0] }
        : project));
      setForm((current) => current.category === name
        ? { ...current, category: destination || remainingGroups[0] }
        : current);
      setGroupDeleteTargets((current) => {
        const next = { ...current };
        delete next[name];
        return next;
      });
      setGroupSuccess(`“${name}” was removed.`);
    } catch (removeError) {
      setGroupError(removeError?.message || "Could not remove the group.");
    }
  }

  function resetSocialEditor() {
    setSocialForm(emptySocialForm);
    if (logoInputRef.current) {
      logoInputRef.current.value = "";
    }
  }

  function handleLogoUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"].includes(file.type)) {
      setSocialError("Choose a JPG, PNG, WebP, GIF, or AVIF image for the logo.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setSocialError("Custom logos must be smaller than 5 MB.");
      return;
    }
    setSocialError("");
    setSocialForm((current) => ({
      ...current,
      logoBlob: file,
      logoUrl: URL.createObjectURL(file),
      logoPath: "",
    }));
  }

  function handleClearCustomLogo() {
    if (logoInputRef.current) {
      logoInputRef.current.value = "";
    }
    setSocialForm((current) => ({
      ...current,
      logoBlob: null,
      logoUrl: "",
      logoPath: "",
    }));
  }

  function handleEditSocial(social) {
    setSocialError("");
    setSocialSuccess("");
    if (logoInputRef.current) {
      logoInputRef.current.value = "";
    }
    setSocialForm({
      id: social.id,
      name: social.name,
      handle: social.handle || "",
      url: social.url,
      logoPreset: social.logoPreset || "website",
      logoBlob: social.logoBlob || null,
      logoUrl: social.logoUrl || "",
      logoPath: social.logoPath || "",
      order: social.order ?? 0,
    });
  }

  async function handleSocialSubmit(event) {
    event.preventDefault();
    setSocialError("");
    setSocialSuccess("");

    const name = socialForm.name.trim();
    const sanitizedUrl = sanitizeLinkUrl(socialForm.url);
    if (!name) {
      setSocialError("Enter a platform name.");
      return;
    }
    if (!sanitizedUrl) {
      setSocialError("Enter a valid link directory (such as https://... or mailto:...).");
      return;
    }

    setSocialSaving(true);
    const isEditing = Boolean(socialForm.id);
    const nextOrder = isEditing
      ? socialForm.order
      : socials.reduce((max, item) => Math.max(max, item.order ?? 0), -1) + 1;
    let uploadedLogoPath = "";
    try {
      if (socialForm.logoBlob) {
        const logoUpload = await uploadMediaFile(socialForm.logoBlob, "social-logo");
        uploadedLogoPath = logoUpload.path;
      }
      const record = await saveSocial({
        id: socialForm.id || crypto.randomUUID(),
        name,
        handle: socialForm.handle.trim(),
        url: sanitizedUrl,
        logoPreset: socialForm.logoPreset,
        logoPath: uploadedLogoPath || socialForm.logoPath,
        order: nextOrder,
      });
      setSocials((current) => {
        const next = isEditing
          ? current.map((item) => (item.id === record.id ? record : item))
          : [...current, record];
        return next.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      });
      resetSocialEditor();
      setSocialSuccess(record.warning || (isEditing
        ? "Social link updated on your public popup."
        : "Social link added to your public popup."));
    } catch (saveError) {
      let message = saveError.message || "Could not save the social link.";
      if (uploadedLogoPath) {
        if (saveError.status && saveError.status < 500) {
          try {
            await deleteUploadedFiles([uploadedLogoPath]);
          } catch {
            message += " The saved logo may need to be removed from public/media.";
          }
        } else {
          message += " The saved logo may remain in public/media if the save did not complete.";
        }
      }
      setSocialError(message);
    } finally {
      setSocialSaving(false);
    }
  }

  async function handleDeleteSocial(social) {
    if (!window.confirm(`Remove “${social.name}” from your public social popup?`)) return;
    setSocialError("");
    setSocialSuccess("");
    try {
      const result = await deleteSocial(social.id);
      setSocials((current) => current.filter((item) => item.id !== social.id));
      if (socialForm.id === social.id) {
        resetSocialEditor();
      }
      setSocialSuccess(result.warning || "Social link removed.");
    } catch (deleteError) {
      setSocialError(deleteError.message || "Could not remove social link.");
    }
  }

  async function handleMoveSocial(index, direction) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= socials.length) return;
    setSocialError("");
    const reordered = [...socials];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    const normalized = reordered.map((item, idx) => ({ ...item, order: idx }));
    setSocials(normalized);
    try {
      await Promise.all(normalized.map((item) => saveSocial(item)));
    } catch {
      setSocialError("Could not save the new link order.");
    }
  }

  async function handleResetSocials() {
    if (!window.confirm("Restore the default XAIRO social links?")) return;
    setSocialError("");
    setSocialSuccess("");
    try {
      const result = await resetSocialsToDefault();
      setSocials(result.socials);
      resetSocialEditor();
      setSocialSuccess(result.warning || "Default social links restored.");
    } catch (resetError) {
      setSocialError(resetError.message || "Could not restore default social links.");
    }
  }

  return (
    <main className="studio-page">
      <header className="studio-header">
        <a className="wordmark" href="/index.html">XAIRO<span>®</span></a>
        <div className="studio-header-right">
          <span className="studio-indicator"><i /> LOCAL CONTENT STUDIO</span>
          <a href="/work.html">View portfolio <Arrow diagonal /></a>
        </div>
      </header>
      <section className="studio-intro">
        <p className="eyebrow">YOUR CREATIVE CONTROL ROOM</p>
        <h1>Make it<br /><span>public.</span></h1>
        <p className="studio-subtitle">Manage the media, groups, and social links on your public portfolio. Changes save to this folder. To put them live, run npm run media:push, then commit and push.</p>
        <div className="studio-tabs" role="tablist" aria-label="Studio sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "projects"}
            className={activeTab === "projects" ? "studio-tab active" : "studio-tab"}
            onClick={() => setActiveTab("projects")}
          >
            <span>01</span> Projects &amp; Media
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "socials"}
            className={activeTab === "socials" ? "studio-tab active" : "studio-tab"}
            onClick={() => setActiveTab("socials")}
          >
            <span>02</span> Socials &amp; Links
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "groups"}
            className={activeTab === "groups" ? "studio-tab active" : "studio-tab"}
            onClick={() => setActiveTab("groups")}
          >
            <span>03</span> Portfolio Groups
          </button>
        </div>
      </section>


      {activeTab === "projects" ? (
        <section className="studio-layout">
          <form className="upload-panel" onSubmit={handleSubmit}>
            <div className="panel-title"><span>01</span><h2>New project</h2></div>
            <label className="field-label" htmlFor="project-title">Project name <span>*</span></label>
            <input id="project-title" required maxLength="80" placeholder="Give it a name" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />

            <label className="field-label" htmlFor="project-category">Portfolio group</label>
            <select id="project-category" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
              {groups.map((group) => <option key={group}>{group}</option>)}
            </select>
            <p className="field-help">Choose the group where this project appears on the public portfolio.</p>

            <div className="source-video-import">
              <div>
                <strong>Choose from your portfolio folder</strong>
                <p>Select <code>Downloads\portfolio</code>. Clips stay on this device until you publish them.</p>
              </div>
              <button
                className="archive-button"
                type="button"
                onClick={() => sourceFolderInputRef.current?.click()}
                disabled={saving}
              >Choose folder</button>
              <input
                ref={sourceFolderInputRef}
                className="visually-hidden"
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/x-m4v,video/x-msvideo,video/x-matroska"
                multiple
                webkitdirectory=""
                aria-label="Choose a folder of portfolio videos"
                onChange={handleSourceFolderSelection}
              />
            </div>
            {sourceVideos.length > 0 && (
              <div className="source-video-list" aria-label="Videos from the selected folder">
                <div className="source-video-list-heading">
                  <strong>Local clips</strong>
                  <span>{sourceVideos.length}</span>
                </div>
                {sourceVideos.map((file) => (
                  <div className="source-video-item" key={file.webkitRelativePath || `${file.name}-${file.lastModified}`}>
                    <div className="source-video-details">
                      <strong>{getFolderName(file) || "Video"}</strong>
                      <span title={file.name}>{file.name} · {formatFileSize(file.size)}</span>
                    </div>
                    <button
                      className="mini-action"
                      type="button"
                      disabled={saving}
                      onClick={() => handleSelectSourceVideo(file)}
                    >{selectedMedia === file ? "Selected" : "Use clip"}</button>
                    <button
                      className="delete-button"
                      type="button"
                      disabled={saving}
                      onClick={() => handleRemoveSourceVideo(file)}
                      aria-label={`Remove ${file.name} from local clips`}
                    >×</button>
                  </div>
                ))}
              </div>
            )}

            <label className="field-label" htmlFor="project-description">A few words <span className="optional">OPTIONAL</span></label>
            <textarea id="project-description" maxLength="240" rows="3" placeholder="What makes this one special?" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />

            <label className="field-label" htmlFor="project-client">Client / credit <span className="optional">OPTIONAL</span></label>
            <input id="project-client" maxLength="60" placeholder="Who was it for?" value={form.client} onChange={(event) => setForm({ ...form, client: event.target.value })} />

            <div className="media-source-switch" role="group" aria-label="Project media source">
              <button
                type="button"
                className={mediaSource === "file" ? "project-view-button active" : "project-view-button"}
                aria-pressed={mediaSource === "file"}
                disabled={saving}
                onClick={() => {
                  setMediaSource("file");
                  setError("");
                  setSuccess("");
                }}
              >Upload a file</button>
              <button
                type="button"
                className={mediaSource === "url" ? "project-view-button active" : "project-view-button"}
                aria-pressed={mediaSource === "url"}
                disabled={saving}
                onClick={() => {
                  setMediaSource("url");
                  setError("");
                  setSuccess("");
                }}
              >Use a social URL</button>
            </div>
            {mediaSource === "file" ? (
              <>
                <label className="field-label" htmlFor="project-media">Video or photo <span>*</span></label>
                <label className="file-drop" htmlFor="project-media">
                  <span className="file-icon">↥</span><strong>{selectedMedia?.name || "Choose a file"}</strong>
                  <span>{selectedMedia ? `${formatFileSize(selectedMedia.size)} · selected` : "Videos are converted to MP4 and compressed to 1080p before upload."}</span>
                </label>
                <input
                  ref={mediaInputRef}
                  className="visually-hidden"
                  id="project-media"
                  name="media"
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp,image/gif,image/avif"
                  required={!selectedMedia}
                  onChange={(event) => setSelectedMedia(event.target.files?.[0] || null)}
                />
                <label className="field-label poster-label" htmlFor="project-poster">Video cover image <span className="optional">OPTIONAL</span></label>
                <input className="poster-input" id="project-poster" name="poster" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" />
              </>
            ) : (
              <>
                <label className="field-label" htmlFor="project-url">Public project URL <span>*</span></label>
                <input
                  id="project-url"
                  type="url"
                  required
                  maxLength="2048"
                  placeholder="https://www.youtube.com/watch?v=…"
                  value={externalUrl}
                  onChange={(event) => setExternalUrl(event.target.value)}
                />
                <p className="field-help">YouTube, TikTok, and Vimeo videos can embed here. Other HTTPS social links appear as a safe link card.</p>
              </>
            )}
            <button className="publish-button" type="submit" disabled={saving}>{saving ? "Publishing…" : "Publish project"} <Arrow /></button>
            {uploadStatus && <p className="form-message upload-status" role="status">{uploadStatus}</p>}
            {error && <p className="form-message error" role="alert">{error}</p>}
            {success && <p className="form-message success" role="status">{success}</p>}
            <p className="storage-note">{mediaSource === "file"
              ? "Each clip is converted to browser-compatible H.264 MP4, capped at 1080p, then saved to public/media. The optimized file must be 50 MB or smaller. It goes live after npm run media:push and a git push."
              : "The URL is saved as a project link. YouTube, TikTok, and Vimeo may show an embedded preview; other platforms open in a new tab."}</p>
          </form>

          <div className="library-panel">
            <div className="panel-title"><span>02</span><h2>Your projects</h2><span className="library-count">{String(projects.length).padStart(2, "0")}</span></div>
            <div className="project-view-switch" aria-label="Filter projects by archive status">
              <button
                type="button"
                className={projectView === "published" ? "project-view-button active" : "project-view-button"}
                aria-pressed={projectView === "published"}
                onClick={() => setProjectView("published")}
              >Published <span>{publishedCount}</span></button>
              <button
                type="button"
                className={projectView === "archived" ? "project-view-button active" : "project-view-button"}
                aria-pressed={projectView === "archived"}
                onClick={() => setProjectView("archived")}
              >Archived <span>{archivedCount}</span></button>
            </div>
            {projectActionError && <p className="form-message error" role="alert">{projectActionError}</p>}
            {projectActionSuccess && <p className="form-message success" role="status">{projectActionSuccess}</p>}
            {visibleProjects.length === 0 ? (
              <div className="library-empty">
                <span>✳</span>
                <h3>{projectView === "archived" ? <>No archived projects<br />yet.</> : <>Your next favorite<br />starts here.</>}</h3>
                <p>{projectView === "archived" ? "Projects you archive will be kept here and hidden from visitors." : "Published projects will appear here and on your public portfolio."}</p>
              </div>
            ) : (
              <div className="library-list">
                {visibleProjects.map((project) => (
                  <article className="library-item" key={project.id}>
                    <div className="library-thumb">
                      {project.externalUrl
                        ? <span className="library-external-thumb">LINK</span>
                        : project.fileType.startsWith("video/")
                          ? <video src={project.mediaUrl} poster={project.posterUrl || undefined} />
                          : <img src={project.mediaUrl} alt="" />}
                    </div>
                    <div className="library-info"><span>{project.category} · {project.year}</span><h3>{project.title}</h3><p>{project.client || project.description || "No details added"}</p></div>
                    <div className="project-item-actions">
                      <button
                        className="archive-button"
                        onClick={() => handleArchiveToggle(project)}
                        type="button"
                      >{project.archived ? "Restore" : "Archive"}</button>
                      <button className="delete-button" onClick={() => handleDelete(project)} type="button" aria-label={`Delete ${project.title}`}>×</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : activeTab === "socials" ? (
        <section className="studio-layout">
          <form className="upload-panel" onSubmit={handleSocialSubmit}>
            <div className="panel-title">
              <span>01</span>
              <h2>{socialForm.id ? "Edit social link" : "Add social link"}</h2>
            </div>

            <label className="field-label" htmlFor="social-name">Platform name <span>*</span></label>
            <input
              id="social-name"
              required
              maxLength="40"
              placeholder="e.g. Instagram, YouTube, Discord"
              value={socialForm.name}
              onChange={(event) => setSocialForm({ ...socialForm, name: event.target.value })}
            />

            <label className="field-label" htmlFor="social-handle">Handle or display label <span className="optional">OPTIONAL</span></label>
            <input
              id="social-handle"
              maxLength="80"
              placeholder="e.g. @xairo.studio"
              value={socialForm.handle}
              onChange={(event) => setSocialForm({ ...socialForm, handle: event.target.value })}
            />

            <label className="field-label" htmlFor="social-url">Link directory (URL) <span>*</span></label>
            <input
              id="social-url"
              required
              maxLength="240"
              placeholder="https://instagram.com/xairo or mailto:hello@xairo.studio"
              value={socialForm.url}
              onChange={(event) => setSocialForm({ ...socialForm, url: event.target.value })}
            />

            <div className="field-label">Logo icon <span className="optional">PRESET OR CUSTOM</span></div>
            <div className="logo-preview-bar">
              <SocialLogo social={socialForm} />
              <div className="logo-preview-meta">
                <strong>{socialForm.logoUrl ? "Custom uploaded logo" : `Preset: ${SOCIAL_PRESETS.find((p) => p.id === socialForm.logoPreset)?.label || "Website"}`}</strong>
                <span>Shown next to this link in the public popup</span>
              </div>
              {socialForm.logoUrl && (
                <button type="button" className="mini-action" onClick={handleClearCustomLogo}>
                  Use preset
                </button>
              )}
            </div>

            <div className="preset-grid" role="group" aria-label="Preset social logos">
              {SOCIAL_PRESETS.map((preset) => {
                const isSelected = !socialForm.logoUrl && socialForm.logoPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={isSelected ? "preset-button active" : "preset-button"}
                    onClick={() => {
                      if (logoInputRef.current) logoInputRef.current.value = "";
                      setSocialForm((current) => ({
                        ...current,
                        logoPreset: preset.id,
                        logoBlob: null,
                        logoUrl: "",
                        logoPath: "",
                      }));
                    }}
                    title={preset.label}
                  >
                    <SocialPresetIcon preset={preset.id} />
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>

            <label className="field-label poster-label" htmlFor="social-custom-logo">
              Or upload custom logo <span className="optional">OPTIONAL</span>
            </label>
            <input
              ref={logoInputRef}
              id="social-custom-logo"
              className="poster-input"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              onChange={handleLogoUpload}
            />

            <div className="form-actions">
              <button className="publish-button" type="submit" disabled={socialSaving}>
                {socialSaving ? "Saving…" : socialForm.id ? "Save changes" : "Add social link"} <Arrow />
              </button>
              {socialForm.id && (
                <button type="button" className="cancel-button" onClick={resetSocialEditor}>
                  Cancel edit
                </button>
              )}
            </div>

            {socialError && <p className="form-message error" role="alert">{socialError}</p>}
            {socialSuccess && <p className="form-message success" role="status">{socialSuccess}</p>}
            <p className="storage-note">Changes save to content/portfolio.json and show in the public social popup after you push.</p>
          </form>

          <div className="library-panel">
            <div className="panel-title">
              <span>02</span>
              <h2>Public social links</h2>
              <button type="button" className="reset-socials-button" onClick={handleResetSocials}>
                Reset defaults
              </button>
              <span className="library-count">{String(socials.length).padStart(2, "0")}</span>
            </div>

            {socials.length === 0 ? (
              <div className="library-empty">
                <span>✳</span>
                <h3>No social links<br />published yet.</h3>
                <p>Add your links on the left or restore the starter links above.</p>
              </div>
            ) : (
              <div className="library-list">
                {socials.map((social, index) => (
                  <article className="social-manage-item" key={social.id}>
                    <SocialLogo social={social} />
                    <div className="library-info">
                      <span>{social.handle || "Direct link"}</span>
                      <h3>{social.name}</h3>
                      <p>{social.url}</p>
                    </div>
                    <div className="social-item-actions">
                      <button
                        type="button"
                        className="order-button"
                        onClick={() => handleMoveSocial(index, -1)}
                        disabled={index === 0}
                        aria-label={`Move ${social.name} up`}
                        title="Move up"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="order-button"
                        onClick={() => handleMoveSocial(index, 1)}
                        disabled={index === socials.length - 1}
                        aria-label={`Move ${social.name} down`}
                        title="Move down"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="edit-social-button"
                        onClick={() => handleEditSocial(social)}
                        aria-label={`Edit ${social.name}`}
                      >
                        Edit
                      </button>
                      <button
                        className="delete-button"
                        onClick={() => handleDeleteSocial(social)}
                        type="button"
                        aria-label={`Delete ${social.name}`}
                      >
                        ×
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="studio-layout groups-layout">
          <form className="upload-panel" onSubmit={handleAddGroup}>
            <div className="panel-title"><span>01</span><h2>Add a portfolio group</h2></div>
            <label className="field-label" htmlFor="new-group-name">Group name <span>*</span></label>
            <input
              id="new-group-name"
              required
              maxLength="40"
              placeholder="e.g. Music videos"
              value={newGroupName}
              onChange={(event) => setNewGroupName(event.target.value)}
            />
            <p className="field-help">New groups become available in the upload form and as filters on your public portfolio.</p>
            <button className="publish-button" type="submit"><span>Add group</span><Arrow /></button>
            {groupError && <p className="form-message error" role="alert">{groupError}</p>}
            {groupSuccess && <p className="form-message success" role="status">{groupSuccess}</p>}
          </form>

          <div className="library-panel">
            <div className="panel-title">
              <span>02</span>
              <h2>Manage groups</h2>
              <span className="library-count">{String(groups.length).padStart(2, "0")}</span>
            </div>
            <p className="group-manager-note">Removing a group moves its uploaded projects to another group you choose.</p>
            {groups.length <= 1 && <p className="group-manager-note">At least one group must remain.</p>}
            {groups.length === 0 ? (
              <div className="library-empty">
                <span>✳</span>
                <h3>No groups<br />created yet.</h3>
                <p>Add a group to keep organizing your work.</p>
              </div>
            ) : (
              <div className="group-list">
                {groups.map((group) => {
                  const assignedCount = projects.filter((project) => project.category === group).length;
                  const destination = groupDeleteTargets[group] || groups.find((item) => item !== group) || "";

                  return (
                    <article className="group-manage-item" key={group}>
                      <div className="group-manage-info">
                        <h3>{group}</h3>
                        <span>{assignedCount} uploaded</span>
                      </div>
                      {assignedCount > 0 && (
                        <label className="group-move-field">
                          <span>Move uploaded projects to</span>
                          <select
                            value={destination}
                            onChange={(event) => setGroupDeleteTargets((current) => ({
                              ...current,
                              [group]: event.target.value,
                            }))}
                          >
                            {groups.filter((item) => item !== group).map((item) => (
                              <option key={item} value={item}>{item}</option>
                            ))}
                          </select>
                        </label>
                      )}
                      <button
                        className="delete-button group-remove-button"
                        onClick={() => handleDeleteGroup(group)}
                        type="button"
                        disabled={groups.length <= 1}
                        aria-label={`Remove ${group} group`}
                        title="Remove group"
                      >×</button>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      <footer className="studio-footer"><span>XAIRO STUDIO</span><span>LOCAL · MEDIA:PUSH, THEN GIT PUSH</span></footer>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<Studio />);
