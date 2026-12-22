import { mountGallery, type GalleryOptions } from "@lonyi/lloom-ui/gallery";
import "@lonyi/lloom-ui/gallery.css";
import "@lonyi/lloom-ui/ui.css";
import "./styles.css";

export function mountBrowserGallery(container: HTMLElement, options: GalleryOptions = {}) {
  return mountGallery(container, {
    ...options,
    diagnosticsLabel: "扫描诊断",
    navigation: options.navigation ?? {
      read: () => location.hash,
      go(hash, replace) {
        if (replace) history.replaceState(null, "", location.pathname + location.search + (hash === "#" ? "" : hash));
        else location.hash = hash;
      },
      subscribe(listener) {
        window.addEventListener("hashchange", listener);
        return () => window.removeEventListener("hashchange", listener);
      },
      shareUrl: hash => new URL(hash, location.href).href,
      scroll(content) {
        if (window.matchMedia("(max-width: 760px)").matches) content.scrollIntoView();
        else window.scrollTo(0, 0);
      },
    },
  });
}
