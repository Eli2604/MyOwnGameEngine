/**
 * Writes the tiny files the Objects tests read (test/objects*.test.js): a box of 1 m (y from 0 to 1)
 * in each new import format, and small point clouds of a sphere:
 *
 *   box.stl          ASCII STL, 12 triangles
 *   box.ply          ASCII PLY, 8 vertices with colours (red), 6 quad faces
 *   box.fbx          ASCII FBX 7.3: a mesh "Crate" (8 vertices, 6 quads) with a material "Wood"
 *   sphere-pts.ply   ASCII PLY of 800 points only (no faces): a point cloud, radius 0.5
 *   sphere.xyz       800 points "x y z r g b" (0–255)
 *   sphere.las       LAS 1.2, point format 2 (with colours), 800 points, scale 0.001, z up
 *
 * Run: node test/fixtures/makeObjectFixtures.mjs (kept in the repository; a few tens of KB).
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const P = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [-0.5, 1, 0.5]];
// quads, outward (counter-clockwise seen from outside)
const Q = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]];
const tris = Q.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]);

// --- box.stl
{
  const L = ['solid box'];
  for (const t of tris) {
    const [a, b, c] = t.map((i) => P[i]);
    const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...n);
    L.push(`  facet normal ${n.map((v) => v / l).join(' ')}`, '    outer loop', ...[a, b, c].map((p) => `      vertex ${p.join(' ')}`), '    endloop', '  endfacet');
  }
  L.push('endsolid box');
  writeFileSync(here('./box.stl'), L.join('\n') + '\n');
}

// --- box.ply
{
  const L = ['ply', 'format ascii 1.0', 'comment a box of 1 m', `element vertex ${P.length}`, 'property float x', 'property float y', 'property float z', 'property uchar red', 'property uchar green', 'property uchar blue', `element face ${Q.length}`, 'property list uchar int vertex_indices', 'end_header'];
  for (const p of P) L.push(`${p.join(' ')} 200 30 30`);
  for (const q of Q) L.push(`4 ${q.join(' ')}`);
  writeFileSync(here('./box.ply'), L.join('\n') + '\n');
}

// --- box.fbx (ASCII)
{
  const idx = Q.flatMap((q) => [q[0], q[1], q[2], -q[3] - 1]);
  const fbx = `; FBX 7.3.0 project file
FBXHeaderExtension:  {
	FBXHeaderVersion: 1003
	FBXVersion: 7300
	Creator: "fire-simulation fixtures"
}
GlobalSettings:  {
	Version: 1000
	Properties70:  {
		P: "UpAxis", "int", "Integer", "",1
		P: "UpAxisSign", "int", "Integer", "",1
		P: "FrontAxis", "int", "Integer", "",2
		P: "FrontAxisSign", "int", "Integer", "",1
		P: "CoordAxis", "int", "Integer", "",0
		P: "CoordAxisSign", "int", "Integer", "",1
		P: "UnitScaleFactor", "double", "Number", "",100
	}
}
Objects:  {
	Geometry: 1000, "Geometry::Crate", "Mesh" {
		Vertices: *${P.length * 3} {
			a: ${P.flat().join(',')}
		}
		PolygonVertexIndex: *${idx.length} {
			a: ${idx.join(',')}
		}
		GeometryVersion: 124
		LayerElementMaterial: 0 {
			Version: 101
			Name: ""
			MappingInformationType: "AllSame"
			ReferenceInformationType: "IndexToDirect"
			Materials: *1 {
				a: 0
			}
		}
		Layer: 0 {
			Version: 100
			LayerElement:  {
				Type: "LayerElementMaterial"
				TypedIndex: 0
			}
		}
	}
	Model: 2000, "Model::Crate", "Mesh" {
		Version: 232
		Properties70:  {
		}
		Shading: T
		Culling: "CullingOff"
	}
	Material: 3000, "Material::Wood", "" {
		Version: 102
		ShadingModel: "phong"
		MultiLayer: 0
		Properties70:  {
			P: "DiffuseColor", "Color", "", "A",0.55,0.35,0.15
		}
	}
}
Connections:  {
	C: "OO",2000,0
	C: "OO",1000,2000
	C: "OO",3000,2000
}
`;
  writeFileSync(here('./box.fbx'), fbx);
}

// --- the sphere's points
let s = 11;
const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const pts = [];
for (let i = 0; i < 800; i++) {
  const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, q = Math.sqrt(1 - u * u);
  pts.push([0.5 * q * Math.cos(th), 0.5 + 0.5 * u, 0.5 * q * Math.sin(th)]);
}
{
  const L = ['ply', 'format ascii 1.0', `element vertex ${pts.length}`, 'property float x', 'property float y', 'property float z', 'end_header', ...pts.map((p) => p.map((v) => v.toFixed(5)).join(' '))];
  writeFileSync(here('./sphere-pts.ply'), L.join('\n') + '\n');
}
writeFileSync(here('./sphere.xyz'), '# x y z r g b\n' + pts.map((p) => `${p.map((v) => v.toFixed(5)).join(' ')} 40 ${Math.round(p[1] * 200)} 200`).join('\n') + '\n');
{
  // LAS 1.2, format 2 (x y z intensity … r g b: 26 bytes), z up: our y as z, our z as −y
  const n = pts.length, rec = 26, hdr = 227;
  const b = Buffer.alloc(hdr + n * rec);
  b.write('LASF', 0, 'ascii');
  b[24] = 1;
  b[25] = 2;
  b.writeUInt16LE(hdr, 94);
  b.writeUInt32LE(hdr, 96);
  b.writeUInt32LE(0, 100);
  b[104] = 2;
  b.writeUInt16LE(rec, 105);
  b.writeUInt32LE(n, 107);
  b.writeDoubleLE(0.001, 131);
  b.writeDoubleLE(0.001, 139);
  b.writeDoubleLE(0.001, 147);
  b.writeDoubleLE(1000, 155);
  b.writeDoubleLE(2000, 163);
  b.writeDoubleLE(10, 171);
  pts.forEach(([x, y, z], i) => {
    const o = hdr + i * rec;
    b.writeInt32LE(Math.round(x / 0.001), o);
    b.writeInt32LE(Math.round(-z / 0.001), o + 4);
    b.writeInt32LE(Math.round(y / 0.001), o + 8);
    b.writeUInt16LE(60000, o + 20);
    b.writeUInt16LE(30000, o + 22);
    b.writeUInt16LE(10000, o + 24);
  });
  writeFileSync(here('./sphere.las'), b);
}
console.log('written');
