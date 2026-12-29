<div align="center">
  <img src="docs/treegen.svg" width="54" alt="">
  <h1>TreeGen Studio</h1>
  <p>Make procedural trees, plants and whole scenes in your browser, then take them to Unity, Unreal Engine, Godot, Blender or Three.js.</p>
  <p>
    <a href="https://samg-coder.github.io/ProcThreeTree/"><strong>Open Studio</strong></a> &nbsp;·&nbsp;
    <a href="https://samg-coder.github.io/ProcThreeTree/docs/index.html"><strong>Docs</strong></a> &nbsp;·&nbsp;
    <a href="https://samg-coder.github.io/ProcThreeTree/docs/tutorials/first-tree.html">First tutorial</a> &nbsp;·&nbsp;
    <a href="docs/reference/downloads.md">Downloads</a> &nbsp;·&nbsp;
    <a href="https://github.com/SamG-Coder/ProcThreeTree/releases/tag/v2.30.0">v2.30.0</a>
  </p>
  <a href="https://github.com/SamG-Coder/ProcThreeTree/actions/workflows/pages.yml"><img alt="Build and deployment status" src="https://github.com/SamG-Coder/ProcThreeTree/actions/workflows/pages.yml/badge.svg?branch=main"></a>
</div>

[![A scene with trees, terrain and a path in Scene Designer](docs/images/scene-designer.webp)](https://samg-coder.github.io/ProcThreeTree/?view=scene)

Every tree comes from a recipe, so you can change its height, age, branches, bark and leaves and keep the result editable. Geometry and textures are generated on your computer. Nothing is uploaded, and there is an [offline version](https://github.com/SamG-Coder/ProcThreeTree/releases/download/v2.30.0/TreeGen.zip).

## What you can do

| | |
| --- | --- |
| **[Pick from 2,277 models](docs/library/overview.md)** | 958 trees plus shrubs, flowers, crops, ferns, fungi, rocks, [minerals](docs/library/minerals.md) and [fruit and vegetables](docs/library/produce.md), including [Michigan native plants](docs/library/michigan.md). |
| **[Shape and draw trees](docs/tutorials/draw-a-tree.md)** | Draw branches, grow a tree over time, or [describe it in English](docs/tutorials/describe-a-tree.md). |
| **[Paint bark and leaves](docs/guides/materials.md)** | Project strokes onto a tree or edit shared textures in 2D with automatic material maps. |
| **[Style materials](docs/tutorials/cel-shaded-tree.md)** | Procedural bark and leaves, with a shader graph for anything from PBR to anime. |
| **[Build scenes](docs/tutorials/first-scene.md)** | Sculpt terrain, paint grass, plant forests, [hang ivy from walls](docs/scenes/hanging-plants.md), cut logs and light it all. |
| **[Add behaviour](docs/tutorials/first-blueprint.md)** | Visual scripting that also runs in Unity, Unreal and Godot. |
| **[Export anywhere](docs/engines/formats.md)** | LODs, wind, collision, Nanite, rigs, sprites, GLB, FBX, OBJ, USDZ and Roblox. |

[![A lit Blue Spruce in the Christmas theme](docs/images/christmas.webp)](https://samg-coder.github.io/ProcThreeTree/?theme=christmas&species=Blue+Spruce)

## Start here

Studio follows your browser language. Open **Settings → Language** in either workspace and
choose **Save settings** to remember a language in this browser. Choose **Automatic** to follow
the browser again. Library searches still use original names, scientific names and tags.

The offline edition includes English, Spanish, Simplified Chinese, Japanese, German, Brazilian
Portuguese, French, Korean, Italian, Polish, Filipino (Tagalog), Hindi, Indonesian, Vietnamese,
Bengali, Russian and Ukrainian. The same Bengali pack works for India and Bangladesh.

1. [Export your first tree](docs/tutorials/first-tree.md)
2. [Build your first scene](docs/tutorials/first-scene.md)
3. [Export a scene to a game engine](docs/tutorials/export-a-scene.md)

[All tutorials, guides and reference](docs/README.md)

## Use it in your engine

| | One tree | A whole scene |
| --- | --- | --- |
| Unity | [Plugin](docs/engines/unity.md) | Project for Unity 6 |
| Unreal Engine | [Plugin with Nanite](docs/engines/unreal.md) | Project for 5.9 |
| Godot | [Add-on](docs/engines/godot.md) | Project for 4.5+ |
| Blender | [Add-on](docs/engines/blender.md) | `.blend` for 5.2+ |
| GIANTS Engine (Farming Simulator 25) | [Converter to .i3d](docs/engines/giants.md) | — |
| Three.js | [Module](docs/tutorials/threejs-tree.md) | Web player |

[What transfers in a scene export](docs/engines/scene-projects.md) · [Engine kit download](https://github.com/SamG-Coder/ProcThreeTree/releases/download/v2.30.0/TreeGen-Engines.zip)

[![The same 100 trees in Unity, Unreal Engine, Godot and Blender](docs/images/screens/grove.webp)](https://youtu.be/YPlR0Tr0738)

[Watch the same 100 trees in four editors (1:24)](https://youtu.be/YPlR0Tr0738), or one at a time: [Unity](https://youtu.be/30V00_FTOcY), [Unreal](https://youtu.be/COUlEY3nes8), [Godot](https://youtu.be/A_GRCrj6N7k), [Blender](https://youtu.be/q_VGgTOiThQ).

## Three.js

```sh
npm install three@0.187.0 https://github.com/SamG-Coder/ProcThreeTree/releases/download/v2.30.0/threejs-tree-gen-2.30.0.tgz
```

```js
import { ThreeJSTreeGen } from 'threejs-tree-gen'

const tree = new ThreeJSTreeGen({ species: 'English Oak', seed: 334, height: 10 })
scene.add(tree)
// In your animation loop
tree.updateWind(elapsedSeconds, 0.5)
```

[API reference](docs/reference/threejs.md) · [Forests](docs/guides/forest.md) · [WebMCP tools for browser agents](docs/reference/webmcp.md)

## Run it locally

You need Node.js 22.12+ or 24 and a browser with WebGL2.

```sh
git clone https://github.com/SamG-Coder/ProcThreeTree.git
cd ProcThreeTree
npm ci
npm run dev
```

Run `npm test` for the unit tests and `npm run docs` to build the docs into `dist/docs`. [Tests and deployment](docs/reference/development.md)

## Licence

**Plants you make:** the [MIT License](LICENSE) covers the whole project, so you can use the trees, plants, textures and scenes you make in free and commercial projects. Include the MIT licence with the files. Credit is optional, but a mention of TreeGen or a link to what you made is always welcome. Images, models and fonts that you import keep their own licences.

**Code:** TreeGen Studio and ThreeJSTreeGen code is available under the [MIT License](LICENSE). The embedded English model is a fine-tuned version of [Google's BERT-Tiny](https://huggingface.co/google/bert_uncased_L-2_H-128_A-2) distributed under [Apache 2.0](editor/tree-prompt/LICENSE-2.0.txt). See the [model modification notice](editor/tree-prompt/NOTICE.md). Bundled dependencies retain their own licences and notices. See the [data credits and licences](src/studies/NOTICE.md) for the field reference tables.
