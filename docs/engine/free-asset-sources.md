# Free asset sources

Where free models, textures and HDRIs come from, what their licences allow, and how the editor gets them
(FEAT-336, WP-SOURCES, 2026-12-24). The model library's **Online sources** pane (Edit world › + Add ›
📦 Model library) searches the sources with an API and imports a pick into the repo; the sources without an
API are imported from the pack zip the user downloads. See [the model library](editor/model-library.md).

Added 2026-12-25 (FEAT-369, WP-SOURCES3): [Fab](#fab), [CGTrader](#cgtrader), [Mixamo](#mixamo) and
[the Agora community](#the-agora-community). None of their files may be redistributed, so they come in
**local-only** (below).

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
- **Local-only (decision, the user 2026-12-25).** An asset whose licence does not allow redistribution (Fab's
  Standard licence, CGTrader's Royalty Free, Mixamo, the Agora community; and CC-BY, which the repo cannot credit)
  is imported **local-only**, and only from a source marked `localOnly` in the rules:
  - kept in this browser's library and, with a dev server that writes, in the git-ignored folder
    `local-assets/<source>-<id>/` (`object.glb`, a `LICENSE.txt` saying why it is local, `entry.json`);
  - marked: `design.localOnly`, the tag `local-only`, a 🔒 badge on its card;
  - left out of everything that publishes: the library's export file (`ModelStore.exportJson`), **Save to the
    project** (`scripts/devObjects.mjs` `writeObject` refuses it; `objects/projectLibrary.js` too), the clips
    written to the project (`ai/customAnims.js` `projectLibrary`), `assets/CREDITS.md`, the repo and the builds
    (`local-assets/` is outside `public/`).
  - `importMode(source, licence)` (`src/objects/sources/index.js`) decides: `repo` (the CC0 gate), `local`
    (the rules' `localOnly.licences`) or `no` (`localOnly.refused`: Editorial, unknown).
- **Never a login.** Where a download needs an account (Fab, CGTrader, Mixamo, Agora), the user signs in on the
  site in their own browser and downloads the file; the pane only opens the page and takes the file. No token of
  theirs is asked for or kept.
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
| [Fab](https://www.fab.com/) (Epic) | per listing: CC-BY or Fab Standard; no CC0 | **local-only** | search here (the site's own, undocumented) + open the listing + drop the file | GLB, FBX, OBJ, Blender, Unreal | none here (Epic account on the site) |
| [CGTrader](https://www.cgtrader.com/free-3d-models) | per model: Royalty Free, Editorial, custom | **local-only** (Royalty Free); Editorial refused | open the site + drop the file | FBX, OBJ, GLB/glTF, Blend, Max… | none here (account on the site) |
| [Mixamo](https://www.mixamo.com/) (Adobe) | free; royalty free in games; raw files not redistributable | **local-only** | open the site + drop the FBX (a model) or make a clip of it (Rig) | FBX (with or without skin), DAE | none here (Adobe account on the site) |
| [Agora community](https://agora.community/) | personal, non-commercial; no redistribution | **local-only** | open the site + export from Blender + drop the FBX/GLB | Maya and Blender scenes | none here (account on the site) |
| [FreePBR](https://freepbr.com/) | free non-commercial, no redistribution | **no** | link only | PBR sets | — |
| [ShareTextures](https://www.sharetextures.com/) | custom CC0-based: no redistribution in collections, no automated downloads | **no** | — (the skin map is baked instead) | PBR sets | — |
| [MakeHuman skins](https://static.makehumancommunity.org/assets/assetpacks/skins01.html) | CC0 | yes (not used yet) | by hand (a 99 MB pack) | diffuse PNG on MakeHuman's uv | — |
| [NVIDIA SimReady](https://huggingface.co/datasets/nvidia/simready-assets) | CC BY 4.0 | **no** (not CC0) | by hand, outside the repo | OpenUSD | — |
| [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/) | CC BY 4.0 | **local-only** | `node scripts/fetchAnatomy.mjs` into local-assets/anatomy/ | OBJ (per part) | none |
| [Z-Anatomy](https://github.com/Z-Anatomy) | CC BY-SA 4.0, some parts CC BY-NC | **no** (BodyParts3D used instead) | — | .blend | — |
| [Humanoit](https://github.com/azakhary/humanoit) assets | code MIT; 3 skin maps MIT; body/face under Epic's terms; MHR body Apache-2.0 | **no** (not CC0); the 3 MIT maps need the user's call | — | PNG maps; its own packed archives | — |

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

## Fab

- **What it is:** Epic's marketplace (fab.com), which took in the Unreal Marketplace, Sketchfab's store, Quixel's
  Megascans and ArtStation's. Free and paid listings: 3D models, materials, animations, Unreal content.
- **Licences** ([Fab's licences and pricing](https://dev.epicgames.com/documentation/en-us/fab/licenses-and-pricing-in-fab),
  [the EULA's summary](https://www.fab.com/eula)): two, "Creative Commons Attribution" (CC-BY, free) and
  "Standard" (free or for sale, Personal and Professional tiers). **No CC0.** The Standard licence's summary allows
  "Commercially distribute your Projects with the Fab assets incorporated into it" and sharing "directly, via a
  private repository or in the Project with your collaborators", and forbids: "Resell or redistribute the asset for
  free on a standalone basis or allow others to do the same". A public repo is not a private one, so a free
  Standard listing may **not** go into this repo; a CC-BY one could only with credits the repo does not show.
  Listings with the NoAI tag "must not be used for generative AI data collection".
- **API:** **none public.** The site's own search, `https://www.fab.com/i/listings/search` (`q`, `is_free=1`,
  `listing_types` 3d-model, material, animation…, `licenses=cc-by` (the only licence filter it accepts: `cc0`
  and `standard` are refused), `count`, `cursor`), answers JSON without an account: `results[]` with `uid`,
  `title`, `listingType`, `licenses[]` (`name` CC-BY, or Personal and Professional for the Standard licence;
  `isCc`), `user.sellerName`, `thumbnails[0].images[]` (on media.fab.com), `assetFormats[]` (glb, fbx, obj,
  blender, unreal-engine…), `tags`; `cursors.next`. It is undocumented (an open-source client,
  [egs-api](https://docs.rs/egs-api/latest/egs_api/), wraps it) and may change. robots.txt allows `/`
  (`Content-Signal: search=yes, ai-train=no`). No CORS header: through the proxy.
- **Downloads:** need the user's Epic account (add to library on the listing, then download a format). Not
  automated.
- **Confirmed live (2026-12-25):** the search's shape above (recorded in
  `test/fixtures/assetSources/fab-search.json`), `licenses=cc-by` filters (every result CC-BY), its pictures load
  straight from media.fab.com.
- **In the editor:** Fab is a source of the pane with a search (models, textures, animations; "all licences"
  adds the Standard listings). A result's **↗ Open + import** opens the listing and fills the import form (its
  title, seller, URL and licence). Download it on Fab, then drop the file (GLB, FBX, OBJ or a zip of them) on the
  pane: it comes in **local-only**. `src/objects/sources/fab.js`.

## CGTrader

- **What it is:** a marketplace of 3D models, with a free section (cgtrader.com/free-3d-models).
- **Licences** ([terms and conditions](https://www.cgtrader.com/terms-and-conditions)): a free product "shall be
  licensed with the applicable license as chosen by the Seller"; mostly **Royalty Free** (§21A), some
  **Editorial** (§22), sometimes custom.
  - Royalty Free is "strictly limited to Incorporated Product": "Products may not be sold, given, or assigned to
    another person or entity in the form it is downloaded from the Site"; in games it must be "contained inside a
    proprietary format", and the buyer "must take all commercially reasonable measures to prevent the end user from
    gaining access to the Product". So **local-only**.
  - Editorial: only "for legitimate, editorial purposes" (news), and "may contain material that is not released
    from its rights holders". **Refused.**
  - "The Buyer may not use Products which are offered as a free download for machine learning."
- **API:** [CGTrader for developers](https://www.cgtrader.com/developers): OAuth 2.0 for partners, by
  application (a form), mainly for sellers' uploads ([its docs](https://api.cgtrader.com/docs/overview.html)).
  Not open. The terms forbid "automated mass download (crawling)" of free products and to "mine, hack, spider, or
  survey the Site". So no search here.
- **In the editor:** **↗ Open CGTrader** opens the free models; sign in there, download (FBX, OBJ, GLB/glTF or a
  zip), drop it on the pane with its licence (Royalty Free), author and URL: **local-only**.

## Mixamo

- **What it is:** Adobe's free auto-rigging (upload a humanoid mesh, mark its joints, get a skeleton and skin
  weights) and a library of characters and mocap animations. "Free for anyone with an Adobe ID", no Creative Cloud
  subscription needed ([Mixamo FAQ](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html)).
- **Licence** (the FAQ, quoted in [Adobe's community FAQ](https://community.adobe.com/questions-696/mixamo-faq-licensing-royalties-ownership-eula-and-tos-589400)):
  "available for free, with no licensing or royalty fees, for unlimited commercial or non commercial use", video
  games included. Not allowed: "really the only thing you can't do is distribute the raw character and animation
  files", nor "Blueprints, templates, or asset packages for video game engines which redistribute character or
  animation raw files"; nor "training machine-learning models". So a game may ship them baked in, but this repo,
  which is public, may not hold the files: **local-only**.
- **API:** **none official** (Adobe: Mixamo is only the website). Scripts use its internal `/api/v1` with the
  page's own login token (`localStorage.access_token`, header `X-Api-Key: mixamo2`), e.g.
  [mixamo_anims_downloader](https://github.com/gnuton/mixamo_anims_downloader); they break when the site changes
  and go against its terms. **Not used**: nothing here logs in or takes the user's Adobe token.
- **Formats:** FBX (binary; "with skin" or "without skin", the motion only), DAE; 30 fps by default; the bones
  `mixamorig:Hips`, `mixamorig:Spine`… (three's FBXLoader leaves them `mixamorigHips`).
- **In the editor:**
  - a character (or a mesh rigged there): **↗ Open Mixamo**, download the FBX with skin, drop it on the pane:
    a local-only model;
  - an animation: **Rig › + New clip › 🦴 From a BVH or FBX file** (or the animation editor's **+ New animation ›
    A BVH or FBX file**). Its skeleton is told by its prefix, its bones mapped onto our rig by
    `src/files/rules/skeletonMaps.json` (`mixamorig:Hips` → hips, `LeftArm` → upperArmL, `LeftUpLeg` → thighL…)
    and retargeted as a BVH is ([the animation editor](editor/animation-editor.md#a-bvh-or-fbx-file-rigbvhimportjs-rigskeletonmotionjs)).
    The clip is local-only: kept in this browser, never written into the project.

## The Agora community

- **What it is:** [agora.community](https://agora.community/), by Agora Communauté Inc. (Montréal; Agora Studio,
  an animation studio, behind it): a **learning community for animators**, not a mocap library. Courses, a video
  library, mentors, guilds, an "AnimChallenge", and a store of **free training rigs** (Omega, Alpha, Beta, Mizu,
  Rex…) as **Maya and Blender scenes** (some Unreal), downloaded with an account (assets cost "digital tokens"; the
  free ones none). No animation files, no BVH or FBX library was found.
- **Licence** ([terms](https://agora.community/terms)): digital assets are licensed "solely for personal,
  non-commercial purposes" (4.1), "remain the exclusive property of Agora" (4.2), and may not be resold,
  sublicensed, distributed or transferred; "Most content is not available for commercial use" (5.1). Some rig
  pages state their own terms (Alpha: "free for all students to learn with"; commercial use only "if explicitly
  stated"). The terms forbid "automated means, such as bots and crawlers". So **local-only**, and for personal
  use.
- **API:** none.
- **In the editor:** **↗ Open Agora**; sign in, download a rig, open it in Blender, export an FBX or GLB (the rig,
  or an animation made with it); drop it on the pane (a model), or use it for a clip (Rig › + New clip › From a
  BVH or FBX file, ticked **🔒 local-only**). Its bone names were not seen (no account used), so its joints are
  found by name (`bvhNames.json`); add them to `skeletonMaps.json` `agora` once one is seen.
- **Not confirmed:** whether every free rig needs an account; the rigs' bone names. If "Agora" meant something
  else (another community), the candidates for free animations are: [Mixamo](#mixamo), the
  [CMU motion capture database](http://mocap.cs.cmu.edu/) (free BVH conversions), Rokoko's
  [Motion Library](https://www.rokoko.com/motion-library) (150 free moves), Perception Neuron's
  [mocap market](https://neuronmocap.com/pages/mocap-market) and Movella's
  [free Xsens animations](https://www.xsens.com/entertainment/free-xsens-motion-capture-animation-assets).

## FreePBR

- **Licence:** the free sets may be used "As long as you don't use these commercially". Also: "don't
  redistribute these PBR file sets on other sites, file sharing sites…". Commercial rights cost $19.
- **What fits:** nothing. No purchases, and the repo redistributes what it holds. The pane shows a link to the
  site and imports nothing (`import: false` in the rules). Use Poly Haven or ambientCG for PBR sets.

## ShareTextures

- **Licence:** the pages say "CC0", but the licence page
  (<https://www.sharetextures.com/p/license>, read 2026-12-31) is a "custom CC0-based license". It allows use in
  projects and changes. It forbids "asset redistribution on other websites, in plugins, or as part of collections
  without our written permission" and "automated downloads, hotlinking, or embedding direct downloads in third-party
  apps".
- **What fits:** nothing. The repo redistributes what it holds, and the rule is plain CC0 (D3). Its "Human Skin" sets
  (1, 2, 3, 5, 6: diffuse, normal, height, smoothness, AO; up to 4K tiles) were the candidates for the skin's
  micro-detail. Instead the skin's map is baked by `node scripts/bakeSkinDetail.mjs`
  ([hair-and-faces.md](people/hair-and-faces.md), "The skin's micro-detail map").

## MakeHuman skins

- **Source:** <https://static.makehumancommunity.org/assets/assetpacks/skins01.html> (and skins02; about 99 MB a pack).
- **Licence:** every skin in the pack is listed as CC0 on the page (read 2026-12-31).
- **What it is:** whole-body diffuse maps on MakeHuman's uv, with no normal or height maps. The face gets a small
  share of each map.
- **Fit:** CC0, so it may go into the repo. It is not used yet. The planned use is a small, low-pass colour tint (the
  redness of cheeks, nose and ears, a paler forehead, the darker under-eye) transferred to the ICT head through its
  MakeHuman fit (`mh/fit.json`). It is not a source of pores.

## NVIDIA SimReady Assets

- **Source:** <https://huggingface.co/datasets/nvidia/simready-assets>
- **Licence:** CC BY 4.0 (credit NVIDIA). Each asset folder contains its own `LICENSE.txt`.
- **What it is:** 2,575 OpenUSD assets of everyday objects, tools and industrial equipment, with physics
  settings and semantic labels. About 472 GB in total.
- **Formats:** OpenUSD (`.usd`, `.usda`), MDL materials, PNG textures.
- **Fit:** not CC0, so not into the repo under the current rule. For local experiments: convert to GLB in
  Blender (it imports USD) and drop the GLB on the library; keep it out of git. These are high-detail assets that
  need decimation or LODs for the browser.

## BodyParts3D and Z-Anatomy

- **BodyParts3D** (the Database Center for Life Science, Japan): <https://dbarchive.biosciencedbc.jp/en/bodyparts3d/>.
  Licence **CC BY 4.0** (<https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html>, checked 2026-12-30). The
  credit: "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International".
  The whole human body as one OBJ per part (FMA concepts; the IS-A tree's 143 MB zip, the PART-OF tree's 62 MB),
  millimetres, z up.
- **Z-Anatomy** (<https://github.com/Z-Anatomy>): a Blender atlas built on BodyParts3D, CC BY-SA 4.0, some of its
  parts CC BY-NC (the inner ear, the kidney). Not used: BodyParts3D has the skeleton and the major muscles under
  the looser licence, and no non-commercial part may be used.
- **Fit:** CC BY is **local-only** here (no credits screen). The anatomy view's script
  (`node scripts/fetchAnatomy.mjs`) fetches BodyParts3D into the git-ignored `local-assets/anatomy/` with a
  `LICENSE.txt` and cuts its bones and muscles to game sizes; human.html shows the credit. Organs, vessels and
  nerves are left out. See [the anatomy view](people/anatomy-view.md).

## Humanoit's assets

- **Source:** <https://github.com/azakhary/humanoit>, its `LICENSES.md` (read 2026-12-31).
- **Licence:** the code is MIT. The MIT grant "excludes models, data, artwork and media", except three
  "Soft Porcelain v1" skin maps (`color.png`, `gray.png`, `normal.png` in `Addons/skin/porcelain/`), which are MIT.
  Those maps are not in the git repo; the editor downloads them with its packages. The Petite body and the faces
  (the ~83 MB first download) fall under "publisher terms" that link Epic's Unreal Engine EULA. Its MHR body
  (`public/body/momentum.fmr`, also downloaded) is Meta's Momentum Human Rig under Apache-2.0. Its anatomy is
  BodyParts3D (CC BY 4.0). Hair from photos (SAFE-Hair) is non-commercial research only.
- **Fit:** **no.** Nothing there is CC0. The three MIT maps are permissive but MIT is not CC0, so they need the
  user's decision on rule D3 (and the MIT notice beside them). Its GLB export carries Epic's terms on geometry, rig
  and textures (its `docs/game-engines.md`). Since UE 5.6 (June 2025) Epic allows MetaHumans in other engines and
  tools, so this is no longer a legal ban. They still fail D3, and distributing raw files and using them with AI are
  open questions. So the Epic-licensed body and faces may go in the local-only library (`local-assets/library/`,
  never in git or a build) for reference, and never into the repo or the game. See
  [open-source tools: Humanoit](open-source-tools.md#humanoit).

## How the editor does it

- **The proxy** (`scripts/assetProxy.mjs`): `/asset-proxy/<source>/<host>/<path>?<query>` on the dev server
  (`npm run dev`: vite.config.js's plugin; `npm run serve`: scripts/serve.mjs).
  - It forwards only to the source's `hosts` in the rules, follows redirects only to them, and answers only
    requests from this machine.
  - It sends the engine's User-Agent. It passes the key from the page's `x-asset-key` header as `Authorization`
    only to the source's `keyHosts`.
  - It streams the answer and takes a key out of an upstream error before passing it on.
- **The adapters** (`src/objects/sources/`): `polyhaven.js`, `ambientcg.js`, `sketchfab.js`, `blendkit.js`,
  `blendswap.js`, `fab.js` (search only; `cursor` for its next page). Each has `search(get, { q, type, page }) → { items, more }`, items with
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
- **A local-only import** (`op: 'local'` on the same endpoint, `importLocal`): `importMode` again, then
  `local-assets/<source>-<id>/` only. A file dropped while Fab, CGTrader, Mixamo or Agora is the pane's source goes
  to that source's import form (a zip: each model in it).
- **Tests:** `test/assetSources.test.js` (fetch stubbed, no network; fixtures in `test/fixtures/assetSources/`);
  `test/assetSources3.test.js` (Fab's recorded search, the gate's new decisions, the local-only import and what
  keeps it out); `test/mixamoRetarget.test.js` (the Mixamo bone map and retarget on a synthetic skeleton).

## The dev server's config stays small (WP-VITEDEV)

Vite bundles `vite.config.js` and every local file it imports with esbuild before node runs it, and puts a
`const __dirname = …` line at the top of each file. So the config's plugins (`scripts/devObjects.mjs`,
`scripts/assetProxy.mjs`, `scripts/devRules.mjs`) import no engine code at their top:

- `scripts/devObjects.mjs` loads `src/objects/modelLibrary.js` (an entry's shape) only when it writes an object,
  with `import()` of a URL that esbuild leaves alone. Through it the engine's graph came in: `src/physics/`
  ↔ `src/sim/contact.js` in a cycle, with the top-level await of `src/rig/rigFiles.js` behind
  `physics/rigCore.js`. In esbuild's lazy init wrappers that became an `await` inside a plain function, and the
  config failed with *Unexpected reserved word*.
- `scripts/assetProxy.mjs` loads `scripts/sourceImport.mjs` the same way, on the first import request. So its
  graph, including the shebang scripts `scripts/credits.mjs` and `scripts/blendToGlb.mjs`, is node's. A shebang
  is only valid at column 0, so it broke once Vite's line went in front of it.

`test/viteConfig.test.js` bundles the config the way Vite does. It fails when an engine module, the source import
or a lazy init wrapper gets into the bundle.

## See also

- [The model library](editor/model-library.md)
- [Open-source tools](open-source-tools.md)
- [Floor plans and map areas](floorplan-and-map-tools.md)
