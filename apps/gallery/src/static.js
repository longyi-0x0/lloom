import { mountGallery } from "./view.js";

const data = document.querySelector("#gallery-data");
mountGallery(document.querySelector("#gallery")).update(JSON.parse(data.textContent));
