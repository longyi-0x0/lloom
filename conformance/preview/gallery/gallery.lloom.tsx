import { useLayoutEffect, useRef } from "react";
import { definePreview } from "@lonyi/lloom-react";
import { mountGallery } from "@lonyi/lloom-ui/gallery";
import { scanProject } from "@lonyi/lloom-ui/gallery-catalog";
import gallerySource from "@lonyi/lloom-ui/gallery.lloom";
import panelSource from "@lonyi/lloom-ui/panel.lloom";
import "@lonyi/lloom-ui/ui.css";
import "@lonyi/lloom-ui/gallery.css";

function Gallery() {
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const gallery = mountGallery(container.current!);
    const catalog = scanProject([
      { path: "panel.lloom", source: panelSource },
      { path: "gallery.lloom", source: gallerySource },
    ]);
    // Display the design's fixture order before comparing the card appearance.
    const components = [...catalog.components];
    const button = components.findIndex(component => component.path === "panel.lloom" && component.id === "Button");
    const badge = components.findIndex(component => component.path === "panel.lloom" && component.id === "Badge");
    [components[button], components[badge]] = [components[badge], components[button]];
    gallery.update({ ...catalog, components });
    return () => gallery.destroy();
  }, []);
  return <div ref={container}/>;
}

export const GalleryOverview = definePreview({
  design: "../../../packages/ui/docs/gallery.lloom#GalleryView",
  component: Gallery,
  states: {
    Overview: {
      async verify({ canvas, user, expect }) {
        await user.click(canvas.locator('.card[href*="file=panel.lloom"][href*="region=Button"]'));
        await expect(canvas.getByRole("heading", { name: "按钮", exact: true })).toBeVisible();
      },
    },
  },
});
