# Free asset sources (external)

These are **external** asset sources. Nothing is committed to the repository. Download the files
you want, keep the licence with them, and import them into the engine as GLB, STL or voxel
objects.

## Kenney

- **Site:** https://kenney.nl/assets
- **Licence:** CC0 (public domain). Kenney states that all assets on the site are CC0.
- **What it is:** thousands of free game assets. 2D sprites, 3D models, audio, fonts and UI
  kits. They are low-poly, consistent and ready to use.
- **Formats:** PNG, GLTF/GLB (many packs), WAV/OGG, fonts and tilemaps.
- **Fit for this engine:** good for quick props, furniture, vehicles, characters and UI
  textures. Import GLB as objects with `src/objects/glb.js`. Convert other formats to GLB
  with Blender first.
- **Notes:**
  - CC0 means no credit is needed, but keep the pack's licence file with the imported
    asset.
  - Prefer the GLB packs. Other packs may need a conversion step.
  - Some packs are also on itch.io as "Kenney Game Assets".

## NVIDIA SimReady Assets

- **Source:** https://huggingface.co/datasets/nvidia/simready-assets
- **Licence:** CC BY 4.0 (credit NVIDIA). Each asset folder contains its own
  `LICENSE.txt`.
- **What it is:** 2,575 OpenUSD assets of everyday objects, tools and industrial equipment.
  They include physics settings and semantic labels for use in simulated environments.
- **Formats:** OpenUSD (`.usd`, `.usda`), MDL materials, PNG textures. The main file to
  open is `simready_usd/sm_<name>.usd` or `.usda`.
- **Size:** about 472 GB in total.
- **Fit for this engine:** useful for detailed props and set pieces. The engine does not
  read USD yet, so convert to GLB first (Blender can import USD). Physics data can be
  used to set mass and colliders in the engine after import.
- **Notes:**
  - Credit NVIDIA when you ship anything that uses these assets.
  - These are high-detail assets. They may need decimation or LODs for the browser.
  - Compare with the point-cloud and model import paths in `src/objects/library.js` and
    `src/render/importedModels.js`.

## How to use external assets in the engine

1. Download the asset pack or single asset to a local folder.
2. Convert it to GLB if it is not already GLB (Blender can import USD, OBJ, FBX and export
   GLB).
3. Put the GLB under `public/assets/` or import it into the project library.
4. Load it with the existing GLB path (`src/objects/glb.js`).
5. Keep the licence file beside the asset.

## Comparison with the current solution

- The engine already imports GLB models and has a library for them.
- Kenney gives small, consistent, CC0 game assets that need no conversion in many cases.
- NVIDIA SimReady gives detailed, physics-labelled USD assets, but needs conversion and
  credit.
- Neither replaces the engine's voxel objects. They are source assets, like CAD exports.

## See also

- [Open-source tools](open-source-tools.md)
- [Floor plans and map areas](floorplan-and-map-tools.md)