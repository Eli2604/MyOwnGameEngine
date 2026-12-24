# Free asset sources

Where free models, textures and HDRIs come from, what their licences allow, and how the editor gets them
(FEAT-336, WP-SOURCES, 2026-12-24). The model library's **Online sources** pane (Edit world › + Add ›
📦 Model library) searches the sources with an API and imports a pick into the repo; the sources without an
API are imported from the pack zip the user downloads. See [the model library](editor/model-library.md).

## The rules this follows

- **CC0 only into the repo.** The repo has a public remote, so what is committed is redistributed, and there is
  no credits screen. The licence gate (`src/objects/sources/index.js` `licenceGate`; the list in
  `src/files/rules/assetSources.json` `allowedLicences`, default `["CC0"]`) refuses anything else with the
  reason: CC-BY, CC-BY-NC and the rest, BlendKit's Royalty Free, unknown licences.
- **No purchases, no new npm dependencies.** three's own loaders and GLTFExporter do the converting; a small zip
  reader of our own reads zips.
- **Every import carries its licence.** A `LICENSE.txt` beside the object (or the folder's `LICENSE` and
  `manifest.json` for textures and HDRIs) and the source, URL, author, licence and date in its `entry.json`
  (`design`). `node scripts/credits.mjs` (run by the import) lists it in [assets/CREDITS.md](../../assets/CREDITS.md).
- **Keys stay on this machine.** A key or token (Sketchfab, BlendKit, Blend Swap) is pasted by the user into the
  pane and kept in the browser's localStorage. It is sent only to that source's API host, through the local
  proxy, and never logged or committed. Nothing logs in anywhere; no personal details go to any site.

## Summary

| source | licence | fits the repo | how the editor gets it | formats | key |
|---|---|---|---|---|---|
| [Poly Haven](https://polyhaven.com/) | CC0 | yes, all | API search + import | models glTF (+ fbx, blend, usd), textures jpg/png/exr, HDRIs hdr/exr | none |
| [ambientCG](https://ambientcg.com/) | CC0 | yes, all | API search + import | zips: materials (JPG maps), models (OBJ + MTL + maps, usdc, blend), HDRIs | none |
| [Sketchfab](https://sketchfab.com/) | per model: CC0, CC-BY family, some NC | CC0 models only | API search (no token) + import (the user's token) | glb, glTF zip, usdz | for downloads |
| [BlendKit](https://www.blendkit.com/) | per asset: Royalty Free or CC0 | CC0 only | API search + import | mostly .blend; some .glb | optional |
| [Blend Swap](https://blendswap.com/) | per upload, declared by the uploader | CC0 only | API search + import | mostly .blend; some glTF/FBX | yes, for search too |
| [Kenney](https://kenney.nl/assets) | CC0 | yes, all | pack zip dropped on the library | GLB/glTF, FBX, OBJ, DAE | — |
| [Quaternius](https://quaternius.com/) | CC0 | yes, all | pack zip dropped on the library | FBX, OBJ, Blend, sometimes glTF | — |
| [FreePBR](https://freepbr.com/) | free non-commercial, no redistribution | **no** | link only | PBR sets | — |
| [NVIDIA SimReady](https://huggingface.co/datasets/nvidia/simready-assets) | CC BY 4.0 | **no** (not CC0) | by hand, outside the repo | OpenUSD | — |

## Poly Haven

- **Licence:** CC0. "You do not need to give credit" (<https://polyhaven.com/license>).
- **What fits:** everything.
- **API:** `https://api.polyhaven.com`, no key; it states it "will never require payment, a license, or a key".
  - `/types` lists `hdris`, `textures` and `models`.
  - `/assets?t=models` returns an object keyed by id, each with name, categories, tags, authors, dimensions (mm)
    and `thumbnail_url`. The pane searches this list by name, tags and categories.
  - `/files/<id>` lists every format at every resolution, each file with url, size and md5. A model's
    `gltf.<res>.gltf` has an `include` map of its .bin and JPG maps. A texture has `Diffuse`, `nor_gl`, `arm`,
    `AO`, `Rough`, `Displacement`… A HDRI has `hdri.<res>.hdr`.
  - `/info/<id>`; `/search?q=` (150 a minute per IP on /v2/search; not used).
- **Terms:** every request carries "a unique 'Referer' header or user-agent that matches your software name".
  The proxy sends `MyOwnGameEngine-AssetSources/1.0`. Live content is labelled "Powered by Poly Haven" in the
  pane.
- **Confirmed live (2026-12-24):** the shapes above; CORS allowed (`access-control-allow-origin: *`) on the API
  and on dl.polyhaven.org.
- **In the editor:** models at 1k as one GLB (the glTF, its .bin and maps packed; nothing re-encoded); textures
  packed as the material library's sets; HDRIs as the 1k .hdr. The existing sets in `assets/textures/`,
  `assets/hdri/` and the scanned objects (`public/library/objects/scans/`) came from here by script
  (`scripts/fetch-textures.mjs`, `scripts/vendorScans.mjs`).

## ambientCG

- **Licence:** CC0, credit optional (<https://docs.ambientcg.com/license/>).
- **What fits:** everything.
- **API:** v3, `GET https://ambientcg.com/api/v3/assets` with `q`, `type` (material, hdri, decal, atlas,
  3d-model, terrain…), `sort`, `limit` (≤ 500), `offset` and `include=downloads,previews,thumbnails,maps,tags,title`.
  The answer has `totalResults`, `nextPageHttp` and `assets[]` (id, title, tags, maps, thumbnails by size,
  downloads with `attributes` such as `1K-JPG`, extension, url and size).
- **Downloads:** zips, `https://ambientcg.com/get?file=<Id>_1K-JPG.zip`, redirected to
  `acg-download.struffelproductions.com`.
  - A material's zip holds `<Id>_1K-JPG_Color.jpg`, `_NormalGL`, `_NormalDX`, `_Roughness`, `_AmbientOcclusion`,
    `_Displacement` (`_Metalness` where it has one), a .usdc, .mtlx, .tres, .blend and a preview PNG.
  - A model's zip (`<Id>_LQ-1K-JPG.zip`) holds an **.obj** with its .mtl and maps, a .usdc and a .blend. The
    entries are stored, not deflated.
  - Both were read from the zips' central directories by a range request (2026-12-24).
- **Terms:** the API is "potentially not as reliable or stable"; no rate limit is stated.
- **Confirmed live:** the v3 shape; **no CORS header**, so the proxy is needed.
- **In the editor:** materials become the material library's sets; models are the OBJ read by three's OBJLoader
  and written as a GLB; HDRIs are kept as their file (.exr or .hdr; the HDRI type's downloads were not opened).

## Sketchfab

- **Licence:** per model. Most are CC-BY family; some are NC; some CC0. Only **CC0** fits the repo.
- **What fits:** CC0 models. The pane asks the search for `license=cc0` and shows the others only with
  "all licences" ticked, greyed out with the reason.
- **API:** `GET https://api.sketchfab.com/v3/search?type=models&downloadable=true&license=cc0&q=…&count=…`, no
  token. Results carry uid, name, `license.label`, user (displayName, username), thumbnails, archives (glb, gltf,
  source, usdz) and `viewerUrl`. The next page is a `cursor`.
- **Download:** `GET /v3/models/<uid>/download` with the user's token. It answers glb/gltf/usdz URLs that expire
  in seconds, so they are never kept. The token is sent as `Authorization: Token <API token>` (the API token from
  Settings › Password & API). A value pasted with its scheme (`Bearer …` for an OAuth token) is sent as it is.
- **Terms:** apps must "clearly display the license of the model as well as author attribution" and "clearly
  mention that downloadable models are provided by Sketchfab". The pane shows each result's licence and author
  and says "Models provided by Sketchfab".
- **Confirmed live:** search without a token; `license=cc0` works (every result's label was "CC0 Public Domain");
  CORS allowed for the page's origin.
- **Not confirmed:** the download endpoint with an API token rather than OAuth (no account used); the host of
  the signed download URLs. The proxy allows `media.sketchfab.com` and `sketchfab-prod-media.s3.amazonaws.com`.
  If a download is refused as "not one of Sketchfab's hosts", add the host the error names to `hosts` in
  `src/files/rules/assetSources.json`.

## BlendKit

- **Licence:** per asset, Royalty Free or CC0 (<https://www.blendkit.com/docs/licenses/>).
  - Royalty Free does not fit. Terms 5.4 forbid redistributing the product apart from a project. Terms 5.8: software
    using it "may not contain any functionality that would allow end users to export any 3D model".
  - So **only CC0 items** are imported.
- **API:** public search, no key: `https://www.blendkit.com/api/v1/search/?query=asset_type:model+is_free:true+license:cc_zero+<words>&page=…&page_size=…`.
  It is Django REST: `count`, `next`, `results[]` with id, assetBaseId, name, `license` (`royalty_free` or
  `cc_zero`), isFree, canDownload, author, thumbnails, and `files[]` (`fileType` blend, gltf, gltf_godot, thumbnail…,
  each with a `downloadUrl`).
- **Download:** `GET <downloadUrl>?scene_uuid=<uuid>` answers `{ filePath }`, a signed URL on assets.blendkit.com.
  A file of type `gltf` is a .glb.
- **Terms:** third-party API use is not explicitly allowed. Terms 7.7 and 7.10 forbid processes that "negatively
  affect its operation". The pane makes one request per search page and per import, nothing in bulk.
- **Confirmed live:** the search shape; `license:cc_zero` filters (every result `cc_zero`); a free CC0 item's
  downloadUrl answered its signed `filePath` **without a key** (the file itself was not downloaded); no CORS
  header.
- **In the editor:** the .glb when there is one; otherwise the .blend through Blender (below) or refused.

## Blend Swap

- **Licence:** each upload has its uploader's licence (cc0, cc-by, cc-by-nc…), "uploader_declared" and not
  verified by the site. Only **cc0** is imported, and the pane says the licence is the uploader's word.
- **API:** `GET https://blendswap.com/api/v1/assets?q=…&license=cc0&format=…` and `POST /api/v1/downloads`, both
  with `Authorization: Bearer bsk_live_…`, the user's own key from blendswap.com/dashboard/api.
- **Limits:** search is free. Downloads come from a daily free allowance, then cost 10 credits each. 60
  searches a minute, 20 downloads a minute, 1000 calls a day. No bulk exports.
- **Confirmed live:** a search without a key answers 401 "Missing, invalid, or revoked API key", so the key is
  needed for search too.
- **Not confirmed:** the shapes of the answers (no account used). The adapter reads the likely names
  (`data`/`assets`/`results`, `title`/`name`, `license`, `author.username`, `thumbnail_url`, `formats`; a download's
  `url`/`download_url`). Fix `src/objects/sources/blendswap.js` against a real answer.
- **Formats:** mostly .blend; some glTF/FBX. The pane asks for glb, gltf, fbx or obj before blend.

## Kenney

- **Licence:** CC0 (public domain). Kenney states that all assets on the site are CC0.
- **What it is:** thousands of free game assets: 2D sprites, 3D models, audio, fonts and UI kits. They are
  low-poly, consistent and ready to use.
- **Formats:** packs are zips with GLB/glTF, FBX, OBJ and DAE, often the same model in several (folders like
  `Models/GLB format/`).
- **No API.** The site refuses automated fetches (HTTP 403), so the user downloads a pack in their browser.
- **In the editor:** drop the zip on the model library (or choose Kenney and open it). Its models are listed,
  one per name in the best format (GLB, glTF, FBX, OBJ) with the files they need. The chosen ones are imported
  with the licence CC0 and the pack's name. Some packs are also on itch.io as "Kenney Game Assets".

## Quaternius

- **Licence:** CC0 (each pack page links CC0).
- **No API.** Download buttons are not stable URLs (source kits are on Patreon/Discord). Pack pages are at
  `https://quaternius.com/packs/<slug>.html`.
- **Formats:** FBX, OBJ, Blend, sometimes glTF.
- **In the editor:** as Kenney: the pack zip dropped on the library, its models picked. FBX and OBJ are read by
  three's loaders and written as GLB.

## FreePBR

- **Licence:** the free sets may be used "As long as you don't use these commercially". Also: "don't
  redistribute these PBR file sets on other sites, file sharing sites…". Commercial rights cost $19.
- **What fits:** nothing. No purchases, and the repo redistributes what it holds. The pane shows a link to the
  site and imports nothing (`import: false` in the rules). Use Poly Haven or ambientCG for PBR sets.

## NVIDIA SimReady Assets

- **Source:** <https://huggingface.co/datasets/nvidia/simready-assets>
- **Licence:** CC BY 4.0 (credit NVIDIA). Each asset folder contains its own `LICENSE.txt`.
- **What it is:** 2,575 OpenUSD assets of everyday objects, tools and industrial equipment, with physics
  settings and semantic labels. About 472 GB in total.
- **Formats:** OpenUSD (`.usd`, `.usda`), MDL materials, PNG textures.
- **Fit:** not CC0, so not into the repo under the current rule. For local experiments: convert to GLB in
  Blender (it imports USD) and drop the GLB on the library; keep it out of git. These are high-detail assets that
  need decimation or LODs for the browser.

## How the editor does it

- **The proxy** (`scripts/assetProxy.mjs`): `/asset-proxy/<source>/<host>/<path>?<query>` on the dev server
  (`npm run dev`: vite.config.js's plugin; `npm run serve`: scripts/serve.mjs).
  - It forwards only to the source's `hosts` in the rules, follows redirects only to them, and answers only
    requests from this machine.
  - It sends the engine's User-Agent. It passes the key from the page's `x-asset-key` header as `Authorization`
    only to the source's `keyHosts`.
  - It streams the answer and takes a key out of an upstream error before passing it on.
- **The adapters** (`src/objects/sources/`): `polyhaven.js`, `ambientcg.js`, `sketchfab.js`, `blendkit.js`,
  `blendswap.js`. Each has `search(get, { q, type, page }) → { items, more }`, items with
  `{ id, title, thumb, licence, author, url, formats }`, and `files(get, item)`, which says what to download.
  `index.js` holds the licence gate and the proxied `get`.
- **Fetching and converting** (`fetchAsset.js`, `glbPack.js`, `zip.js`, `packs.js`, `texturePack.js`):
  - a glTF is packed as one GLB;
  - a zip is read (its central directory; deflated entries by the browser's `DecompressionStream('deflate-raw')`);
  - an FBX or OBJ is read by three's loaders (`models/meshTools.js` parseModel) and written by GLTFExporter;
  - a material's maps are packed as the material library keeps them: `albedo.jpg`, `nh.jpg` (normal + height),
    `arm.jpg` and the mean colour.
- **A .blend** goes through the user's own Blender, headless, when the dev server was started with
  `BLENDER=<path to blender>` (`scripts/blendToGlb.mjs`). Otherwise it is refused with that message.
- **The import into the repo** (`scripts/sourceImport.mjs`, `POST /__dev/source-import`; `npm run dev`, or
  `npm run serve -- --dev-save`). The licence gate runs again, then:
  - **models:** `public/library/objects/<category>/<source>-<id>/` (category default `imported`) with
    `object.glb`, `LICENSE.txt` and `entry.json` (`design`: source, id, URL, author, licence, date);
  - **textures:** `assets/textures/imported/<source>-<id>/` listed in that folder's `manifest.json` beside its
    `LICENSE`. With a layer name given (rock, brick…), it replaces that layer of the material library
    (`assets/textures/<layer>/` and its manifest entry); `assets/textures/README.md` is not rewritten;
  - **HDRIs:** `assets/hdri/<file>` listed in `assets/hdri/manifest.json`.

  Then `scripts/optimizeModels.mjs --only <id>` runs if the branch has it (WP-MODELS; skipped with a note
  otherwise) and `assets/CREDITS.md` is written again. The model also goes into this browser's library at once,
  so it can be placed straight away.
- **Without a dev server that writes** (a static build): models go into the browser's library only; textures and
  HDRIs are not imported.
- **Tests:** `test/assetSources.test.js` (fetch stubbed, no network; fixtures in `test/fixtures/assetSources/`).

## See also

- [The model library](editor/model-library.md)
- [Open-source tools](open-source-tools.md)
- [Floor plans and map areas](floorplan-and-map-tools.md)
