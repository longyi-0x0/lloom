import { readDesignProject } from "../../../design-project.cjs";
import type { SourceRegion } from "@lonyi/lloom-core";
import type { GalleryFile } from "@lonyi/lloom-ui/gallery-catalog";
import type { ProjectFiles } from "../project-data.js";
import type { GallerySelection } from "../project-view.js";
import { action, append } from "../review.js";
import { mountBrowserGallery } from "./browser-view.js";
import { scanDesignProject } from "./project.js";
import "./workbench.css";

export function openProjectGallery(root: HTMLElement, workbench: HTMLElement, input: {
  files: ProjectFiles; config: string; conditions: Record<string, string>;
  selection?: GallerySelection; from: HTMLElement;
}) {
  const { files, config, conditions, selection, from } = input;
  const source: GalleryFile[] = [...files.sources].map(([path, source]) => ({ path, source }));
  source.push({ path: "lloom.design.json", source: config });
  for (const [path, contents] of files.libraries ?? []) if (!files.sources.has(path))
    source.push({ path, source: contents, dependency: true });
  const catalog = scanDesignProject(source, [], {
    conditions,
    include(region: SourceRegion, path: string) {
      if (path === selection?.file && region.id === selection.region) return true;
      return !region.annotations?.some(note => !note.conditional && note.name === "page");
    },
  });
  const location = new URL("./gallery/", document.baseURI);
  location.searchParams.set("scope", "project");
  for (const [name, value] of Object.entries(conditions)) location.searchParams.append("condition", name + "=" + value);
  let hash = selection && catalog.components.some((component) =>
    component.path === selection.file && component.id === selection.region)
    ? "#" + new URLSearchParams({
      file: selection.file, region: selection.region,
      ...(selection.state && { state: selection.state }),
      ...(selection.instance && { instance: selection.instance }),
    }) : "#";
  const panel = append(root, "section");
  panel.className = "project-gallery-surface";
  panel.setAttribute("aria-label", "工程画廊");
  const footer = document.createElement("footer");
  footer.className = "project-gallery-return";
  append(footer, "span", readDesignProject(config).name);
  const back = action(footer, "返回工作台", () => {
    gallery.destroy();
    panel.remove();
    workbench.hidden = false;
    from.focus({ preventScroll: true });
  });
  const gallery = mountBrowserGallery(panel, {
    footer,
    navigation: {
      read: () => hash,
      go(next) { hash = next; },
      subscribe() { return () => {}; },
      shareUrl: current => new URL(current, location.href).href,
      scroll(content) { content.scrollTop = 0; },
    },
  });
  workbench.hidden = true;
  gallery.update(catalog);
  back.focus({ preventScroll: true });
}
